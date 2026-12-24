import type { ProxyContext, ProxyTarget } from '@/proxy';
import type { Run, StoreRenderList } from '@/types';
import { pathToString } from '@/path';

/** What React 18-19 and Vue 3 call a component from. */
const DRAWS = /renderWithHooks|renderComponentRoot/;
/** React 19 puts a frame of its own between that and the component. */
const MARKER = /react.stack.bottom.frame/;
/**
 * Code that keeps the first value on purpose, or follows it on its own: a
 * callback of these hooks, or a function such as `createDraft`. By the name of
 * the function alone, as a component may be in a file called `createPost.tsx`.
 */
const KEEPS =
  /^[\w.$ ]*\b(use(State|Reducer|Memo|SyncExternalStore)|create[A-Z]\w*)\b/;

/** How long a component may take to be drawn after a change, in ms. */
const PATIENCE = 100;
/** Stacks per path that find no component. One that keeps counts a little. */
const TRIES = 5;
const KEPT = 0.05;
/** Stacks per store. */
const STACKS = 2000;

type Reader = {
  /** The component, as its line of the stack. */
  line: string;
  who: string;
  get: () => unknown;
  /** Its own subscription is over, as when the component left the screen. */
  ended: () => boolean;
  drawn: unknown;
  /** The value changed, and the component has some time left to follow. */
  late: boolean;
  /** Subscribed refs that read the same path, once they were compared. */
  others: WeakSet<ProxyContext>;
};

type Log = {
  stacks: number;
  tries: Map<string, number>;
  /** By path. The first component that read it. */
  readers: Map<string, Reader>;
  /** Components that were seen to follow this store, or to use `KEEPS`. */
  keepers: Set<string>;
  told: Set<string>;
};

const logs = new WeakMap<StoreRenderList<any>, Log>();
/** Refs whose tries ran out: a loop over one must not cost a path each time. */
const spent = new WeakSet<ProxyTarget>();
const idle = new WeakSet<object>();

/**
 * Notes a subscription that nobody is told about. The refs that a draft or a
 * query hands out belong to one, `watch(() => signal)`, which only ends them:
 * a component that reads them is no more subscribed than with `watch()`.
 */
export function diagnosticIdle(run: Run, renew: unknown) {
  if (run && !(renew as { length: number }).length) idle.add(run);
}

/** The component that is being drawn right now, from the stack. */
function component() {
  const limit = Error.stackTraceLimit;
  // Ten frames do not reach from a snapshot of a connector to its component.
  // `Reflect.set` does not throw where `Error` is frozen.
  Reflect.set(Error, 'stackTraceLimit', 50);
  const lines = String(new Error().stack).split('\n');
  Reflect.set(Error, 'stackTraceLimit', limit);

  const index = lines.findIndex(line => DRAWS.test(line));
  const line = lines[index - (MARKER.test(lines[index - 1]) ? 2 : 1)];
  return (
    line && {
      line,
      who: line.replace(/\?.*|:\d+:\d+\)?$/, ''),
      keeps: lines.slice(0, index).some(frame => KEEPS.test(frame)),
    }
  );
}

/**
 * Remembers a component that read an unsubscribed ref while it was drawn.
 *
 * That alone proves nothing. A connector reads that way too when it draws a
 * draft, a computed value or a sync view for the first time, and subscribes
 * right after. So this only takes note, and `diagnosticStale` speaks up once
 * the value has changed and the component has not been drawn again.
 *
 * Only a stack tells who reads, and it is too slow to take on every read, so
 * the attempts are counted. When they run out, nothing is reported.
 */
export function diagnosticRead(target: ProxyTarget, value: unknown) {
  if (spent.has(target)) return;
  const context = target.x;
  const live = context.d || (context.r && !idle.has(context.r));
  let log = logs.get(context.s);
  if (live ? !log || !log.readers.size : log && log.stacks >= STACKS) return;
  // A server draws once; the browser reads again.
  if (typeof window === 'undefined') return;
  if (!log) {
    log = {
      stacks: 0,
      tries: new Map(),
      readers: new Map(),
      keepers: new Set(),
      told: new Set(),
    };
    logs.set(context.s, log);
  }

  const path = pathToString(target.p, target.g);
  const reader = log.readers.get(path);
  const tries = log.tries.get(path) || 0;
  if (live) {
    if (!reader || reader.others.has(context)) return;
    reader.others.add(context);
  } else if (reader ? !reader.late : tries >= TRIES) {
    if (!reader) spent.add(target);
    return;
  }

  const by = component();
  if (++log.stacks >= STACKS) {
    log.readers.clear();
  } else if (!by || by.keeps || log.keepers.has(by.who)) {
    log.tries.set(path, tries + (by ? KEPT : 1));
    if (by) log.keepers.add(by.who);
  } else if (!reader) {
    log.readers.set(path, {
      line: by.line,
      who: by.who,
      get: () => target.l.get(context.v),
      ended: () => !!context.r && !context.s.has(context.r),
      drawn: value,
      late: false,
      others: new WeakSet(),
    });
  } else if (reader.who === by.who) {
    log.keepers.add(by.who);
    log.readers.delete(path);
  }
}

/**
 * Reports a component that shows an old value: it read an unsubscribed ref,
 * the value has changed since, and it was not drawn again. Once per path and
 * store, leaving out numeric segments as `diagnosticRender` does. A value that
 * is gone says nothing: its component is usually gone too. Neither does one
 * read through a subscription that has ended since.
 */
export function diagnosticStale(subscriptions: StoreRenderList<any>) {
  const log = logs.get(subscriptions);
  if (!log) return;
  log.readers.forEach((reader, path) => {
    const changed = () => {
      const now = reader.get();
      return (
        now !== undefined && !Object.is(now, reader.drawn) && !reader.ended()
      );
    };
    if (reader.ended()) log.readers.delete(path);
    if (reader.late || !changed()) return;
    reader.late = true;
    setTimeout(() => {
      const place = path.replace(/\.\d+\b/g, '');
      const old = reader.late && changed() && log.readers.get(path) === reader;
      reader.late = false;
      if (!old) return;
      log.readers.delete(path);
      if (log.keepers.has(reader.who) || log.told.has(place)) return;
      log.told.add(place);

      console.warn(
        `"${
          path.slice(5) || path
        }" changed, but the component that read it was not drawn again:\n${
          reader.line
        }\nIt read a ref that is not subscribed, such as the one "watch()" returns. Read it through a connector, for example "connectReact(watch)". If the first value is enough, read it in "useState(() => ...)".`
      );
    }, PATIENCE);
  });
}
