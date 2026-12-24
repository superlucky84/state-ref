import * as lithent from 'lithent';
import type { Renew, StateRefStore, Watch } from 'state-ref';

export type ViewWatch<R> = (
  renew?: Renew<R>,
  option?: { cache?: boolean }
) => R;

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
 * Reads the whole of every store behind a view, so a write to any path counts.
 * A combined ref is read through its sources, because its own `.value` warns.
 * A pending ref has nothing to read; the arrival of its store runs this again.
 */
function readRoots(ref: any): void {
  if (isPending(ref)) return;
  if (isCombined(ref)) Array.from(ref).forEach(readRoots);
  else void ref.value;
}

function connectWatch<R extends { readonly value: unknown }>(
  viewWatch: ViewWatch<R>
): () => R {
  if (typeof window === 'undefined') return () => viewWatch();
  const renew = lithent.useRenew();
  const controller = new AbortController();
  let current: R | undefined;
  // Renew right away, not in a microtask: the lane is read at renew() time, so
  // a write inside lithent-concurrent's deferRender must renew inside it.
  // Lithent's queue already keeps one entry per component.
  const redraw = () => {
    if (!controller.signal.aborted) renew();
  };
  lithent.mountCallback(() => {
    try {
      // Only lithent-concurrent exports this. Read it dynamically: bundlers
      // check `namespace.member` against the module's exports, and webpack 5
      // fails the build when base lithent has no such export.
      const notify = Reflect.get(lithent, 'notifyStoreWrite') as
        | (() => void)
        | undefined;
      if (notify) {
        // All display writes invalidate a concurrent build. This subscription
        // never schedules a render; the other one follows only rendered paths.
        viewWatch((ref, first) => {
          readRoots(ref);
          if (first) return controller.signal;
          notify();
          return undefined;
        });
      }
      current = viewWatch((_ref, first) => {
        if (first) return controller.signal;
        redraw();
        return undefined;
      });
      redraw(); // Collect paths through the subscribed ref after the initial peek.
    } catch (error) {
      controller.abort();
      throw error;
    }
    return () => {
      controller.abort();
      current = undefined;
    };
  });
  return () => current ?? viewWatch();
}

/** Connect an editable state-ref store once in a Lithent mounter. */
export function connectLithent<T>(watch: Watch<T>): () => StateRefStore<T> {
  return connectWatch<StateRefStore<T>>(watch);
}

/** Preserve a view's ref type; subscribe only after the component's mount. */
export function connectLithentView<R extends { readonly value: unknown }>(
  viewWatch: ViewWatch<R>
): () => R {
  return connectWatch(viewWatch);
}
