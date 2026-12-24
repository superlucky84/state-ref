/**
 * docs/shared-store (T-SH-10): a hook made from a shared watch before any
 * bundle has provided the store. A ref without a store throws when it is read,
 * so the connector must leave it alone until the component's own guard opens.
 */
import { StrictMode, type ReactNode } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { combineWatch, createStore } from 'state-ref';
import type { StateRefStore } from 'state-ref';
import {
  isProvided,
  isReady,
  provideShared,
  sharedWatch,
  type SharedRef,
  type SharedWatch,
} from 'state-ref/shared';
import { connectReactView, type ViewWatch } from '@/index';

type Subs = { loaded: boolean; mySubs: number[] | null; noise: number };
type LoadedSubs = Subs & { loaded: true; mySubs: number[] };

if (import.meta.vitest) {
  const { describe, it, expect, beforeEach, afterEach, vi } = import.meta
    .vitest;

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

  const text = (ref: SharedRef<number>) =>
    isProvided(ref) ? String(ref.value) : 'none';

  /** `combineWatch` with a shared watch, which its types do not know. */
  const withShared = (shared: SharedWatch<number>, other: unknown) =>
    combineWatch([shared, other] as never) as unknown as ViewWatch<
      [SharedRef<number>, StateRefStore<number>]
    >;

  describe.each([
    ['a plain mount', (ui: ReactNode) => ui],
    ['StrictMode', (ui: ReactNode) => <StrictMode>{ui}</StrictMode>],
  ])('a shared watch through connectReactView in %s', (_mode, wrap) => {
    it('draws each stage of a store that arrives after the component', () => {
      const useSubs = connectReactView(sharedWatch<Subs, LoadedSubs>('subs'));
      let renders = 0;
      function Badge() {
        renders += 1;
        const subs = useSubs();
        if (!isProvided(subs)) return <i>none</i>;
        if (!isReady(subs)) return <i>loading</i>;
        return <i>{subs.mySubs.value.length}</i>;
      }
      const { container } = render(wrap(<Badge />));
      expect(container.textContent).toBe('none');

      let subs!: StateRefStore<Subs>;
      act(() => {
        subs = provideShared(
          'subs',
          createStore<Subs>({ loaded: false, mySubs: null, noise: 0 }),
          { ready: ref => ref.loaded.value }
        )();
      });
      expect(container.textContent).toBe('loading');

      act(() => {
        subs.mySubs.value = [1, 2, 3];
        subs.loaded.value = true;
      });
      expect(container.textContent).toBe('3');

      const settled = renders;
      act(() => {
        subs.noise.value = 1;
      });
      expect(renders).toBe(settled);
    });

    it.each(['before', 'after'])(
      'follows a store that is provided %s the mount, also in combineWatch',
      when => {
        const count = createStore(1);
        const other = createStore(1);
        const shared = sharedWatch<number>('count');
        const useCount = connectReactView(shared);
        const usePair = connectReactView(withShared(shared, other));
        const One = () => <i>{text(useCount())}</i>;
        const Two = () => {
          const [countRef, otherRef] = usePair();
          return <b>{` ${text(countRef)}/${otherRef.value}`}</b>;
        };

        if (when === 'before') provideShared('count', count);
        const { container } = render(
          wrap(
            <>
              <One />
              <Two />
            </>
          )
        );
        if (when === 'after') {
          expect(container.textContent).toBe('none none/1');
          act(() => {
            other().value = 2;
          });
          expect(container.textContent).toBe('none none/2');
          act(() => {
            other().value = 1;
            provideShared('count', count);
          });
        }
        expect(container.textContent).toBe('1 1/1');

        act(() => {
          count().value = 50;
        });
        expect(container.textContent).toBe('50 50/1');
        act(() => {
          other().value = 3;
        });
        expect(container.textContent).toBe('50 50/3');
      }
    );

    it('follows a combineWatch that is provided while the component mounts', () => {
      const left = createStore(1);
      const right = createStore(2);
      const pairWatch = combineWatch([left, right]);
      const usePair = connectReactView(sharedWatch<[number, number]>('pair'));
      function Pair() {
        const pair = usePair();
        return (
          <i>
            {isProvided(pair) ? `${pair[0].value} ${pair[1].value}` : 'none'}
          </i>
        );
      }
      // Runs after the draw and before React subscribes.
      const provide = (host: unknown) =>
        void (host && provideShared('pair', pairWatch));
      const { container } = render(
        wrap(
          <p ref={provide}>
            <Pair />
          </p>
        )
      );
      expect(container.textContent).toBe('1 2');
      act(() => {
        right().value = 5;
      });
      expect(container.textContent).toBe('1 5');
    });

    it('subscribes to nothing once the component left', () => {
      const useCount = connectReactView(sharedWatch<number>('count'));
      let renders = 0;
      const Count = () => {
        renders += 1;
        return <i>{text(useCount())}</i>;
      };
      render(wrap(<Count />)).unmount();
      const before = renders;
      act(() => {
        provideShared('count', createStore(0))().value = 1;
      });
      expect(renders).toBe(before);
    });
  });

  it('draws a pending ref on the server', () => {
    const shared = sharedWatch<number>('count');
    const useCount = connectReactView(shared);
    const usePair = connectReactView(withShared(shared, createStore(1)));
    const View = () => <i>{`${text(useCount())} ${text(usePair()[0])}`}</i>;
    expect(renderToString(<View />)).toBe('<i>none none</i>');
  });
}
