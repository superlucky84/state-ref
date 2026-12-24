import { lens } from '@/lens';
import type { Lens } from '@/lens';
import { NAVI, TYPE, NODE_INSPECT, getType } from '@/helper';
import { childOf, pathToString } from '@/path';
import type { PathNode } from '@/path';
import { collector } from '@/connectors/collector';
import { runBatch } from '@/connectors/runner';
import { REF_CONNECTION, REF_IDENTITY } from '@/internal/ref-connection-key';
import { diagnosticWrite } from '@/internal/devtools';
import { diagnosticRender } from '@/internal/devtools-render';
import { diagnosticRead, diagnosticStale } from '@/internal/devtools-read';
import type { Run, WithRoot, StoreRenderList, RefWrite } from '@/types';

export type ProxyContext = {
  s: StoreRenderList<any>;
  r: Run;
  a: boolean;
  e: boolean;
  v: WithRoot;
  w?: (write: RefWrite) => void;
  d?: Map<ProxyTarget, unknown>;
};

/**
 * Internal state carried on the proxy target so every proxy shares one handler
 * and one `ProxyContext` per subscription tree.
 *
 * All properties are ordinary configurable data slots on an extensible object,
 * so the `ownKeys`, `getOwnPropertyDescriptor` and `has` traps remain free to
 * report the real state shape without violating Proxy invariants.
 *
 * `c` (childProxies) is allocated on first child access so leaf proxies pay no
 * empty Map cost.
 */
export class ProxyTarget {
  declare x: ProxyContext;
  declare p: PathNode;
  declare g: string | symbol | null;
  declare n: PathNode | undefined;
  declare l: Lens<any, any>;
  declare c: Map<string | symbol, unknown> | undefined;
  declare [Symbol.toStringTag]?: string;

  constructor(
    x: ProxyContext,
    p: PathNode,
    g: string | symbol | null,
    l: Lens<any, any>
  ) {
    this.x = x;
    this.p = p;
    this.g = g;
    /**
     * A node is materialised when a proxy is passed *through*, not when one is
     * landed on: `childProxy` asks for `ownNode()` to parent its child, and
     * `collector` asks for it to register a subscription. A path that is only
     * written to never asks, so it costs no node at all - which is what keeps an
     * open key space (array indices, uuids) from growing the tree (`CI-22`).
     */
    this.n = g === null ? p : undefined;
    this.l = l;
    this.c = undefined;
    /**
     * Chrome names a proxy after its target's `Symbol.toStringTag` without
     * invoking traps (`CI-28`). Set eagerly only in development builds so
     * production proxy creation pays zero path-string allocation (`DC-PERF-01`);
     * `ref[NAVI]`, `Object.prototype.toString.call(ref)` and Node `util.inspect`
     * still work in every build via traps and `NODE_INSPECT`.
     */
    if (__STATE_REF_DEVTOOLS__) {
      this[Symbol.toStringTag] = pathToString(p, g);
    }
  }

  [NODE_INSPECT]() {
    return inspectState(this);
  }
}

const ownNode = (t: ProxyTarget) => t.n || (t.n = childOf(t.p, t.g!));

export const collectTarget = (t: ProxyTarget, value: unknown) =>
  collector(value, ownNode(t), t);

const inspectState = (t: ProxyTarget) => {
  const value = t.l.get(t.x.v);
  return {
    navi: pathToString(t.p, t.g),
    type: getType(value),
    value,
  };
};

/**
 * A proxy holds a path, never a value, so a child proxy stays correct however
 * often the state underneath it changes. Memoising them keeps `ref.a === ref.a`
 * true and stops every property access from allocating a proxy and a lens.
 */
const childProxy = (t: ProxyTarget, segment: string | symbol) => {
  let cached = t.c && t.c.get(segment);

  if (cached) {
    return cached;
  }

  cached = makeProxy(t.x, ownNode(t), segment, t.l.chain(segment));

  (t.c || (t.c = new Map())).set(segment, cached);

  return cached;
};

