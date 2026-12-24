/**
 * What the fallback link hands React before it subscribes (`src/index.ts`).
 *
 * That snapshot is read from the view itself, so reading it must not leave a
 * trace: `combineWatch` warns when its own `.value` is read, builds a new
 * array on each read, and a root that is a number can equal the counter that
 * replaces it.
 */
import { StrictMode, type ReactNode } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { combineWatch, createStore } from 'state-ref';
import type { Watch } from 'state-ref';
import { createDraft } from 'state-ref/draft';
import { connectReact, connectReactView } from '@/index';

if (import.meta.vitest) {
  const { describe, it, expect, beforeEach, afterEach, vi } = import.meta
    .vitest;

  describe('the snapshot of a combineWatch', () => {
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
    });

    function setup() {
      const user = createStore({ name: 'Lee', age: 20 });
      const count = createStore(1);
      const pair = combineWatch([user, count] as const);
      const usePair = connectReact(pair);
      const useNested = connectReact(combineWatch([pair, count] as const));
      const drawn = { pair: 0, nested: 0 };

      function Pair() {
        drawn.pair += 1;
        const [userRef, countRef] = usePair();
        return <i>{`${userRef.name.value} ${countRef.value}`}</i>;
      }
      function Nested() {
        drawn.nested += 1;
        const [pairRef, countRef] = useNested();
        return <b>{`${pairRef[0].name.value} ${countRef.value}`}</b>;
      }
      const ui = (
        <>
          <Pair />
          <Nested />
        </>
      );
      return { user: user(), count: count(), drawn, ui };
    }

    for (const [mode, wrap] of [
      ['a plain mount', (ui: ReactNode) => ui],
      ['StrictMode', (ui: ReactNode) => <StrictMode>{ui}</StrictMode>],
    ] as const) {
      it(`prints nothing and follows both stores in ${mode}`, () => {
        const { user, count, ui } = setup();
        const { container } = render(wrap(ui));
        expect(container.textContent).toBe('Lee 1Lee 1');

        act(() => {
          user.name.value = 'Kim';
        });
        expect(container.textContent).toBe('Kim 1Kim 1');
        act(() => {
          count.value = 2;
        });
        expect(container.textContent).toBe('Kim 2Kim 2');
        expect(printed).toEqual([]);
      });
    }

    it('draws only for the paths it read', () => {
      const { user, count, drawn, ui } = setup();
      render(ui);
      expect(drawn).toEqual({ pair: 2, nested: 2 });

      act(() => {
        user.age.value = 21;
      });
      expect(drawn).toEqual({ pair: 2, nested: 2 });
      act(() => {
        count.value = 2;
      });
      expect(drawn).toEqual({ pair: 3, nested: 3 });
    });

    it('prints nothing on the server and while hydrating', async () => {
      const { user, ui } = setup();
      const container = document.createElement('div');
      container.innerHTML = renderToString(ui);
      expect(container.textContent).toBe('Lee 1Lee 1');

      let root!: Root;
      await act(async () => {
        root = hydrateRoot(container, ui);
      });
      act(() => {
        user.name.value = 'Kim';
      });
      expect(container.textContent).toBe('Kim 1Kim 1');
      act(() => root.unmount());
      expect(printed).toEqual([]);
    });

    it('prints nothing for an empty list', () => {
      const useNothing = connectReact(combineWatch([]));
      const Empty = () => <i>{String(useNothing().length)}</i>;
      expect(render(<Empty />).container.textContent).toBe('0');
      expect(printed).toEqual([]);
    });

    it("still warns when a component reads the combined '.value' itself", () => {
      const useOne = connectReact(combineWatch([createStore(1)] as const));
      const Whole = () => <i>{String(useOne().value)}</i>;
      expect(render(<Whole />).container.textContent).toBe('1');
      expect(printed.length).toBeGreaterThan(0);
      expect(printed[0]).toContain("cannot directly access the nested 'value'");
    });
  });

  describe('a view that only looks like a combineWatch', () => {
    afterEach(() => cleanup());

    type Case = {
      name: string;
      from: unknown;
      to: unknown;
      /** What the custom view hands out for the store's ref. */
      view?: (ref: any) => unknown;
      read: (view: any) => unknown;
      shown: [string, string];
    };
    const cases: Case[] = [
      {
        name: 'a store of null',
        from: null,
        to: 'text',
        read: ref => ref.value,
        shown: ['null', 'text'],
      },
      {
        name: 'a store of an array',
        from: [1, 2],
        to: [3],
        read: ref => ref.value.join(),
        shown: ['1,2', '3'],
      },
      {
        name: 'a store of an object with a length',
        from: { length: 2 },
        to: { length: 3 },
        read: ref => ref.length.value,
        shown: ['2', '3'],
      },
      {
        name: 'a view that is an array',
        from: 5,
        to: 6,
        view: ref => [ref, null, 'label'],
        read: ([ref]) => ref.value,
        shown: ['5', '6'],
      },
      {
        name: 'a view that is an object with a length',
        from: 'ab',
        to: 'abc',
        view: ref => ({
          get value() {
            return ref.value;
          },
          get length() {
            return ref.value.length;
          },
        }),
        read: view => `${view.value} ${view.length}`,
        shown: ['ab 2', 'abc 3'],
      },
      {
        name: 'a view that is a string',
        from: 'ab',
        to: 'abc',
        view: ref => `<${ref.value}>`,
        read: text => text,
        // A string is not live, so the component keeps what it was given.
        shown: ['<ab>', '<ab>'],
      },
      {
        name: 'a view that is a function',
        from: 5,
        to: 6,
        view: ref => (step: number) => ref.value + step,
        read: add => add(1),
        shown: ['6', '7'],
      },
    ];

    it.each(cases)('follows $name', ({ from, to, view, read, shown }) => {
      const store = createStore<unknown>(from);
      const useView = connectReactView<unknown>((renew, option) => {
        const ref = store(renew as never, option);
        return view ? view(ref) : ref;
      });
      const View = () => <i>{String(read(useView()))}</i>;
      const { container } = render(<View />);
      const first = container.textContent;
      act(() => {
        store().value = to;
      });
      expect([first, container.textContent]).toEqual(shown);
    });
  });

  describe('a root that equals the counter', () => {
    afterEach(() => cleanup());

    // The counter is 1 once subscribed. A snapshot of 1 before that looked
    // unchanged to React, so the render that collects paths never came.
    for (const start of [0, 1, 2]) {
      it(`follows the first change of a store that starts at ${start}`, () => {
        const store = createStore(start);
        const wrapped: Watch<number> = ((renew, option) =>
          store(renew as never, option)) as Watch<number>;
        const draft = createDraft(createStore(start)());
        const useWrapped = connectReact(wrapped);
        const useDraft = connectReact(draft.watch);

        const View = () => <i>{`${useWrapped().value} ${useDraft().value}`}</i>;
        const { container } = render(<View />);
        expect(container.textContent).toBe(`${start} ${start}`);

        act(() => {
          store().value = 50;
        });
        expect(container.textContent).toBe(`50 ${start}`);
        act(() => {
          draft.ref.value = 60;
        });
        expect(container.textContent).toBe('50 60');
      });
    }
  });
}
