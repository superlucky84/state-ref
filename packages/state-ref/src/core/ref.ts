import { makeProxy } from '@/proxy';
import type { ProxyContext } from '@/proxy';
import type { PathNode } from '@/path';
import { firstRunner } from '@/connectors/runner';
import { forgetDeps, restoreDeps } from '@/connectors/collector';
import { diagnosticIdle } from '@/internal/devtools-read';

import type {
  Run,
  Renew,
  StoreType,
  StateRefStore,
  StoreRenderList,
  RefWrite,
} from '@/types';

/**
 * Wraps a subscriber callback with `trackDeps` re-collection.
 * Shared by `makeReference` and the `DEFERRED_CONNECT` seam.
 */
export function makeTrackRun(
  storeRenderList: StoreRenderList<any>,
  invoke: (isFirst: boolean) => unknown,
  ctx?: ProxyContext
): NonNullable<Run> {
  const run: NonNullable<Run> = (isFirst?: boolean) => {
    if (isFirst) {
      return invoke(true) as ReturnType<NonNullable<Run>>;
    }

    const previous = forgetDeps(storeRenderList, run);
    const prevRecorded = ctx && ctx.d;
    if (ctx) ctx.d = new Map();

    try {
      return invoke(false) as ReturnType<NonNullable<Run>>;
    } catch (error) {
      /**
       * The callback may have read a path or two before failing. Keeping
       * the old set leaves the subscription too wide rather than narrow.
       */
      restoreDeps(storeRenderList, run, previous);
      if (ctx) ctx.d = prevRecorded;

      throw error;
    }
  };
  return run;
}

export function createRef<V>(
  storeRenderList: StoreRenderList<any>,
  pathRoot: PathNode,
  rootValue: StoreType<V>,
  autoSync: boolean,
  editable: boolean,
  trackDeps: boolean,
  cacheMap: WeakMap<Renew<StateRefStore<V>>, StateRefStore<V>>,
  cache: boolean,
  renew?: Renew<StateRefStore<V>>,
  onWrite?: (write: RefWrite) => void
) {
  let root: StateRefStore<V>;
  /**
   * `trackDeps` re-collects the callback's dependencies on every run.
   *
   * It lives here rather than in the runner because it is a property of the
   * subscription, not of the write: what a callback reads is decided by the
   * callback. Dropping the old set before the callback runs lets `collector`
   * refill it from what this pass actually reads, so a path the callback has
   * stopped reading stops waking it.
   *
   * Off by default (`DC-02`); 2.x had no such option, and its subscriptions
   * only ever grew because nothing on the read path removes anything -
   * `collector` adds and never deletes. That is all this flag decides:
   * whether the set is empty when the callback starts.
   *
   * The first run is never re-collected: there is nothing to forget yet.
   *
   * Note where the wipe lives - inside `run`, so only a store change triggers
   * it. A reader that runs outside `run` (a framework re-rendering for its own
   * reasons) still reaches `collector` and therefore only ever adds - with one
   * exception, which is the whole of `CI-30`: once this subscription has ended,
   * `collector` refuses it, so a repaint after teardown cannot bring it back.
   * For a live subscription "only ever adds" holds exactly as before.
   */
  // A callbackless ref remains live, but reading it must not register a run.
  const invoke = renew ? (isFirst?: boolean) => renew(root, !!isFirst) : null;
  const run: Run =
    invoke && trackDeps ? makeTrackRun(storeRenderList, invoke) : invoke;

  root = makeProxy<StoreType<V>, StateRefStore<StoreType<V>>>(
    {
      s: storeRenderList,
      r: run,
      a: autoSync,
      e: editable,
      v: rootValue,
      w: onWrite,
      d: undefined,
    },
    pathRoot
  ).root;

  if (__STATE_REF_DEVTOOLS__) diagnosticIdle(run, renew);

  /**
   * Only a cached subscription may claim the cache slot. Setting it before
   * `firstRunner` lets `removeRun` evict it uniformly if the first run throws
   * or returns an already-aborted signal.
   */
  if (cache && renew) {
    cacheMap.set(renew, root);
  }

  /**
   * It is initialized only once per subscription and collects the 'abort' signal.
   */
  if (renew) {
    firstRunner(
      run,
      storeRenderList,
      cache ? () => cacheMap.delete(renew) : undefined
    );
  }

  return root;
}

/**
 * Make the value a stateRef.
 */
export function makeReference<V>({
  renew,
  rootValue,
  storeRenderList,
  cacheMap,
  autoSync,
  cache,
  editable,
  trackDeps,
  onWrite,
  pathRoot,
}: {
  renew?: Renew<StateRefStore<V>>;
  rootValue: StoreType<V>;
  storeRenderList: StoreRenderList<any>;
  cacheMap: WeakMap<Renew<StateRefStore<V>>, StateRefStore<V>>;
  autoSync: boolean;
  cache: boolean;
  editable: boolean;
  trackDeps: boolean;
  onWrite?: (write: RefWrite) => void;
  pathRoot: PathNode;
}) {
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
}