const PROXY_HANDLER: ProxyHandler<ProxyTarget> = {
  /**
   * 1. When accessing ".value" from a proxy
   *   1-1. Have the "collector" collect the subscription callbacks and the
   *   1-2. Subtracts a value from "lens" and returns it
   * 2. When serializing, coercing, or iterating the proxy.
   * 3. When accessing child object types from a proxy
   */
  get(t, prop) {
    const x = t.x;
    const l = t.l;

    /**
     * When accessing ".value" from a proxy
     */
    if (prop === 'value') {
      const currentValue = l.get(x.v);

      if (x.d) {
        x.d.set(t, currentValue);
      }

      if (x.r) {
        collectTarget(t, currentValue);
      }

      if (__STATE_REF_DEVTOOLS__) diagnosticRead(t, currentValue);

      return currentValue;
    }

    if (typeof prop === 'symbol') {
      if (prop === REF_IDENTITY) return true;
      if (prop === REF_CONNECTION) {
        return [x.v, l, ownNode(t), x.e, x.s];
      }

      /**
       * Debug handles. Symbols, so they cannot collide with state keys.
       */
      if (prop === NAVI || prop === Symbol.toStringTag) {
        return pathToString(t.p, t.g);
      }
      if (prop === TYPE) {
        return getType(l.get(x.v));
      }

      /**
       * console.log() in Node. See NODE_INSPECT.
       */
      if (prop === NODE_INSPECT) {
        return () => inspectState(t);
      }

      /**
       * Coercing a stateRef to a primitive is always a missing ".value", so say
       * that instead of letting the engine raise "Cannot convert object to
       * primitive value". Only the well-known symbol is trapped; "valueOf" and
       * "toString" stay reachable as ordinary state paths.
       */
      if (prop === Symbol.toPrimitive) {
        return () => {
          throw new Error(
            `Cannot convert a stateRef to a primitive. Read it with ".value" (e.g. ${
              pathToString(t.p, t.g) || 'ref'
            } -> .value).`
          );
        };
      }

      /**
       * When accessing "iterator" from a proxy
       */
      if (prop === Symbol.iterator) {
        if (__STATE_REF_DEVTOOLS__) diagnosticRender(x.s, t.p, t.g);
        return function* () {
          const iterableValue = l.get(x.v);
          if (x.r || x.d) void (childProxy(t, 'length') as any).value;
          if (Array.isArray(iterableValue)) {
            for (let index = 0; index < iterableValue.length; index += 1) {
              yield childProxy(t, String(index));
            }
          }
        };
      }
    } else if (prop === 'toJSON') {
      /**
       * JSON.stringify() hands back the value at this path. Without it the
       * serializer would walk the proxy structurally and bottom out at "{}" for
       * every primitive leaf.
       */
      return () => l.get(x.v);
    }

    /**
     * When accessing child object types from a proxy
     */
    return childProxy(t, prop);
  },

  /**
   * Reflect the shape of the value at this path, not the shape of the target,
   * so `in`, Object.keys(), spread and console inspection all see real state.
   */
  has(t, prop) {
    if (prop === 'value' || prop === NAVI || prop === TYPE) {
      return true;
    }

    return prop in Object(t.l.get(t.x.v));
  },

  ownKeys(t) {
    return Reflect.ownKeys(Object(t.l.get(t.x.v)));
  },

  getOwnPropertyDescriptor(t, prop) {
    const descriptor = Reflect.getOwnPropertyDescriptor(
      Object(t.l.get(t.x.v)),
      prop
    );

    if (!descriptor) {
      return undefined;
    }

    /**
     * "configurable" must stay true: the target does not actually own this
     * key, and reporting a non-configurable phantom property violates the
     * proxy invariants with a TypeError. "enumerable" is mirrored from the
     * real value so that Object.keys() skips what the value itself hides -
     * an array's "length", for one.
     */
    return {
      enumerable: descriptor.enumerable,
      configurable: true,
      writable: true,
      value: childProxy(t, prop),
    };
  },

  deleteProperty(_, prop) {
    throw new Error(
      `Cannot delete "${String(
        prop
      )}" from a stateRef. Assign a new value to ".value" instead.`
    );
  },

  /**
   * When assigning a value to “.value”, copyOnWrite is performed.
   * Error if you try to assign a value to something that isn't a ".value".
   * ex) ref.a.b = 'newValue'; // Error
   * ex) ref.a.b.value = 'newValue'; // Success
   */
  set(t, prop, value) {
    const x = t.x;
    const l = t.l;
    if (prop !== 'value') {
      throw new Error('Can only be assigned to a "value".');
    } else if (!x.e) {
      throw new Error(
        'With the current settings, direct modification is not allowed.'
      );
    } else {
      const before = l.get(x.v);

      if (Object.is(value, before)) return true;

      const newTree = (l as any).copyOnWrite(x.v, value);

      if (x.w) x.w({ parent: t.p, segment: t.g, before, after: value });

      x.v.root = newTree.root;
      if (__STATE_REF_DEVTOOLS__) {
        diagnosticWrite(x.s, t.p, t.g, before, value);
        if (x.a) diagnosticStale(x.s);
      }

      /**
       * Run dependency subscription callbacks, limited to the subscriptions
       * this path can have invalidated.
       */
      if (x.a && !(runBatch.batch && runBatch.batch.write(x.s, t.p, t.g))) {
        runBatch(x.s, t.p, t.g);
      }
    }
    return true;
  },
};

/**
 * Use proxies to secure values and match them to lens.
 */
export function makeProxy<S extends WithRoot, T extends object>(
  ctx: ProxyContext,
  parentNode: PathNode,
  /**
   * This proxy's own segment, or `null` when it *is* `parentNode` - the root
   * proxy of a store.
   */
  segment: string | symbol | null = null,
  lensValue: Lens<S, any> = lens<S>()
): T {
  return new Proxy(
    new ProxyTarget(ctx, parentNode, segment, lensValue),
    PROXY_HANDLER
  ) as unknown as T;
}
