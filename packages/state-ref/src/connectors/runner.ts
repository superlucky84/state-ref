import type { Run, RunInfo, StoreRenderList } from '@/types';
import type { PathNode } from '@/path';
import { forEachAffected, pathToString } from '@/path';
import { forgetDeps } from './collector';
import {
  diagnosticBegin,
  diagnosticChanged,
  diagnosticRun,
  diagnosticEnd,
  beginDiagnosticBatch,
  endDiagnosticBatch,
} from '@/internal/devtools';

/**
 * Reports the errors user code threw during a single propagation pass.
 *
 * The new state is already committed by the time subscribers run, so
 * rethrowing would leave the store updated with its notifications only half
 * delivered - and it would surface at the assignment site, which is never
 * where the faulty code lives.
 */
function reportPassErrors(errors?: unknown[]) {
  if (!errors) {
    return;
  }

  console.error(
    new AggregateError(
      errors,
      `state-ref: ${errors.length} error(s) thrown while propagating a store change.`
    )
  );
}

type EvictableRun = NonNullable<Run> & { _?: () => void };

/**
 * Drops a subscription and the marks it left on the path tree.
 */
export function removeRun(storeRenderList: StoreRenderList<any>, run: Run) {
  if (run && (run as EvictableRun)._) {
    const evict = (run as EvictableRun)._!;
    (run as EvictableRun)._ = undefined;
    evict();
  }

  /**
   * The caller still holds the ref this subscription was bound to, and reading
   * through it lands in the `collector`. Marking the run ended is what stops one
   * such read from re-creating the record just dropped, which left the
   * subscription firing again on the next write with no way to end it a second
   * time (`CI-30`).
   */
  forgetDeps(storeRenderList, run, true);
  if (__STATE_REF_DEVTOOLS__) diagnosticEnd(storeRenderList, run);
}

/**
 * How deep a write may nest inside a propagation pass before it is refused.
 *
 * A subscriber writing is an ordinary way to derive state - `INV-4` says a
 * write notifies synchronously, so a chain of them is a chain of ordinary
 * passes. What is never intended is a subscriber that feeds itself: that
 * recursed until the stack broke, and the `RangeError` went into the same
 * reporter as everything else, whose `console.error` then overflowed on the
 * spot. The user was left with a store stopped at whatever value the stack ran
 * out on and no usable diagnosis (`CI-23`).
 *
 * 100 is far above any real chain and far below where the stack gives out -
 * a self-feeding loop reached about 1,295 frames on Node 20 - so the error
 * arrives while there is still stack left to report it with.
 */
const MAX_PASS_DEPTH = 100;

let passDepth = 0;

/**
 * Based on the information gathered by the “collector”,
 * this code identifies and executes a callback function for store changes.
 *
 * `writtenNode` narrows the candidates to the subscriptions a write at that
 * path could have touched. Without it - a manual `sync()`, where any number of
 * writes may have landed - every subscription is examined.
 */
