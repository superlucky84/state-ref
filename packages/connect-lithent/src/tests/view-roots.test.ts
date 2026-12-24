import { afterEach, describe, expect, it, vi } from 'vitest';
import * as lithent from 'lithent';
import { combineWatch, createStore } from 'state-ref';
import type { StateRefStore } from 'state-ref';
import { isProvided, provideShared, sharedWatch } from 'state-ref/shared';
import type { SharedRef } from 'state-ref/shared';
import { connectLithent, connectLithentView, type ViewWatch } from '@/index';

/**
 * The connector reads every store behind a view so that any write restarts a
 * concurrent build (`notifyStoreWrite`). These are the views that are not one
 * store: a `combineWatch`, and a shared watch without a store yet.
 */
const { h, mount, render, nextTick } = lithent;
const concurrent = 'notifyStoreWrite' in lithent;

const stops: (() => void)[] = [];
afterEach(() => {
  stops.splice(0).forEach(stop => stop());
  Reflect.deleteProperty(globalThis, Symbol.for('state-ref.shared'));
});
const draw = (node: Parameters<typeof render>[0]) => {
  const host = document.createElement('div');
  stops.push(render(node, host));
  return host;
};
const tick = async () => {
  for (let i = 0; i < 5; i++) await nextTick();
};

describe('a combineWatch', () => {
  it.skipIf(!concurrent).each([
    ['the first store', 0],
    ['the second store', 1],
    ['a store of a nested combineWatch', 2],
    ['a shared store', 3],
  ])(
    'restarts a build when an unread path of %s changed in it',
    async (_name, written) => {
      const stores = [0, 1, 2, 3].map(() =>
        createStore({ read: 0, unread: 0 })
      );
      const [first, second, third, fourth] = stores;
      provideShared('fourth', fourth);
      const view = combineWatch([
        first,
        second,
        combineWatch([createStore(0), third]),
        sharedWatch('fourth') as unknown as typeof fourth,
      ]);
      const unread = () => stores[written]().unread;
      let armed = false;
      let redraw!: () => boolean;
      let builds = 0;
      const Child = mount(() => () => {
        if (armed) {
          armed = false;
          unread().value = 1;
        }
        return h('i', {}, String(unread().value));
      });
      const Parent = mount(renew => {
        redraw = renew;
        const refs = connectLithent(view);
        return () => {
          builds++;
          // Read outside the view, so only a restart can bring it up to date.
          const seen = `${refs()[0].read.value}:${unread().value}`;
          return h('p', {}, h('b', {}, seen), h(Child, {}));
        };
      });
      const host = draw(h(Parent, {}));
      await tick();
      expect(host.innerHTML).toBe('<p><b>0:0</b><i>0</i></p>');

      builds = 0;
      armed = true;
      redraw();
      await tick();
      expect(host.innerHTML).toBe('<p><b>0:1</b><i>1</i></p>');
      expect(builds).toBe(2);
    }
  );
});

describe('a shared watch without a store', () => {
  it('waits for the store, alone and in a combineWatch', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stops.push(() => warn.mockRestore());
    const count = createStore(1);
    const other = createStore(1);
    const shared = sharedWatch<number>('count');
    // Neither type knows a ref that may have no store.
    type Ref = { readonly value: unknown };
    const one = shared as unknown as ViewWatch<Ref>;
    const two = combineWatch([shared, other] as never) as unknown as ViewWatch<
      Ref & [SharedRef<number>, StateRefStore<number>]
    >;
    const text = (ref: unknown) => {
      const countRef = ref as SharedRef<number>;
      return isProvided(countRef) ? String(countRef.value) : 'none';
    };
    const View = mount(() => {
      const oneRef = connectLithentView(one);
      const twoRef = connectLithentView(two);
      return () => {
        const [countRef, otherRef] = twoRef();
        return h(
          'i',
          {},
          `${text(oneRef())} ${text(countRef)}/${otherRef.value}`
        );
      };
    });
    const host = draw(h(View, {}));
    await tick();
    expect(host.textContent).toBe('none none/1');

    provideShared('count', count);
    await tick();
    expect(host.textContent).toBe('1 1/1');
    count().value = 50;
    other().value = 2;
    await tick();
    expect(host.textContent).toBe('50 50/2');
    expect(warn).not.toHaveBeenCalled();
  });
});
