import { useState, useSyncExternalStore } from 'react';
import type { Renew, StateRefStore, Watch } from 'state-ref';

export type ViewWatch<R> = (
  renew?: Renew<R>,
  option?: { cache?: boolean }
) => R;

/**
 * One component's link to a store.
 *
 * React's contract for an external store is `useSyncExternalStore`: render
 * reads a snapshot, and the subscription is made by `subscribe` after commit
 * and ended by the function it returns. The snapshot here is a counter the
 * subscription bumps whenever the store says something this component read
 * has changed.
 *
 * Core `watch` functions expose `DEFERRED_CONNECT` (`DC-PERF-03`): render reads
 * through a single ref that records accessed paths locally without mutating the
 * store, and `subscribe` attaches them in one pass so a clean mount completes
 * in a single render. Wrappers without `DEFERRED_CONNECT` (`createComputed`,
 * `combineWatch`, `@stateref/sync` views, custom `ViewWatch`, or older
 * `state-ref`) fall back to `createLink` (`DC-CN-03`), which renders through a
 * live ref first and forces one post-subscribe render to collect paths.
 *
 * Until `subscribe` runs, the counter cannot move, so it cannot tell React
 * about a write that lands between a concurrent mount render and its commit -
 * React would commit that frame with some components on the old value and
 * some on the new. So before the subscription the snapshot is the store root
 * instead - in the fallback, a list of the root of every store the view
 * combines. Every write copies the path up to a new root, so its identity
 * changes on any write and stays put otherwise, which is what React's
 * pre-commit consistency check compares. It is coarse - any path counts - but
 * only for the short window before `subscribe`. A view whose root has no
 * `.value` reads `undefined` there and keeps the old behavior.
 *
 * `<StrictMode>` subscribes, unsubscribes and subscribes again (F-R1). Both
 * paths tear down the first subscription on simulated unmount and start a fresh
 * one on remount. A render React throws away may still read through the current
 * ref and add paths to it; that can only widen the subscription, never lose
 * one.
 */
const DEFERRED_CONNECT = Symbol.for('state-ref.deferred-connect');

type DeferredConnection<R> = {
  ref: R;
  getRoot: () => unknown;
  attach: (onChange: () => void) => { changed: boolean; detach: () => void };
};

type DeferredWatch<R> = ViewWatch<R> & {
  [DEFERRED_CONNECT]?: () => DeferredConnection<R>;
};

type Link<R> = {
  ref: R | null;
  live: R;
  subscribe: (onChange: () => void) => () => void;
  getSnapshot: () => unknown;
};

/**
 * Single-render mount path for core `watch` functions that expose
 * `DEFERRED_CONNECT` (`DC-PERF-03`).
 *
 * Render reads through a single ref that records accessed paths without
 * touching `storeRenderList`. On commit, `subscribe()` attaches the recorded
 * paths in one pass and only triggers a re-render if a read path moved in the
 * render->subscribe window. Before `subscribe()`, `getSnapshot()` still returns
 * the store root so concurrent mount tearing is caught identically to the
 * fallback path.
 */
function createDeferredLink<R>(connect: () => DeferredConnection<R>): Link<R> {
  const conn = connect();
  let attached = false;
  let version = 0;
  let snapshot: unknown = conn.getRoot();
  const bump = () => {
    let next = ++version;
    if (Object.is(next, snapshot)) next = ++version;
    snapshot = next;
  };
  return {
    ref: conn.ref,
    live: conn.ref,
    subscribe: onChange => {
      const { changed, detach } = conn.attach(() => {
        bump();
        onChange();
      });
      attached = true;
      if (changed) {
        bump();
        onChange();
      }
      return () => {
        attached = false;
        detach();
      };
    },
    getSnapshot: () => (attached ? snapshot : (snapshot = conn.getRoot())),
  };
}

const SHARED = Symbol.for('state-ref.shared.ref');

/**
 * A `state-ref/shared` ref that no bundle has provided a store for. Reading it
 * throws, and that is for the component's own guard to prevent.
 */
function isPending(ref: any): boolean {
  const state = ref[SHARED];
  // A store's own ref answers any key with one more ref, never a function.
  return typeof state?.provided === 'function' && !state.provided();
}

/**
 * A `combineWatch` ref: it is read like a tuple but is not an array, and its
 * `length` is a number. On a store ref, `length` is one more ref. Told by shape
 * because `state-ref` before 3.2.2 puts no mark on it.
 */
function isCombined(ref: any): ref is Iterable<unknown> {
  return (
    typeof ref === 'object' &&
    typeof ref.length === 'number' &&
    typeof ref[Symbol.iterator] === 'function' &&
    !Array.isArray(ref)
  );
}

/**
 * The root of every store behind a view. The `.value` of a combined ref is not
 * one: it warns and builds a new array on every read. A pending ref stands for
 * itself, so the arrival of its store counts as a change.
 */
function readRoots(ref: any): unknown[] {
  if (isPending(ref)) return [ref];
  return isCombined(ref) ? Array.from(ref).flatMap(readRoots) : [ref.value];
}

/**
 * Fallback link (`DC-CN-03`) for `ViewWatch` wrappers that do not expose
 * `DEFERRED_CONNECT`. Renders through a live ref first, then subscribes with an
 * `AbortController` and bumps the counter once so React collects paths through
 * the subscribed ref.
 *
 * Until then the snapshot is the list of roots, kept while none of them moved.
 * A list also never equals the counter, as a root that is a number could: React
 * would then see no change and skip the render that collects paths.
 */
function createLink<R>(watch: ViewWatch<R>): Link<R> {
  const live = watch();
  let roots = readRoots(live);
  let version = 0;
  const link: Link<R> = {
    ref: null,
    live,
    subscribe: onChange => {
      const controller = new AbortController();
      const renew: Renew<R> = (_, isFirst) => {
        if (!isFirst) {
          version += 1;
          onChange();
        }
        return controller.signal;
      };
      link.ref = watch(renew);
      // Render once more through the subscribed ref so it collects paths.
      version += 1;
      onChange();
      return () => {
        controller.abort();
        link.ref = null;
      };
    },
    getSnapshot: () => {
      if (link.ref) return version;
      const next = readRoots(live);
      if (next.some((root, i) => !Object.is(root, roots[i]))) roots = next;
      return roots;
    },
  };
  return link;
}

function connectWatch<R>(watch: ViewWatch<R>) {
  return (): R => {
    const [link] = useState(() => {
      const deferred = (watch as DeferredWatch<R>)[DEFERRED_CONNECT];
      return deferred ? createDeferredLink(deferred) : createLink(watch);
    });
    // The server snapshot is the same function: a server render never
    // subscribes, so it reads the root through a ref that registers nothing.
    useSyncExternalStore(link.subscribe, link.getSnapshot, link.getSnapshot);
    return link.ref ?? link.live;
  };
}

/**
 * React 18 and 19.
 */
export function connectReact<T>(watch: Watch<T>) {
  return connectWatch<StateRefStore<T>>(watch);
}

/** Connect a readonly query view without granting display-value setters. */
export function connectReactView<R>(watch: ViewWatch<R>) {
  return connectWatch(watch);
}
