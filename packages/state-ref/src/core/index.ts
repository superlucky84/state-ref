import { createRef, makeTrackRun } from '@/core/ref';
import { makeProxy, collectTarget } from '@/proxy';
import type { ProxyContext, ProxyTarget } from '@/proxy';
import { runner, removeRun } from '@/connectors/runner';
import { createPathRoot } from '@/path';
import { DEFERRED_CONNECT } from '@/internal/ref-connection-key';
import { installDiagnostics, diagnosticRun } from '@/internal/devtools';
import { diagnosticStale } from '@/internal/devtools-read';

import type {
  CreateStoreOption,
  Renew,
  StoreType,
  StateRefStore,
  StoreRenderList,
  ManualSyncStore,
  RefWrite,
} from '@/types';

/**
 * createStore - The argument is the initial value of the state
 *
 * Can work with primitive types, or you can work with object types.
 * The return value is the "watch" function.
 *
 * example>
 * const watch = createStore<number>(7)
 * // const watch = createStore<{name: string; age: number;}>({ name: 'brown', age: 38 })
 * const stateRef = watch(stateRef => {
 *   console.log(stateRef.value));
 * });
 *
 * `{ trackDeps: true }` re-collects each subscriber's dependencies on every
 * run, so a path the callback has stopped reading stops waking it. Off by
 * default, because it changes how often subscribers are called.
 */
export function createStore<V>(
  originalValue: V,
  userCreateOption?: CreateStoreOption
) {
  return create(originalValue, {
    ...userCreateOption,
    autoSync: true,
  }).watch;
}
export function createStoreManualSync<V>(
  originalValue: V,
  userCreateOption?: CreateStoreOption
): ManualSyncStore<V> {
  return create(originalValue, {
    ...userCreateOption,
    autoSync: false,
  });
}

/**
 * Exported for tests and the bench, not from the package index.
 *
 * `pathRoot` is the only way to observe how many nodes a store actually has,
 * and Phase 6.5's whole point is that most paths no longer get one - a property
 * that is otherwise unobservable by construction, so there would be no way to
 * gate it (`DC-14`).
 */
export function create<V>(
  originalValue: V,
  userCreateOption?: {
    autoSync?: boolean;
    trackDeps?: boolean;
    onWrite?: (write: RefWrite) => void;
  }
) {
  const storeRenderList: StoreRenderList<any> = new Map();
  const pathRoot = createPathRoot();
  const cacheMap = new WeakMap<Renew<StateRefStore<V>>, StateRefStore<V>>();
  const {
    autoSync = true,
    trackDeps = false,
    onWrite,
  } = userCreateOption || {};
  const rootValue: StoreType<V> = { root: originalValue };

  const watch = (
    renew?: Renew<StateRefStore<V>>,
    userOption?: { cache?: boolean; editable?: boolean }
  ): StateRefStore<V> => {
    /**
     * Cache defaults to true; writability follows the store mode unless the
     * caller explicitly changes it. An unrelated option such as
     * `{ cache: false }` must not make a manual-sync store writable.
     */
    const { cache = true, editable = autoSync } = userOption || {};

    /**
     * Caching
     */
    if (cache && renew && cacheMap.has(renew)) {
      return cacheMap.get(renew)!;
    }

    /**
     * Make the value a stateRef.
     */
    return createRef(
      storeRenderList,
      pathRoot,
      rootValue,
      autoSync,
      editable,
      trackDeps,
      cacheMap,
      cache,
      renew,
      onWrite
    );
  };

  /**
   * Internal seam for connectors that must defer subscription until post-commit
   * (`DC-PERF-03`). Reads before `attach()` record into `recorded` without
   * mutating `storeRenderList` or materializing leaf `PathNode`s (SSR-safe),
   * then `attach()` registers them in one pass and reports whether any moved.
   */
  Object.defineProperty(watch, DEFERRED_CONNECT, {
    value: () => {
      const ctx: ProxyContext = {
        s: storeRenderList,
        r: null,
        a: autoSync,
        e: autoSync,
        v: rootValue,
        w: onWrite,
        d: new Map<ProxyTarget, unknown>(),
      };
      const ref = makeProxy<StoreType<V>, StateRefStore<StoreType<V>>>(
        ctx,
        pathRoot
      ).root;

      return {
        ref,
        getRoot: () => rootValue.root,
        attach(onChange: () => void) {
          const run = trackDeps
            ? makeTrackRun(storeRenderList, onChange, ctx)
            : () => {
                onChange();
              };
          const detach = () => {
            if (ctx.r === run) ctx.r = null;
            removeRun(storeRenderList, run);
          };

          ctx.r = run;
          if (__STATE_REF_DEVTOOLS__)
            diagnosticRun(storeRenderList, undefined, run, true);

          let changed = false;
          try {
            ctx.d!.forEach((rendered, target) => {
              const latest = target.l.get(rootValue);
              if (!Object.is(rendered, latest)) {
                changed = true;
                ctx.d!.set(target, latest);
              }
              collectTarget(target, latest);
            });
          } catch (error) {
            detach();
            throw error;
          }

          return { changed, detach };
        },
      };
    },
  });

  if (__STATE_REF_DEVTOOLS__)
    installDiagnostics(watch, rootValue, storeRenderList);

  return {
    pathRoot,
    watch,
    updateRef: watch(undefined, { editable: true }),
    sync: () => {
      if (__STATE_REF_DEVTOOLS__) diagnosticStale(storeRenderList);
      runner(storeRenderList);
    },
  };
}
