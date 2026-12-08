import { afterEach, describe, expect, it } from 'vitest';
import * as lithent from 'lithent';
import { createStore } from 'state-ref';
import { connectLithent } from '@/index';

/**
 * The connector calls `renew()` as soon as a watched path changes (DC-QH-50).
 * These cases run on both cores and pin down what that relies on:
 * Lithent's queue keeps one render per component, and a renew raised during a
 * flush for a component already drawn in it is drawn too. The second needs
 * `lithent@1.25.2` / `lithent-concurrent@0.2.2` or later, which is why the
 * peer floor is `^1.27.1`.
 */
const { h, mount, render, nextTick, mountCallback } = lithent;
const core = lithent as typeof lithent & { whenIdle?: () => Promise<void> };

const stops: (() => void)[] = [];
afterEach(() => {
  stops.splice(0).forEach(stop => stop());
});

const draw = (node: Parameters<typeof render>[0]) => {
  const host = document.createElement('div');
  stops.push(render(node, host));
  return host;
};

/** Microtasks, then the concurrent low lane if there is one. */
const settle = async () => {
  for (let i = 0; i < 6; i++) await nextTick();
  if (core.whenIdle) await core.whenIdle();
  for (let i = 0; i < 6; i++) await nextTick();
};

describe('connectLithent renew timing (T-QH-66)', () => {
  it('renders a component once for many writes in one tick', async () => {
    const store = createStore({ n: 0 });
    let renders = 0;
    const View = mount(() => {
      const value = connectLithent(store);
      return () => {
        renders += 1;
        return h('i', {}, String(value().n.value));
      };
    });
    const host = draw(h(View, {}));
    await settle();
    const before = renders;

    for (let i = 1; i <= 20; i++) store().n.value = i;
    await settle();

    expect(host.textContent).toBe('20');
    expect(renders - before).toBe(1);
  });

  it('draws a renew raised during a flush for a component already drawn in it', async () => {
    const store = createStore({ show: false, n: 0 });
    const Child = mount(() => {
      mountCallback(() => {
        store().n.value = 42;
      });
      return () => h('b', {}, 'c');
    });
    const Sibling = mount(() => {
      const value = connectLithent(store);
      return () => h('i', {}, String(value().n.value));
    });
    const Toggle = mount(() => {
      const value = connectLithent(store);
      return () => h('span', {}, value().show.value ? h(Child, {}) : null);
    });
    const host = draw(h('div', {}, h(Sibling, {}), h(Toggle, {})));
    await settle();
    expect(host.textContent).toBe('0');

    // Sibling is queued first and drawn first. Toggle then mounts Child, whose
    // mountCallback writes n again and renews Sibling inside the same flush.
    store().n.value = 1;
    store().show.value = true;
    await settle();

    expect(host.textContent).toBe('42c');
  });
});
