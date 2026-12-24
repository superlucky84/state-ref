/**
 * A component that reads an unsubscribed ref, such as `watch().name.value`
 * (issue #32).
 *
 * It draws the first value and never follows. The development build of
 * `state-ref` reports it once the value has changed and the component was not
 * drawn again. These run against the real React because the report depends on
 * who called the reader - and most of them are about correct code, which reads
 * the same way and must stay silent. The stacks of other React versions and
 * browsers are in core's `stale-read-warning.ts`.
 */
import {
  memo,
  StrictMode,
  Suspense,
  use,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import {
  combineWatch,
  createComputed,
  createStore,
  createStoreManualSync,
} from 'state-ref';
import { createDraft } from 'state-ref/draft';
import { createSyncClient } from '@stateref/sync';
import { connectReact, connectReactView } from '@/index';
import { useSyncQuery } from '@/sync';

if (import.meta.vitest) {
  const { describe, it, expect, beforeEach, afterEach, vi } = import.meta
    .vitest;

  const user = () => ({ user: { name: 'Lee', age: 38, tags: ['a', 'b'] } });

  let warn: ReturnType<typeof vi.spyOn>;
  /** `[path, component]` of every report. */
  const reports = () =>
    warn.mock.calls.map((call: unknown[]) => {
      const match = String(call[0]).match(
        /^"(.+)" changed, but the component that read it was not drawn again:\n\s*at (\S+)/
      );
      return match ? match.slice(1) : call[0];
    });
  /** The reports alone: `combineWatch` in a connector prints one of its own. */
  const stale = () =>
    warn.mock.calls
      .map((call: unknown[]) => String(call[0]))
      .filter(text => text.includes('was not drawn again'));
  /** Longer than a component gets to be drawn. */
  const wait = () =>
    act(() => new Promise(resolve => setTimeout(resolve, 130)));

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    warn.mockRestore();
  });

  describe('a component that shows an old value is reported', () => {
    it('names the path and the component, and tells what to do', async () => {
      const watch = createStore(user());
      const Name = () => <p>{watch().user.name.value}</p>;
      const { container } = render(<Name />);
      await wait();
      expect(warn).not.toHaveBeenCalled();

      watch().user.name.value = 'Kim';
      await wait();
      expect(container.innerHTML).toBe('<p>Lee</p>');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatch(
        /^"user\.name" changed, but the component that read it was not drawn again:\n\s+at Name \(.*stale-read\.tsx:\d+:\d+\)\nIt read a ref that is not subscribed, such as the one "watch\(\)" returns\. Read it through a connector, for example "connectReact\(watch\)"\. If the first value is enough, read it in "useState\(\(\) => \.\.\.\)"\.$/
      );
    });

    it.each<[string, (watch: ReturnType<typeof make>) => () => ReactNode]>([
      [
        'a ref made outside',
        watch => {
          const ref = watch();
          return function Reads() {
            return <p>{ref.user.name.value}</p>;
          };
        },
      ],
      [
        'a custom hook',
        watch => {
          const useName = () => watch().user.name.value;
          return function Reads() {
            return <p>{useName()}</p>;
          };
        },
      ],
      [
        'a helper inside a loop',
        watch => {
          const read = () => watch().user.name.value;
          return function Reads() {
            return <p>{[1, 2].map(() => read())}</p>;
          };
        },
      ],
      [
        'memo',
        watch =>
          memo(function Reads() {
            return <p>{watch().user.name.value}</p>;
          }) as unknown as () => ReactNode,
      ],
      [
        'a connector used for another path',
        watch => {
          const useStore = connectReact(watch);
          return function Reads() {
            return (
              <p>
                {useStore().user.age.value}
                {watch().user.name.value}
              </p>
            );
          };
        },
      ],
    ])('through %s', async (_, component) => {
      const watch = make();
      const Reads = component(watch);
      render(<Reads />);
      watch().user.name.value = 'Kim';
      await wait();

      expect(reports()).toEqual([['user.name', 'Reads']]);
    });

    it('through the ref of a draft, its status and a query', async () => {
      const draft = createDraft(make()().user);
      const client = createSyncClient();
      let city = 'Seoul';
      const query = client.query({
        queryKey: ['place'],
        queryFn: () => ({ city }),
      });
      await query.load();
      const Draft = () => <p>{draft.ref.name.value}</p>;
      const Status = () => <p>{String(draft.status.dirty.value)}</p>;
      const Query = () => <p>{query.ref.city.value}</p>;
      render(
        <>
          <Draft />
          <Status />
          <Query />
        </>
      );
      draft.ref.name.value = 'Kim';
      city = 'Busan';
      await query.refetch();
      await wait();

      expect(reports().sort()).toEqual([
        ['city', 'Query'],
        ['dirty', 'Status'],
        ['name', 'Draft'],
      ]);
    });

    it('in StrictMode, and through a manual store', async () => {
      const store = createStoreManualSync(user());
      const Name = () => <p>{store.watch().user.name.value}</p>;
      render(<Name />, { wrapper: StrictMode });
      store.updateRef.user.name.value = 'Kim';
      await wait();
      expect(reports()).toEqual([]);

      store.sync();
      await wait();
      expect(reports()).toEqual([['user.name', 'Name']]);
    });

    it('once per path, and the rows of a list as one path', async () => {
      const watch = createStore({ rows: [{ n: 1 }, { n: 2 }, { n: 3 }] });
      const Row = ({ at }: { at: number }) => <i>{watch().rows[at].n.value}</i>;
      render(
        <>
          {[0, 1, 2].map(at => (
            <Row key={at} at={at} />
          ))}
        </>
      );
      for (const n of [10, 20]) {
        for (const at of [0, 1, 2]) watch().rows[at].n.value = n + at;
        await wait();
      }

      expect(reports()).toEqual([['rows.0.n', 'Row']]);
    });
  });

  /** `DC-DT-14` accepts these: a stack cannot tell them from a frozen screen. */
  describe('a first value read in the body is reported too', () => {
    it.each<[string, (watch: ReturnType<typeof make>) => () => ReactNode]>([
      [
        'useState(value)',
        watch =>
          function Reads() {
            const [name] = useState(watch().user.name.value);
            return <p>{name}</p>;
          },
      ],
      [
        'defaultValue',
        watch =>
          function Reads() {
            return <input defaultValue={watch().user.name.value} />;
          },
      ],
    ])('%s', async (_, component) => {
      const watch = make();
      const Reads = component(watch);
      render(<Reads />);
      watch().user.name.value = 'Kim';
      await wait();

      expect(reports()).toEqual([['user.name', 'Reads']]);
    });
  });

  describe('correct code stays silent', () => {
    /** Draws `element`, runs `change` twice, and expects no report. */
    const silent = async (element: ReactNode, change: (n: number) => void) => {
      for (const wrapper of [undefined, StrictMode]) {
        const { unmount } = render(element, { wrapper });
        for (const n of [1, 2]) {
          act(() => change(n));
          await wait();
        }
        unmount();
        change(3);
        await wait();
      }
      expect(stale()).toEqual([]);
    };

    it('a connected store, passed down to other components', async () => {
      const watch = make();
      const useStore = connectReact(watch);
      const Leaf = memo(({ name }: { name: { value: string } }) => (
        <b>{name.value}</b>
      ));
      const App = () => <Leaf name={useStore().user.name} />;
      await silent(<App />, n => {
        watch().user.name.value = `Kim ${n}`;
      });
    });

    it('a draft, a computed value and a combined watch', async () => {
      const watch = make();
      const draft = createDraft(watch().user);
      const useDraft = connectReact(draft.watch);
      const useStatus = connectReactView(draft.watchStatus);
      const useUpper = connectReactView(
        createComputed([watch], ([ref]) => ref.user.name.value.toUpperCase())
      );
      const useBoth = connectReactView(combineWatch([watch, draft.watch]));
      const App = () => {
        const [a, b] = useBoth();
        return (
          <p>
            {useDraft().name.value}
            {String(useStatus().value.dirty)}
            {useUpper().value}
            {a.user.name.value}
            {b.name.value}
          </p>
        );
      };
      await silent(<App />, n => {
        draft.watch().name.value = `Kim ${n}`;
        watch().user.age.value += 1;
        if (n === 2) draft.apply();
      });
    });

    it('reads outside of drawing: events, effects and callbacks', async () => {
      const watch = make();
      const App = () => {
        useEffect(() => {
          void watch().user.name.value;
        });
        return <button onClick={() => void watch().user.name.value} />;
      };
      await silent(<App />, n => {
        const button = document.querySelector('button');
        if (button) fireEvent.click(button);
        watch().user.name.value = `Kim ${n}`;
      });
    });

    it('the first value, kept on purpose', async () => {
      const watch = make();
      const App = () => {
        const [name] = useState(() => watch().user.name.value);
        const [age] = useReducer(
          (n: number) => n,
          0,
          () => watch().user.age.value
        );
        const tag = useMemo(() => watch().user.tags[0].value, []);
        const draft = useRef<{ watch: () => unknown } | null>(null);
        draft.current ??= createDraft(watch().user);
        return <p>{[name, age, tag]}</p>;
      };
      await silent(<App />, n => {
        watch().user.value = { name: `Kim ${n}`, age: n, tags: [`${n}`] };
      });
    });

    it('a hook that subscribes by itself', async () => {
      const watch = make();
      const useExternal = () =>
        useSyncExternalStore(
          onChange => {
            const controller = new AbortController();
            watch((ref, first) => {
              void ref.user.name.value;
              if (!first) onChange();
              return controller.signal;
            });
            return () => controller.abort();
          },
          () => watch().user.name.value
        );
      const useForced = () => {
        const [, force] = useReducer((n: number) => n + 1, 0);
        useEffect(() => {
          const controller = new AbortController();
          watch((ref, first) => {
            void ref.user.age.value;
            if (!first) force();
            return controller.signal;
          });
          return () => controller.abort();
        }, []);
        return watch().user.age.value;
      };
      const App = () => (
        <p>
          {useExternal()}
          {useForced()}
        </p>
      );
      await silent(<App />, n => {
        watch().user.value = { ...user().user, name: `Kim ${n}`, age: n };
      });
    });

    it('a hook whose callback has no parameters, also once it left', async () => {
      const watch = make();
      const useOwn = () => {
        const [, force] = useReducer((n: number) => n + 1, 0);
        const [own] = useState(() => {
          const controller = new AbortController();
          const draw = () => {
            queueMicrotask(force);
            return controller.signal;
          };
          return { ref: watch(draw), controller };
        });
        useEffect(() => () => own.controller.abort(), [own]);
        return own.ref;
      };
      const Follows = () => <p>{useOwn().user.name.value}</p>;
      const Leaves = () => <p>{useOwn().user.age.value}</p>;
      const { container, rerender } = render(
        <>
          <Follows />
          <Leaves />
        </>
      );
      await wait();
      rerender(<Follows />);
      // Async, so that the redraw is not held back until `wait` is over.
      await act(async () => {
        watch().user.value = { ...user().user, name: 'Kim', age: 1 };
      });
      await wait();

      expect(container.innerHTML).toBe('<p>Kim</p>');
      expect(warn).not.toHaveBeenCalled();
    });

    it('a component its parent draws again', async () => {
      const watch = make();
      const useStore = connectReact(watch);
      const Child = () => <b>{watch().user.name.value}</b>;
      const App = () => {
        void useStore().user.name.value;
        return <Child />;
      };
      await silent(<App />, n => {
        watch().user.name.value = `Kim ${n}`;
      });
    });

    it.each([
      ['alone', 0],
      ['beside other components of the draft', 20],
    ])('a draft read before the component suspends, %s', async (_, others) => {
      const draft = createDraft(make()().user);
      const useDraft = connectReact(draft.watch);
      const Other = () => <i>{useDraft().age.value}</i>;
      let finish!: () => void;
      const later = new Promise<void>(resolve => (finish = resolve));
      const App = () => {
        const name = useDraft().name.value;
        use(later);
        return <p>{name}</p>;
      };
      const { container } = await act(async () =>
        render(
          <>
            {Array.from({ length: others }, (__, i) => (
              <Other key={i} />
            ))}
            <Suspense fallback="...">
              <App />
            </Suspense>
          </>
        )
      );
      draft.watch().name.value = 'Kim';
      await wait();
      await act(async () => finish());

      expect(container.innerHTML).toContain('<p>Kim</p>');
      expect(stale()).toEqual([]);
    });

    it('a query, also when its data is replaced', async () => {
      const client = createSyncClient();
      let n = 0;
      let refetch!: () => Promise<unknown>;
      const App = () => {
        const [account, query] = useSyncQuery(client, {
          queryKey: ['user'],
          queryFn: () => ({ name: `Lee ${(n += 1)}` }),
        });
        refetch = () => query.refetch();
        return account.status.value === 'success' ? (
          <p>{account.data.name.value}</p>
        ) : null;
      };
      const { container } = await act(async () => render(<App />));
      await act(async () => void (await refetch()));
      await wait();

      expect(container.innerHTML).toBe('<p>Lee 2</p>');
      expect(stale()).toEqual([]);
    });

    it('a render on the server', async () => {
      const watch = make();
      const App = () => <p>{watch().user.name.value}</p>;
      vi.stubGlobal('window', undefined);
      expect(renderToString(<App />)).toBe('<p>Lee</p>');
      vi.unstubAllGlobals();
      watch().user.name.value = 'Kim';
      await wait();

      expect(stale()).toEqual([]);
    });
  });

  function make() {
    return createStore(user());
  }
}
