/** Preact SyncClientProvider, useSyncClient, 1-arg overload and multi-bundle sharing (T-CC-06, T-CC-07, T-CC-09). */
import { render, cleanup, act, waitFor } from '@testing-library/preact';
import { createContext, h } from 'preact';
import { createSyncClient } from '@stateref/sync';
import type { QueryObserverControls, SyncClient } from '@stateref/sync';
import { SyncClientProvider, useSyncClient, useSyncQuery } from '@/sync';

void h;
type Account = { name: string; age: number };
const sleep = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms));
const owners = (client: SyncClient, id = 1) =>
  client
    .inspectCache()
    .find(
      entry =>
        JSON.stringify(entry.queryKey) === JSON.stringify(['account', id])
    )?.owners;
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(accept => {
    resolve = accept;
  });
  return { promise, resolve };
}

const MISSING_MESSAGE =
  'No SyncClient found in context. Wrap your app in <SyncClientProvider client={client}> or pass a client to useSyncQuery(client, options).';

if (import.meta.vitest) {
  const { describe, it, expect, afterEach, vi } = import.meta.vitest;
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('preact SyncClient context (T-CC-06, T-CC-07, T-CC-09)', () => {
    it('loads, releases, supports nested/explicit override, and throws when provider is missing (T-CC-06)', async () => {
      const clientA = createSyncClient();
      const clientB = createSyncClient();
      const clientC = createSyncClient();

      function MissingClient() {
        useSyncClient();
        return null;
      }
      function MissingQuery() {
        useSyncQuery({
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'x', age: 1 }),
        });
        return null;
      }

      expect(() => render(<MissingClient />)).toThrow(MISSING_MESSAGE);
      expect(() => render(<MissingQuery />)).toThrow(MISSING_MESSAGE);

      await clientA.prefetch({
        queryKey: ['account', 1],
        queryFn: () => ({ name: 'outer-A', age: 1 }),
        staleTime: Infinity,
        gcTime: Infinity,
      });
      await clientB.prefetch({
        queryKey: ['account', 1],
        queryFn: () => ({ name: 'inner-B', age: 2 }),
        staleTime: Infinity,
        gcTime: Infinity,
      });
      await clientC.prefetch({
        queryKey: ['account', 1],
        queryFn: () => ({ name: 'override-C', age: 3 }),
        staleTime: Infinity,
        gcTime: Infinity,
      });

      let seenInner: SyncClient | null = null;
      function Reader({ id, capture }: { id: string; capture?: boolean }) {
        if (capture) seenInner = useSyncClient();
        const [display] = useSyncQuery({
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'unused', age: 0 }),
          staleTime: Infinity,
          gcTime: Infinity,
        });
        return <p data-testid={id}>{display.data.name.value ?? ''}</p>;
      }

      function ExplicitOverride() {
        const [display] = useSyncQuery(clientC, {
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'unused', age: 0 }),
          staleTime: Infinity,
          gcTime: Infinity,
        });
        return <p data-testid="override">{display.data.name.value ?? ''}</p>;
      }

      const screen = render(
        <SyncClientProvider client={clientA}>
          <Reader id="outer" />
          <ExplicitOverride />
          <SyncClientProvider client={clientB}>
            <Reader id="inner" capture />
          </SyncClientProvider>
        </SyncClientProvider>
      );

      expect(seenInner).toBe(clientB);
      await waitFor(() => {
        expect(screen.getByTestId('outer').textContent).toBe('outer-A');
        expect(screen.getByTestId('inner').textContent).toBe('inner-B');
        expect(screen.getByTestId('override').textContent).toBe('override-C');
      });

      screen.unmount();
      await sleep(250);
      expect(owners(clientA, 1)).toBe(0);
      expect(owners(clientB, 1)).toBe(0);
      expect(owners(clientC, 1)).toBe(0);
    });

    it('supports key switches, controls, and rejects changing provider client on a mounted component (T-CC-06, T-CC-07)', async () => {
      const clientA = createSyncClient();
      const clientB = createSyncClient();
      const read1 = deferred<Account>();
      const read2 = deferred<Account>();
      let calls = 0;
      const queryFn = vi.fn(() => {
        calls += 1;
        return calls === 1 ? read1.promise : read2.promise;
      });
      let controls!: QueryObserverControls<Account>;

      function Panel({ id }: { id: number }) {
        const [display, q] = useSyncQuery({
          queryKey: ['account', id],
          queryFn,
          gcTime: Infinity,
        });
        controls = q;
        return <p>{display.data.name.value ?? display.status.value}</p>;
      }

      const screen = render(
        <SyncClientProvider client={clientA}>
          <Panel id={1} />
        </SyncClientProvider>
      );

      await waitFor(() => expect(queryFn).toHaveBeenCalledTimes(1));
      await act(async () => {
        read1.resolve({ name: 'First', age: 1 });
        await read1.promise;
      });
      await waitFor(() => expect(screen.getByText('First')).toBeTruthy());

      screen.rerender(
        <SyncClientProvider client={clientA}>
          <Panel id={2} />
        </SyncClientProvider>
      );
      expect(screen.getByText('pending')).toBeTruthy();
      await waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));

      await act(async () => {
        read2.resolve({ name: 'Second', age: 2 });
        await read2.promise;
      });
      await waitFor(() => expect(screen.getByText('Second')).toBeTruthy());

      controls.invalidate();
      await waitFor(() => expect(queryFn).toHaveBeenCalledTimes(3));

      expect(() =>
        screen.rerender(
          <SyncClientProvider client={clientB}>
            <Panel id={2} />
          </SyncClientProvider>
        )
      ).toThrow('This query observer is bound to another client.');

      await clientA.prefetch({
        queryKey: ['toggle', 1],
        queryFn: () => ({ name: 'PreactToggle', age: 1 }),
        staleTime: Infinity,
        gcTime: Infinity,
      });
      function ToggleArgs({ explicit }: { explicit: boolean }) {
        const opts = {
          queryKey: ['toggle', 1] as const,
          queryFn: () => ({ name: 'unused', age: 0 }),
          staleTime: Infinity,
          gcTime: Infinity,
        };
        const [display] = explicit
          ? useSyncQuery(clientA, opts)
          : useSyncQuery(opts);
        return <p data-testid="toggle">{display.data.name.value ?? ''}</p>;
      }
      const toggleScreen = render(
        <SyncClientProvider client={clientA}>
          <ToggleArgs explicit={true} />
        </SyncClientProvider>
      );
      expect(toggleScreen.getByTestId('toggle').textContent).toBe(
        'PreactToggle'
      );
      toggleScreen.rerender(
        <SyncClientProvider client={clientA}>
          <ToggleArgs explicit={false} />
        </SyncClientProvider>
      );
      expect(toggleScreen.getByTestId('toggle').textContent).toBe(
        'PreactToggle'
      );
    });

    it('shares context across separate module copies on the same Preact runtime and isolates from React key (T-CC-09)', async () => {
      vi.resetModules();
      const copy2 = await import('@/sync');
      expect(copy2.SyncClientProvider).not.toBe(SyncClientProvider);
      expect(copy2.useSyncQuery).not.toBe(useSyncQuery);

      const client = createSyncClient();
      await client.prefetch({
        queryKey: ['account', 1],
        queryFn: () => ({ name: 'preact-shared', age: 20 }),
        staleTime: Infinity,
        gcTime: Infinity,
      });

      let seenFromCopy2: SyncClient | null = null;
      function WidgetFromCopy2() {
        seenFromCopy2 = copy2.useSyncClient();
        const [display] = copy2.useSyncQuery({
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'fallback', age: 20 }),
          staleTime: Infinity,
          gcTime: Infinity,
        });
        return <p>{display.data.name.value}</p>;
      }

      const screen = render(
        <SyncClientProvider client={client}>
          <WidgetFromCopy2 />
        </SyncClientProvider>
      );

      expect(seenFromCopy2).toBe(client);
      expect(screen.getByText('preact-shared')).toBeTruthy();

      const preactKey = Symbol.for(
        '@stateref/connect-preact/sync-client-context'
      );
      const reactKey = Symbol.for(
        '@stateref/connect-react/sync-client-context'
      );
      expect(preactKey).not.toBe(reactKey);
      const registry = (globalThis as Record<PropertyKey, unknown>)[
        preactKey
      ] as WeakMap<object, unknown>;
      expect(registry.get(createContext)).toBeDefined();
      expect(registry.get(() => null)).toBeUndefined();
    });

    it('enforces old-client, explicit-null, invalid-options, and mutation/invalidate via useSyncClient (T-CC-18)', async () => {
      const client = createSyncClient();
      const oldClient = {
        ...client,
        observe: undefined,
      } as unknown as SyncClient;

      function OldClientConsumer() {
        useSyncQuery({
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'x', age: 1 }),
        });
        return null;
      }
      expect(() =>
        render(
          <SyncClientProvider client={oldClient}>
            <OldClientConsumer />
          </SyncClientProvider>
        )
      ).toThrow('This sync client has no observe()');

      function ExplicitNullConsumer() {
        useSyncQuery(null as unknown as SyncClient, {
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'x', age: 1 }),
        });
        return null;
      }
      expect(() =>
        render(
          <SyncClientProvider client={client}>
            <ExplicitNullConsumer />
          </SyncClientProvider>
        )
      ).toThrow(MISSING_MESSAGE);

      function InvalidOptionsConsumer() {
        const [display] = useSyncQuery(client, {
          queryKey: ['account', undefined],
          queryFn: () => ({ name: 'x' }),
        });
        return (
          <p data-testid="invalid">
            {`${display.status.value}:${display.errorSource.value}`}
          </p>
        );
      }
      const invalidScreen = render(<InvalidOptionsConsumer />);
      expect(invalidScreen.getByTestId('invalid').textContent).toBe(
        'error:source'
      );
      invalidScreen.unmount();

      let runMutation!: () => Promise<void>;
      function MutationConsumer() {
        const ctxClient = useSyncClient();
        const [display] = useSyncQuery({
          queryKey: ['account', 9],
          queryFn: () => ({ name: 'loaded', age: 1 }),
          staleTime: Infinity,
          gcTime: Infinity,
        });
        runMutation = async () => {
          const m = ctxClient.mutation({
            mutationFn: async (next: string) => next,
          });
          await m.run('ok');
          ctxClient.invalidate(['account', 9]);
        };
        return <p data-testid="mut">{display.data.name.value ?? 'pending'}</p>;
      }
      const screen = render(
        <SyncClientProvider client={client}>
          <MutationConsumer />
        </SyncClientProvider>
      );
      await waitFor(() =>
        expect(screen.getByTestId('mut').textContent).toBe('loaded')
      );
      await act(async () => {
        await runMutation();
      });
      expect(client.inspectCache()[0].status.invalidated).toBe(true);
    });
  });
}
