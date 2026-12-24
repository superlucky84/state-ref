import { afterEach, describe, expect, it, vi } from 'vitest';
import * as lithent from 'lithent';
import { combineWatch, createStore } from 'state-ref';
import { connectLithent } from '@/index';

/**
 * Repro: does `deferRender` reach a render that a state-ref write causes?
 *
 * Only lithent-concurrent has lanes, so this runs with LITHENT_CORE=concurrent.
 * A low-lane render runs in a later task (MessageChannel), a sync one in a
 * microtask. So "the DOM already changed after the microtasks drained" means the
 * render went to the sync lane, and `deferRender` did not apply to it.
 */
const { h, mount, render, nextTick } = lithent;
const core = lithent as typeof lithent & {
  deferRender?: (scope: () => void) => void;
  whenIdle?: () => Promise<void>;
};
const concurrent = typeof core.deferRender === 'function';

const stops: (() => void)[] = [];
afterEach(() => {
  stops.splice(0).forEach(stop => stop());
});

const draw = (node: Parameters<typeof render>[0]) => {
  const host = document.createElement('div');
  stops.push(render(node, host));
  return host;
};

/** Drains microtasks only. A low-lane task cannot run inside this. */
const drainMicrotasks = async () => {
  for (let i = 0; i < 5; i++) await nextTick();
};

describe.skipIf(!concurrent)('deferRender with state-ref writes', () => {
  it('control: a direct store(renew) render waits for the low lane', async () => {
    const store = createStore({ n: 0 });
    const View = mount(renew => {
      const ref = store(renew);
      return () => h('i', {}, String(ref.n.value));
    });
    const host = draw(h(View, {}));
    await drainMicrotasks();
    expect(host.textContent).toBe('0');

    core.deferRender!(() => {
      store().n.value = 1;
    });

    await drainMicrotasks();
    expect(host.textContent, 'not drawn by the sync lane').toBe('0');

    await core.whenIdle!();
    expect(host.textContent, 'drawn by the low lane').toBe('1');
  });

  it('connectLithent: a write inside deferRender renders at low priority', async () => {
    const store = createStore({ n: 0 });
    const View = mount(() => {
      const value = connectLithent(store);
      return () => h('i', {}, String(value().n.value));
    });
    const host = draw(h(View, {}));
    // connectLithent subscribes in mountCallback and redraws once after it.
    await drainMicrotasks();
    await core.whenIdle!();
    expect(host.textContent).toBe('0');

    core.deferRender!(() => {
      store().n.value = 1;
    });

    await drainMicrotasks();
    expect(host.textContent, 'not drawn by the sync lane').toBe('0');

    await core.whenIdle!();
    expect(host.textContent, 'drawn by the low lane').toBe('1');
  });

  it('connectLithent: a combineWatch follows every store without a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stops.push(() => warn.mockRestore());
    const left = createStore({ n: 0 });
    const right = createStore(0);
    const pair = combineWatch([left, right] as const);
    const nested = combineWatch([pair, right] as const);
    const View = mount(() => {
      const pairRef = connectLithent(pair);
      const nestedRef = connectLithent(nested);
      return () => {
        const [a, b] = pairRef();
        const [inner] = nestedRef();
        return h('i', {}, `${a.n.value} ${b.value} ${inner[0].n.value}`);
      };
    });
    const host = draw(h(View, {}));
    await drainMicrotasks();
    await core.whenIdle!();
    expect(host.textContent).toBe('0 0 0');

    core.deferRender!(() => {
      left().n.value = 1;
      right().value = 2;
    });
    await drainMicrotasks();
    expect(host.textContent, 'not drawn by the sync lane').toBe('0 0 0');
    await core.whenIdle!();
    expect(host.textContent, 'drawn by the low lane').toBe('1 2 1');
    expect(warn).not.toHaveBeenCalled();
  });
});
