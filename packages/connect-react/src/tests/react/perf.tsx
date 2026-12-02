/**
 * T-PERF-06: @stateref/connect-react single-render mount via DEFERRED_CONNECT
 * (docs/perf-optimization/DESIGN.md, DC-PERF-03).
 */
import { StrictMode, act, useLayoutEffect } from 'react';
import { render, cleanup } from '@testing-library/react';
import {
  createStore,
  createStoreManualSync,
  combineWatch,
  createComputed,
} from 'state-ref';
import { batch } from 'state-ref/batch';
import { createDraft } from 'state-ref/draft';
import type { Watch } from 'state-ref';
import { connectReact, connectReactView } from '@/index';

type State = {
  n: number;
  other: number;
  mode: 'a' | 'b';
  a: number;
  b: number;
};

if (import.meta.vitest) {
  const { describe, it, expect, afterEach } = import.meta.vitest;

  afterEach(() => cleanup());

  describe('T-PERF-06 deferred connect single-render mount', () => {
    it('mounts in a single render and subscribes to read paths', () => {
      const watch = createStore({ n: 0, other: 0 });
      const writer = watch();
      const useStore = connectReact(watch);
      let renders = 0;

      function View() {
        renders += 1;
        const store = useStore();
        return <span data-testid="n">{store.n.value}</span>;
      }

      const screen = render(<View />);
      expect(renders).toBe(1);
      expect(screen.getByTestId('n').textContent).toBe('0');

      act(() => {
        writer.other.value = 1;
      });
      expect(renders).toBe(1);

      act(() => {
        writer.n.value = 2;
      });
      expect(renders).toBe(2);
      expect(screen.getByTestId('n').textContent).toBe('2');
    });

    it('catches a write landing between render and subscribe()', () => {
      const watch = createStore({ n: 0, other: 0 });
      const writer = watch();
      const useStore = connectReact(watch);
      let wrote = false;

      function View() {
        const store = useStore();
        useLayoutEffect(() => {
          if (!wrote) {
            wrote = true;
            writer.n.value = 7;
          }
        }, []);
        return <span data-testid="n">{store.n.value}</span>;
      }

      const screen = render(<View />);
      expect(screen.getByTestId('n').textContent).toBe('7');
    });

    it('does not re-render for an unrelated write between render and subscribe()', () => {
      const watch = createStore({ n: 0, other: 0 });
      const writer = watch();
      const useStore = connectReact(watch);
      let renders = 0;
      let wrote = false;

      function View() {
        renders += 1;
        const store = useStore();
        useLayoutEffect(() => {
          if (!wrote) {
            wrote = true;
            writer.other.value = 99;
          }
        }, []);
        return <span data-testid="n">{store.n.value}</span>;
      }

      const screen = render(<View />);
      expect(renders).toBe(1);
      expect(screen.getByTestId('n').textContent).toBe('0');

      act(() => {
        writer.n.value = 4;
      });
      expect(renders).toBe(2);
      expect(screen.getByTestId('n').textContent).toBe('4');
    });

    it('avoids snapshot collision on primitive number stores (0 and 1)', () => {
      for (const initial of [0, 1]) {
        const watch = createStore<number>(initial);
        const writer = watch();
        const useNum = connectReact(watch);
        let renders = 0;

        function View() {
          renders += 1;
          return <span data-testid={`v-${initial}`}>{useNum().value}</span>;
        }

        const screen = render(<View />);
        expect(renders).toBe(1);
        expect(screen.getByTestId(`v-${initial}`).textContent).toBe(
          String(initial)
        );

        act(() => {
          writer.value = initial + 1;
        });
        expect(screen.getByTestId(`v-${initial}`).textContent).toBe(
          String(initial + 1)
        );

        act(() => {
          writer.value = initial + 2;
        });
        expect(screen.getByTestId(`v-${initial}`).textContent).toBe(
          String(initial + 2)
        );

        cleanup();
      }
    });

    it('survives StrictMode simulated unmount/remount without extra post-subscribe renders', () => {
      const watch = createStore({ n: 0, other: 0 });
      const writer = watch();
      const useStore = connectReact(watch);
      let renders = 0;

      function View() {
        renders += 1;
        const store = useStore();
        return <span data-testid="n">{store.n.value}</span>;
      }

      const screen = render(
        <StrictMode>
          <View />
        </StrictMode>
      );
      // StrictMode double-invokes the render body itself, but subscribe() must
      // not schedule an additional post-commit render pass (which would be 4).
      expect(renders).toBe(2);
      expect(screen.getByTestId('n').textContent).toBe('0');

      act(() => {
        writer.n.value = 3;
      });
      expect(screen.getByTestId('n').textContent).toBe('3');

      screen.unmount();
      const afterUnmount = renders;
      act(() => {
        writer.n.value = 4;
      });
      expect(renders).toBe(afterUnmount);
    });

    it('narrows store-driven branches when trackDeps is enabled', () => {
      const watch = createStore<State>(
        { n: 0, other: 0, mode: 'a', a: 1, b: 10 },
        { trackDeps: true }
      );
      const writer = watch();
      const useStore = connectReact(watch);
      let renders = 0;

      function View() {
        renders += 1;
        const store = useStore();
        const value = store.mode.value === 'a' ? store.a.value : store.b.value;
        return <span data-testid="out">{value}</span>;
      }

      const screen = render(<View />);
      expect(renders).toBe(1);
      expect(screen.getByTestId('out').textContent).toBe('1');

      act(() => {
        writer.mode.value = 'b';
      });
      expect(renders).toBe(2);
      expect(screen.getByTestId('out').textContent).toBe('10');

      // Branch "a" is no longer read and must stop waking the component.
      act(() => {
        writer.a.value = 2;
      });
      expect(renders).toBe(2);

      // Branch "b" still wakes the component.
      act(() => {
        writer.b.value = 20;
      });
      expect(renders).toBe(3);
      expect(screen.getByTestId('out').textContent).toBe('20');
    });

    it('tracks array iteration on initial render without a second render', () => {
      const watch = createStore({ items: ['a', 'b'] });
      const writer = watch();
      const useStore = connectReact(watch);
      let renders = 0;

      function View() {
        renders += 1;
        const store = useStore();
        return (
          <ul data-testid="list">
            {[...store.items].map((item, idx) => (
              <li key={idx}>{item.value}</li>
            ))}
          </ul>
        );
      }

      const screen = render(<View />);
      expect(renders).toBe(1);
      expect(screen.getByTestId('list').textContent).toBe('ab');

      act(() => {
        writer.items.value = [...writer.items.value, 'c'];
      });
      expect(renders).toBe(2);
      expect(screen.getByTestId('list').textContent).toBe('abc');
    });

    it('works with createStoreManualSync and keeps readonly enforcement', () => {
      const store = createStoreManualSync({ n: 1 });
      const useStore = connectReact(store.watch);
      let renders = 0;
      let capturedRef: any;

      function View() {
        renders += 1;
        capturedRef = useStore();
        return <span data-testid="n">{capturedRef.n.value}</span>;
      }

      const screen = render(<View />);
      expect(renders).toBe(1);
      expect(screen.getByTestId('n').textContent).toBe('1');
      expect(() => {
        capturedRef.n.value = 2;
      }).toThrow('direct modification is not allowed');

      store.updateRef.n.value = 5;
      expect(renders).toBe(1);

      act(() => {
        store.sync();
      });
      expect(renders).toBe(2);
      expect(screen.getByTestId('n').textContent).toBe('5');
    });

    it('falls back cleanly for createComputed, combineWatch, and custom ViewWatch', () => {
      const a = createStore({ n: 2 });
      const b = createStore({ n: 3 });
      const computed = createComputed<
        [Watch<{ n: number }>, Watch<{ n: number }>],
        number
      >([a, b], ([sa, sb]) => sa.n.value + sb.n.value);
      const combined = combineWatch([a, b] as const);
      const customWrapper: Watch<{ n: number }> = ((renew?: any, opt?: any) =>
        (a as any)(renew, opt)) as Watch<{ n: number }>;

      const useComputed = connectReactView(computed as any);
      const useCombined = connectReact(combined as any);
      const useCustom = connectReact(customWrapper);

      function View() {
        const sum = (useComputed() as any).value;
        const [first, second] = useCombined() as any;
        const custom = useCustom();
        return (
          <span data-testid="fb">
            {sum}:{first.n.value + second.n.value}:{custom.n.value}
          </span>
        );
      }

      const screen = render(<View />);
      expect(screen.getByTestId('fb').textContent).toBe('5:5:2');

      act(() => {
        a().n.value = 10;
      });
      expect(screen.getByTestId('fb').textContent).toBe('13:13:10');
    });

    it('coalesces batch() writes after single-render mount (T-PERF-07)', () => {
      const watch = createStore({ a: 1, b: 2 });
      const writer = watch();
      const useStore = connectReact(watch);
      let renders = 0;

      function View() {
        renders += 1;
        const store = useStore();
        return <span data-testid="sum">{store.a.value + store.b.value}</span>;
      }

      const screen = render(<View />);
      expect(renders).toBe(1);
      expect(screen.getByTestId('sum').textContent).toBe('3');

      act(() => {
        batch(() => {
          writer.a.value = 10;
          writer.b.value = 20;
        });
      });
      expect(renders).toBe(2);
      expect(screen.getByTestId('sum').textContent).toBe('30');
    });

    it('narrows trackDeps branches cleanly under StrictMode (T-PERF-07)', () => {
      const watch = createStore<State>(
        { n: 0, other: 0, mode: 'a', a: 1, b: 10 },
        { trackDeps: true }
      );
      const writer = watch();
      const useStore = connectReact(watch);
      let renders = 0;

      function View() {
        renders += 1;
        const store = useStore();
        return (
          <span data-testid="strict-td">
            {store.mode.value === 'a' ? store.a.value : store.b.value}
          </span>
        );
      }

      const screen = render(
        <StrictMode>
          <View />
        </StrictMode>
      );
      expect(screen.getByTestId('strict-td').textContent).toBe('1');

      act(() => {
        writer.mode.value = 'b';
      });
      expect(screen.getByTestId('strict-td').textContent).toBe('10');

      const afterSwitch = renders;
      act(() => {
        writer.a.value = 99;
      });
      expect(renders).toBe(afterSwitch);

      act(() => {
        writer.b.value = 25;
      });
      expect(screen.getByTestId('strict-td').textContent).toBe('25');
    });

    it('falls back cleanly for createDraft().watch (T-PERF-07)', () => {
      const source = createStore({ title: 'init' })();
      const draft = createDraft(source);
      const useDraft = connectReact(draft.watch);

      function View() {
        const store = useDraft();
        return <span data-testid="draft">{store.title.value}</span>;
      }

      const screen = render(<View />);
      expect(screen.getByTestId('draft').textContent).toBe('init');

      act(() => {
        draft.ref.title.value = 'edited';
      });
      expect(screen.getByTestId('draft').textContent).toBe('edited');
    });
  });
}
