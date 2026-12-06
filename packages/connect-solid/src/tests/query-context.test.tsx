import { createRoot, createSignal } from 'solid-js';
import { render, cleanup, waitFor } from '@solidjs/testing-library';
import { createSyncClient } from '@stateref/sync';
import type { ObserveOptions, SyncClient } from '@stateref/sync';
import { SyncClientProvider, createSyncQuery, useSyncClient } from '@/sync';

type Account = { name: string; age: number };
const options = (id: number): ObserveOptions<Account> => ({
  queryKey: ['account', id],
  queryFn: () => ({ name: `name-${id}`, age: id }),
  staleTime: Infinity,
  gcTime: Infinity,
});
const MISSING_MESSAGE =
  'No SyncClient found in context. Wrap your app in <SyncClientProvider client={client}> or pass a client to createSyncQuery(client, options).';

if (import.meta.vitest) {
  const { describe, it, expect, afterEach } = import.meta.vitest;
  afterEach(cleanup);

  describe('Solid SyncClient context (T-CC-12)', () => {
    it('provides client through SyncClientProvider with accessor options and useSyncClient', async () => {
      const client = createSyncClient();
      const [id, setId] = createSignal(1);
      let seenClient: SyncClient | null = null;

      function Panel() {
        seenClient = useSyncClient();
        const [account] = createSyncQuery(() => options(id()));
        const name = account(display => display.data.name.value ?? 'waiting');
        return <p data-testid="name">{name()}</p>;
      }

      const screen = render(() => (
        <SyncClientProvider client={client}>
          <Panel />
        </SyncClientProvider>
      ));

      expect(seenClient).toBe(client);
      await waitFor(() =>
        expect(screen.getByTestId('name').textContent).toBe('name-1')
      );

      setId(2);
      await waitFor(() =>
        expect(screen.getByTestId('name').textContent).toBe('name-2')
      );
    });

    it('throws clear errors when SyncClientProvider is missing', () => {
      function MissingClient() {
        useSyncClient();
        return <p />;
      }
      function MissingQuery() {
        createSyncQuery(options(1));
        return <p />;
      }

      expect(() => render(() => <MissingClient />)).toThrow(MISSING_MESSAGE);
      expect(() => render(() => <MissingQuery />)).toThrow(MISSING_MESSAGE);
    });

    it('supports nested providers, explicit override, and standalone createRoot with explicit client', async () => {
      const clientA = createSyncClient();
      const clientB = createSyncClient();
      const clientC = createSyncClient();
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

      function Reader(props: { testId: string }) {
        const [account] = createSyncQuery({
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'unused', age: 0 }),
          staleTime: Infinity,
          gcTime: Infinity,
        });
        const name = account(display => display.data.name.value ?? '');
        return <p data-testid={props.testId}>{name()}</p>;
      }

      function ExplicitOverride() {
        const [account] = createSyncQuery(clientC, {
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'unused', age: 0 }),
          staleTime: Infinity,
          gcTime: Infinity,
        });
        const name = account(display => display.data.name.value ?? '');
        return <p data-testid="override">{name()}</p>;
      }

      const screen = render(() => (
        <SyncClientProvider client={clientA}>
          <Reader testId="outer" />
          <ExplicitOverride />
          <SyncClientProvider client={clientB}>
            <Reader testId="inner" />
          </SyncClientProvider>
        </SyncClientProvider>
      ));

      await waitFor(() => {
        expect(screen.getByTestId('outer').textContent).toBe('outer-A');
        expect(screen.getByTestId('inner').textContent).toBe('inner-B');
        expect(screen.getByTestId('override').textContent).toBe('override-C');
      });

      let dispose!: () => void;
      const standalone = createSyncClient();
      let nameAccessor!: () => string | undefined;
      createRoot(stop => {
        dispose = stop;
        const [account] = createSyncQuery(standalone, options(5));
        nameAccessor = account(display => display.data.name.value);
      });
      await waitFor(() => expect(nameAccessor()).toBe('name-5'));
      dispose();
    });

    it('rejects old/null clients and preserves invalid-options handling (T-CC-18)', () => {
      const client = createSyncClient();
      const oldClient = {
        ...client,
        observe: undefined,
      } as unknown as SyncClient;

      function OldConsumer() {
        createSyncQuery(options(1));
        return <p />;
      }
      expect(() =>
        render(() => (
          <SyncClientProvider client={oldClient}>
            <OldConsumer />
          </SyncClientProvider>
        ))
      ).toThrow('This sync client has no observe()');

      function ExplicitNull() {
        createSyncQuery(null as unknown as SyncClient, options(1));
        return <p />;
      }
      expect(() =>
        render(() => (
          <SyncClientProvider client={client}>
            <ExplicitNull />
          </SyncClientProvider>
        ))
      ).toThrow(MISSING_MESSAGE);

      function InvalidOpts() {
        const [account] = createSyncQuery(client, {
          queryKey: ['account', undefined],
          queryFn: () => ({ name: 'x' }),
        });
        const label = account(
          display => `${display.status.value}:${display.errorSource.value}`
        );
        return <p data-testid="invalid">{label()}</p>;
      }
      const screen = render(() => <InvalidOpts />);
      expect(screen.getByTestId('invalid').textContent).toBe('error:source');
    });

    it('shares Solid context across separate module copies without colliding with React/Preact keys (T-CC-19)', async () => {
      const copyPath: string = '../sync?copy=2';
      const copy2 = (await import(
        /* @vite-ignore */ copyPath
      )) as typeof import('@/sync');
      expect(copy2.SyncClientProvider).not.toBe(SyncClientProvider);
      expect(copy2.createSyncQuery).not.toBe(createSyncQuery);

      const client = createSyncClient();
      await client.prefetch({
        queryKey: ['account', 1],
        queryFn: () => ({ name: 'solid-shared', age: 1 }),
        staleTime: Infinity,
        gcTime: Infinity,
      });

      let seen: SyncClient | null = null;
      function Consumer() {
        seen = copy2.useSyncClient();
        const [account] = copy2.createSyncQuery({
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'unused', age: 0 }),
          staleTime: Infinity,
          gcTime: Infinity,
        });
        const name = account(display => display.data.name.value ?? '');
        return <p data-testid="shared">{name()}</p>;
      }

      const screen = render(() => (
        <SyncClientProvider client={client}>
          <Consumer />
        </SyncClientProvider>
      ));
      expect(seen).toBe(client);
      expect(screen.getByTestId('shared').textContent).toBe('solid-shared');

      const solidKey = Symbol.for(
        '@stateref/connect-solid/sync-client-context'
      );
      expect(solidKey).not.toBe(
        Symbol.for('@stateref/connect-react/sync-client-context')
      );
      expect(solidKey).not.toBe(
        Symbol.for('@stateref/connect-preact/sync-client-context')
      );
    });
  });
}