export function runner(
  storeRenderList: StoreRenderList<any>,
  /**
   * A write is addressed as "the parent's node plus the segment written", not
   * as a node, because the written path may have no node at all - nodes exist
   * only for paths a subscription reached (`CI-22`). `writtenSegment` is `null`
   * when the write landed on `writtenParent` itself, which is the store's root
   * proxy. Neither is given for a manual `sync()`, where nothing is known about
   * where the writes went.
   */
  writtenParent?: PathNode,
  writtenSegment?: string | symbol | null,
  writtenNodes?: Set<PathNode>
) {
  if (passDepth >= MAX_PASS_DEPTH) {
    throw new Error(
      `state-ref: subscriber write loop exceeded ${MAX_PASS_DEPTH} levels${
        writtenParent
          ? ` at "${pathToString(writtenParent, writtenSegment)}"`
          : ''
      }. Avoid writing a path this subscriber reads.`
    );
  }

  const diagnosticPass = __STATE_REF_DEVTOOLS__
    ? diagnosticBegin(storeRenderList)
    : undefined;
  let runableRenewList: Set<Run> | undefined;
  let errors: unknown[] | undefined;
  const fail = (error: unknown) => (errors || (errors = [])).push(error);

  /**
   * Re-reads one subscribed path and records the subscriber if it moved.
   *
   * Reading a subscribed path only throws when the user's state exposes a
   * throwing accessor somewhere along it. A value that was merely removed
   * yields "undefined" instead, because the lens walks with optional chaining.
   * Either way, one bad path must not abort the scan for every other
   * subscriber.
   */
  const check = (run: Run, item: RunInfo<any>) => {
    try {
      const nextValue = item.getNextValue();

      if (!Object.is(item.value, nextValue)) {
        (runableRenewList || (runableRenewList = new Set())).add(run);
        item.value = nextValue;
        if (__STATE_REF_DEVTOOLS__)
          diagnosticChanged(diagnosticPass, run, item);
      }
    } catch (error) {
      fail(error);
    }
  };

  if (writtenParent || writtenNodes) {
    /**
     * A write moves references only along its own path and through the subtree
     * it replaced, so those are the only nodes worth re-reading - and at each
     * one, only the subscribers registered on that exact node. A subscriber
     * watching twenty paths is checked on the one that moved rather than on all
     * twenty.
     */
    const visit = (node: PathNode) => {
      if (!node.subs) return;
      for (const run of node.subs) {
        const sub = storeRenderList.get(run);
        const item = sub && sub.get(node);

        if (item) {
          check(run, item);
        }
      }
    };

    if (writtenNodes) writtenNodes.forEach(visit);
    else forEachAffected(writtenParent!, writtenSegment, visit);
  } else {
    /**
     * A manual `sync()` knows nothing about where the writes landed, so every
     * subscribed path is re-read.
     */
    storeRenderList.forEach((defs, run) =>
      defs.forEach(item => check(run, item))
    );
  }

  if (runableRenewList) {
    passDepth += 1;

    try {
      for (const run of runableRenewList) {
        /**
         * A subscription torn down while this pass was in flight must not run.
         * Its record is already gone, and running it anyway would let the
         * callback's own reads re-register it through the `collector` - a
         * resurrection nothing could undo, because the signal that removed it
         * has already fired and cannot fire twice (`CI-24`).
         */
        if (!run || !storeRenderList.has(run)) {
          continue;
        }

        try {
          if (__STATE_REF_DEVTOOLS__)
            diagnosticRun(storeRenderList, diagnosticPass, run);
          if (run() === false) {
            removeRun(storeRenderList, run);
          }
        } catch (error) {
          /**
           * A subscriber that throws must not swallow the subscribers queued
           * behind it.
           */
          fail(error);
        }
      }
    } finally {
      passDepth -= 1;
    }
  }

  reportPassErrors(errors);
}

/** Internal hook installed by the optional state-ref/batch entry point. */
export const runBatch = runner as typeof runner & {
  diagnostics?: { begin: () => void; end: () => void };
  batch?: {
    write: (
      subscriptions: StoreRenderList<any>,
      parent: PathNode,
      segment: string | symbol | null
    ) => boolean;
    end: (callback: () => void) => boolean;
  };
};

if (__STATE_REF_DEVTOOLS__)
  runBatch.diagnostics = {
    begin: beginDiagnosticBatch,
    end: endDiagnosticBatch,
  };

export function firstRunner(
  run: Run,
  storeRenderList: StoreRenderList<any>,
  onRemove?: () => void
) {
  const drop = () => removeRun(storeRenderList, run);
  if (onRemove) (run as EvictableRun)._ = onRemove;
  if (__STATE_REF_DEVTOOLS__)
    diagnosticRun(storeRenderList, undefined, run, true);
  let renewResult: ReturnType<NonNullable<Run>>;
  try {
    renewResult = run!(true);
  } catch (error) {
    drop();
    throw error;
  }

  if (renewResult instanceof AbortSignal) {
    if (renewResult.aborted) drop();
    else renewResult.addEventListener('abort', drop);
  }
}
