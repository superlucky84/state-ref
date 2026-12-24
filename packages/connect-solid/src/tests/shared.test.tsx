/**
 * docs/shared-store (T-SH-10): a component connected to a shared watch before
 * any bundle has provided the store.
 */
import { render, cleanup } from '@solidjs/testing-library';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { onMount } from 'solid-js';
import type { Accessor } from 'solid-js';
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
import { connectSolidView, type ViewWatch } from '@/index';

type Subs = { loaded: boolean; mySubs: number[] | null; noise: number };
type LoadedSubs = Subs & { loaded: true; mySubs: number[] };

const text = (ref: SharedRef<number>) =>
  isProvided(ref) ? String(ref.value) : 'none';

/** `combineWatch` with a shared watch, which its types do not know. */
const withShared = (shared: SharedWatch<number>, other: unknown) =>
  combineWatch([shared, other] as never) as unknown as ViewWatch<
    [SharedRef<number>, StateRefStore<number>]
  >;

/** A component that draws what `read` selects while it is set up. */
const View = (props: {
  read: () => Accessor<unknown>;
  onReady?: () => void;
}) => {
  const value = props.read();
  onMount(() => props.onReady?.());
  return <i>{String(value())}</i>;
};

describe('a shared watch through connectSolidView', () => {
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

  it('draws each stage of a store that arrives after the component', () => {
    const useSubs = connectSolidView(sharedWatch<Subs, LoadedSubs>('subs'));
    let selections = 0;
    const read = () =>
      useSubs(subs => {
        selections += 1;
        if (!isProvided(subs)) return 'none';
        if (!isReady(subs)) return 'loading';
        return subs.mySubs.value.length;
      });
    const { container } = render(() => <View read={read} />);
    expect(container.textContent).toBe('none');

    const subs = provideShared(
      'subs',
      createStore<Subs>({ loaded: false, mySubs: null, noise: 0 }),
      { ready: ref => ref.loaded.value }
    )();
    expect(container.textContent).toBe('loading');

    subs.mySubs.value = [1, 2, 3];
    subs.loaded.value = true;
    expect(container.textContent).toBe('3');

    const settled = selections;
    subs.noise.value = 1;
    expect(selections).toBe(settled);
  });

  it.each(['before', 'after', 'during'])(
    'follows a store that is provided %s the mount, also in combineWatch',
    when => {
      const count = createStore(1);
      const other = createStore(1);
      const shared = sharedWatch<number>('count');
      const useCount = connectSolidView(shared);
      const usePair = connectSolidView(withShared(shared, other));
      const provide = () => void provideShared('count', count);

      if (when === 'before') provide();
      const pair = () =>
        usePair(
          ([countRef, otherRef]) => `${text(countRef)}/${otherRef.value}`
        );
      const { container } = render(() => (
        <>
          <View read={() => useCount(text)} />{' '}
          <View read={pair} onReady={when === 'during' ? provide : undefined} />
        </>
      ));
      if (when === 'after') {
        expect(container.textContent).toBe('none none/1');
        other().value = 2;
        expect(container.textContent).toBe('none none/2');
        other().value = 1;
        provide();
      }
      expect(container.textContent).toBe('1 1/1');

      count().value = 50;
      expect(container.textContent).toBe('50 50/1');
      other().value = 3;
      expect(container.textContent).toBe('50 50/3');
    }
  );

  it.each(['before', 'after'])(
    'selects nothing more once the component left %s the store arrives',
    when => {
      const useCount = connectSolidView(sharedWatch<number>('count'));
      let selections = 0;
      const read = () =>
        useCount(ref => {
          selections += 1;
          return text(ref);
        });
      const { unmount } = render(() => <View read={read} />);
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
