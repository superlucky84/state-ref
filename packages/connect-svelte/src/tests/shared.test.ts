/**
 * docs/shared-store (T-SH-10): a component connected to a shared watch before
 * any bundle has provided the store.
 */
import { render, cleanup } from '@testing-library/svelte';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { tick } from 'svelte';
import { combineWatch, createStore } from 'state-ref';
import type { StateRefStore } from 'state-ref';
import {
  isProvided,
  isReady,
  pendingShared,
  provideShared,
  sharedWatch,
  type SharedRef,
  type SharedWatch,
} from 'state-ref/shared';
import { connectSvelteView, type ViewWatch } from '@/index';
import SharedView from '@/tests/svelte/SharedView.svelte';

type Subs = { loaded: boolean; mySubs: number[] | null; noise: number };
type LoadedSubs = Subs & { loaded: true; mySubs: number[] };

const text = (ref: SharedRef<number>) =>
  isProvided(ref) ? String(ref.value) : 'none';

/** `combineWatch` with a shared watch, which its types do not know. */
const withShared = (shared: SharedWatch<number>, other: unknown) =>
  combineWatch([shared, other] as never) as unknown as ViewWatch<
    [SharedRef<number>, StateRefStore<number>]
  >;

describe('a shared watch through connectSvelteView', () => {
  const printed: string[] = [];

  beforeEach(() => {
    printed.length = 0;
    const print = (...args: unknown[]) => void printed.push(String(args[0]));
    vi.spyOn(console, 'warn').mockImplementation(print);
    vi.spyOn(console, 'error').mockImplementation(print);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Reflect.deleteProperty(globalThis, Symbol.for('state-ref.shared'));
    expect(printed).toEqual([]);
  });

  it('draws each stage of a store that arrives after the component', async () => {
    const useSubs = connectSvelteView(sharedWatch<Subs, LoadedSubs>('subs'));
    let selections = 0;
    const { container } = render(SharedView, {
      read: () =>
        useSubs(subs => {
          selections += 1;
          if (!isProvided(subs)) return 'none';
          if (!isReady(subs)) return 'loading';
          return subs.mySubs.value.length;
        }),
    });
    expect(container.textContent).toBe('none');

    const subs = provideShared(
      'subs',
      createStore<Subs>({ loaded: false, mySubs: null, noise: 0 }),
      { ready: ref => ref.loaded.value }
    )();
    await tick();
    expect(container.textContent).toBe('loading');

    subs.mySubs.value = [1, 2, 3];
    subs.loaded.value = true;
    await tick();
    expect(container.textContent).toBe('3');

    const settled = selections;
    subs.noise.value = 1;
    expect(selections).toBe(settled);
  });

  it.each(['before', 'after', 'during'])(
    'follows a store that is provided %s the mount, also in combineWatch',
    async when => {
      const count = createStore(1);
      const other = createStore(1);
      const shared = sharedWatch<number>('count');
      const useCount = connectSvelteView(shared);
      const usePair = connectSvelteView(withShared(shared, other));
      const provide = () => void provideShared('count', count);

      if (when === 'before') provide();
      const one = render(SharedView, { read: () => useCount(text) });
      const two = render(SharedView, {
        read: () =>
          usePair(
            ([countRef, otherRef]) => `${text(countRef)}/${otherRef.value}`
          ),
        onReady: when === 'during' ? provide : undefined,
      });
      const shown = () =>
        `${one.container.textContent} ${two.container.textContent}`;
      if (when === 'after') {
        expect(shown()).toBe('none none/1');
        other().value = 2;
        await tick();
        expect(shown()).toBe('none none/2');
        other().value = 1;
        provide();
      }
      await tick();
      expect(shown()).toBe('1 1/1');

      count().value = 50;
      await tick();
      expect(shown()).toBe('50 50/1');
      other().value = 3;
      await tick();
      expect(shown()).toBe('50 50/3');
    }
  );

  it.each(['before', 'after'])(
    'selects nothing more once the component left %s the store arrives',
    when => {
      const useCount = connectSvelteView(sharedWatch<number>('count'));
      let selections = 0;
      const { unmount } = render(SharedView, {
        read: () =>
          useCount(ref => {
            selections += 1;
            return text(ref);
          }),
      });
      expect(pendingShared()).toEqual(['count']);

      const count = createStore(0);
      if (when === 'after') provideShared('count', count);
      unmount();
      expect(pendingShared()).toEqual([]);
      const settled = selections;
      if (when === 'before') provideShared('count', count);
      count().value = 1;
      expect(selections).toBe(settled);
    }
  );
});
