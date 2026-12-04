/** SyncClientProvider, useSyncClient, 1-arg overload and multi-bundle sharing (T-CC-01~03, T-CC-05). */
import { render, cleanup, act, waitFor } from '@testing-library/react';
import { StrictMode, createContext } from 'react';
import { createSyncClient } from '@stateref/sync';
import type { QueryObserverControls, SyncClient } from '@stateref/sync';
import { SyncClientProvider, useSyncClient, useSyncQuery } from '@/sync';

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

  describe('react SyncClient context (T-CC-01~03, T-CC-05)', () => {
    it('loads and releases with 1-arg useSyncQuery and exposes the same client via useSyncClient (T-CC-01)', async () => {
      const client = createSyncClient();
      const read = deferred<Account>();
      const queryFn = vi.fn(() => read.promise);
      let seenClient: SyncClient | null = null;
      let controls!: QueryObserverControls<Account>;

      function Panel() {
        seenClient = useSyncClient();
        const [display, q] = useSyncQuery({
          queryKey: ['account', 1],
          queryFn,
          gcTime: Infinity,
        });
        controls = q;
        return <p>{display.data.name.value ?? display.status.value}</p>;
      }

      const screen = render(
        <SyncClientProvider client={client}>
          <Panel />
        </SyncClientProvider>
      );

      expect(seenClient).toBe(client);
      expect(screen.getByText('pending')).toBeTruthy();
      await waitFor(() => expect(queryFn).toHaveBeenCalledTimes(1));
      expect(owners(client, 1)).toBe(1);

      await act(async () => {
        read.resolve({ name: 'Ada', age: 36 });
        await read.promise;
      });
      await waitFor(() => expect(screen.getByText('Ada')).toBeTruthy());
      expect(controls.handle()).not.toBeNull();

      screen.unmount();
      await sleep(20);
      expect(owners(client, 1)).toBe(0);
    });

    it('throws clear errors when SyncClientProvider is missing (T-CC-01)', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      function MissingClientHook() {
        useSyncClient();
        return null;
      }
      function MissingQueryHook() {
        useSyncQuery({
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'x', age: 1 }),
        });
        return null;
      }

      expect(() => render(<MissingClientHook />)).toThrow(MISSING_MESSAGE);
      expect(() => render(<MissingQueryHook />)).toThrow(MISSING_MESSAGE);
      errorSpy.mockRestore();
    });

    it('lets explicit client work without provider, override provider, and supports nested providers (T-CC-02)', async () => {
      const clientA = createSyncClient();
      const clientB = createSyncClient();
      const clientC = createSyncClient();

      function ExplicitOnly() {
        const [display] = useSyncQuery(clientA, {
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'explicit-only', age: 1 }),
          gcTime: Infinity,
        });
        return (
          <p data-testid="explicit-only">{display.data.name.value ?? ''}</p>
        );
      }

      const noProvider = render(<ExplicitOnly />);
      await waitFor(() =>
        expect(noProvider.getByTestId('explicit-only').textContent).toBe(
          'explicit-only'
        )
      );
      noProvider.unmount();

      function Reader({ id }: { id: string }) {
        const [display] = useSyncQuery({
          queryKey: ['account', 2],
          queryFn: () => ({ name: `from-${id}`, age: 2 }),
          gcTime: Infinity,
        });
        return <p data-testid={id}>{display.data.name.value ?? ''}</p>;
      }

      function ExplicitOverride() {
        const [display] = useSyncQuery(clientC, {
          queryKey: ['account', 2],
          queryFn: () => ({ name: 'from-override', age: 3 }),
          gcTime: Infinity,
        });
        return <p data-testid="override">{display.data.name.value ?? ''}</p>;
      }

      await clientA.prefetch({
        queryKey: ['account', 2],
        queryFn: () => ({ name: 'outer-A', age: 1 }),
        staleTime: Infinity,
        gcTime: Infinity,
      });
      await clientB.prefetch({
        queryKey: ['account', 2],
        queryFn: () => ({ name: 'inner-B', age: 2 }),
        staleTime: Infinity,
        gcTime: Infinity,
      });
      await clientC.prefetch({
        queryKey: ['account', 2],
        queryFn: () => ({ name: 'override-C', age: 3 }),
        staleTime: Infinity,
        gcTime: Infinity,
      });

      const screen = render(
        <SyncClientProvider client={clientA}>
          <Reader id="outer" />
          <ExplicitOverride />
          <SyncClientProvider client={clientB}>
            <Reader id="inner" />
          </SyncClientProvider>
        </SyncClientProvider>
      );

      await waitFor(() => {
        expect(screen.getByTestId('outer').textContent).toBe('outer-A');
        expect(screen.getByTestId('inner').textContent).toBe('inner-B');
        expect(screen.getByTestId('override').textContent).toBe('override-C');
      });
    });

    it('preserves StrictMode dedup, key switches, controls, and rejects switching provider client on a mounted observer (T-CC-03)', async () => {
      const clientA = createSyncClient();
      const clientB = createSyncClient();
      const signals: AbortSignal[] = [];
      const read1 = deferred<Account>();
      const read2 = deferred<Account>();
      const queryFn = vi.fn(({ signal }: { signal: AbortSignal }) => {
        signals.push(signal);
        return signals.length === 1 ? read1.promise : read2.promise;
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

      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const screen = render(
        <StrictMode>
          <SyncClientProvider client={clientA}>
            <Panel id={1} />
          </SyncClientProvider>
        </StrictMode>
      );

      await waitFor(() => expect(queryFn).toHaveBeenCalledTimes(1));
      expect(signals[0].aborted).toBe(false);

      await act(async () => {
        read1.resolve({ name: 'One', age: 1 });
        await read1.promise;
      });
      await waitFor(() => expect(screen.getByText('One')).toBeTruthy());

      screen.rerender(
        <StrictMode>
          <SyncClientProvider client={clientA}>
            <Panel id={2} />
          </SyncClientProvider>
        </StrictMode>
      );
      expect(screen.getByText('pending')).toBeTruthy();
      await waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));

      await act(async () => {
        read2.resolve({ name: 'Two', age: 2 });
        await read2.promise;
      });
      await waitFor(() => expect(screen.getByText('Two')).toBeTruthy());

      controls.invalidate();
      await waitFor(() => expect(queryFn).toHaveBeenCalledTimes(3));
      expect(errorSpy).not.toHaveBeenCalled();

      expect(() =>
        screen.rerender(
          <StrictMode>
            <SyncClientProvider client={clientB}>
              <Panel id={2} />
            </SyncClientProvider>
          </StrictMode>
        )
      ).toThrow('This query observer is bound to another client.');
      errorSpy.mockRestore();

      const hooksWarnSpy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      await clientA.prefetch({
        queryKey: ['toggle', 1],
        queryFn: () => ({ name: 'ToggleSameClient', age: 1 }),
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
        <StrictMode>
          <SyncClientProvider client={clientA}>
            <ToggleArgs explicit={true} />
          </SyncClientProvider>
        </StrictMode>
      );
      expect(toggleScreen.getByTestId('toggle').textContent).toBe(
        'ToggleSameClient'
      );
      toggleScreen.rerender(
        <StrictMode>
          <SyncClientProvider client={clientA}>
            <ToggleArgs explicit={false} />
          </SyncClientProvider>
        </StrictMode>
      );
      expect(toggleScreen.getByTestId('toggle').textContent).toBe(
        'ToggleSameClient'
      );
      expect(hooksWarnSpy).not.toHaveBeenCalled();
      hooksWarnSpy.mockRestore();
    });

    it('shares context across separate module copies on the same React runtime without colliding across createContext instances (T-CC-05)', async () => {
      vi.resetModules();
      const copy2 = await import('@/sync');
      expect(copy2.SyncClientProvider).not.toBe(SyncClientProvider);
      expect(copy2.useSyncQuery).not.toBe(useSyncQuery);

      const client = createSyncClient();
      await client.prefetch({
        queryKey: ['account', 1],
        queryFn: () => ({ name: 'shared-bundle', age: 10 }),
        staleTime: Infinity,
        gcTime: Infinity,
      });

      let seenFromCopy2: SyncClient | null = null;
      function WidgetFromCopy2() {
        seenFromCopy2 = copy2.useSyncClient();
        const [display] = copy2.useSyncQuery({
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'fallback', age: 10 }),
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
      expect(screen.getByText('shared-bundle')).toBeTruthy();

      const registry = (globalThis as Record<PropertyKey, unknown>)[
        Symbol.for('@stateref/connect-react/sync-client-context')
      ] as WeakMap<object, unknown>;
      expect(registry).toBeInstanceOf(WeakMap);
      expect(registry.get(createContext)).toBeDefined();
      expect(registry.get(() => null)).toBeUndefined();
    });

    it('enforces old-client, explicit-null, invalid-options, and mutation/invalidate via useSyncClient (T-CC-18)', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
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
      errorSpy.mockRestore();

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

      let reads = 0;
      let runMutation!: () => Promise<void>;
      function MutationConsumer() {
        const ctxClient = useSyncClient();
        const [display] = useSyncQuery({
          queryKey: ['account', 9],
          queryFn: () => ({ name: `v${++reads}`, age: 1 }),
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
        expect(screen.getByTestId('mut').textContent).toBe('v1')
      );
      await act(async () => {
        await runMutation();
      });
      expect(client.inspectCache()[0].status.invalidated).toBe(true);
    });
  });
}
