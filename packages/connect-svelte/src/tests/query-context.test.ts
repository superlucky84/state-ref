import { afterEach, describe, expect, it } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/svelte';
import { writable } from 'svelte/store';
import { createSyncClient } from '@stateref/sync';
import type { ObserveOptions, SyncClient } from '@stateref/sync';
import ContextApp from '@/tests/svelte/ContextApp.svelte';
import ContextConsumer from '@/tests/svelte/ContextConsumer.svelte';

type Account = { name: string; age: number };
const makeOptions = (id: number): ObserveOptions<Account> => ({
  queryKey: ['account', id],
  queryFn: () => ({ name: `name-${id}`, age: id }),
  staleTime: Infinity,
  gcTime: Infinity,
});
const MISSING_MESSAGE =
  'No SyncClient found in Svelte context. Call setSyncClient(client) in a parent component or pass a client to createSyncQuery(client, options).';

afterEach(cleanup);

describe('Svelte SyncClient context (T-CC-14)', () => {
  it('resolves client from setSyncClient with both object and Readable store options', async () => {
    const client = createSyncClient();
    const storeOptions = writable(makeOptions(1));
    const seen: SyncClient[] = [];

    const screen = render(ContextApp, {
      outerClient: client,
      options: storeOptions,
      onOuterClient: (value: SyncClient) => {
        seen.push(value);
      },
    });

    expect(seen[0]?.observe).toBe(client.observe);
    await waitFor(() =>
      expect(screen.getByTestId('outer').textContent).toBe('name-1')
    );

    storeOptions.set(makeOptions(2));
    await waitFor(() =>
      expect(screen.getByTestId('outer').textContent).toBe('name-2')
    );
  });

  it('throws clear errors when setSyncClient was not called in an ancestor', () => {
    expect(() =>
      render(ContextConsumer, {
        options: makeOptions(1),
        readClientOnly: true,
      })
    ).toThrow(MISSING_MESSAGE);

    expect(() =>
      render(ContextConsumer, {
        options: makeOptions(1),
      })
    ).toThrow(MISSING_MESSAGE);
  });

  it('supports nested setSyncClient scopes and explicit client override', async () => {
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

    const seenInner: SyncClient[] = [];
    const screen = render(ContextApp, {
      outerClient: clientA,
      innerClient: clientB,
      overrideClient: clientC,
      options: {
        queryKey: ['account', 1],
        queryFn: () => ({ name: 'unused', age: 0 }),
        staleTime: Infinity,
        gcTime: Infinity,
      },
      onInnerClient: (value: SyncClient) => {
        seenInner.push(value);
      },
    });

    expect(seenInner[0]?.observe).toBe(clientB.observe);
    await waitFor(() => {
      expect(screen.getByTestId('outer').textContent).toBe('outer-A');
      expect(screen.getByTestId('inner').textContent).toBe('inner-B');
      expect(screen.getByTestId('override').textContent).toBe('override-C');
    });
  });

  it('rejects old/null clients, preserves invalid-options handling, and shares Svelte context across separate module copies (T-CC-18, T-CC-19)', async () => {
    const client = createSyncClient();
    const oldClient = {
      ...client,
      observe: undefined,
    } as unknown as SyncClient;

    expect(() =>
      render(ContextApp, {
        outerClient: oldClient,
        options: makeOptions(1),
      })
    ).toThrow('This sync client has no observe()');

    const defaultSync = await import('@/sync');
    expect(() =>
      defaultSync.createSyncQuery(null as unknown as SyncClient, makeOptions(1))
    ).toThrow(MISSING_MESSAGE);

    const invalidScreen = render(ContextConsumer, {
      explicitClient: client,
      options: {
        queryKey: ['account', undefined],
        queryFn: () => ({ name: 'x', age: 0 }),
      },
      testId: 'invalid',
      showStatus: true,
    });
    expect(invalidScreen.getByTestId('invalid').textContent).toBe(
      'error:source'
    );
    cleanup();

    const copyPath: string = '../sync?copy=2';
    const copy2 = (await import(
      /* @vite-ignore */ copyPath
    )) as typeof import('@/sync');
    expect(copy2.createSyncQuery).not.toBe(defaultSync.createSyncQuery);
    expect(copy2.getSyncClient).not.toBe(defaultSync.getSyncClient);

    await client.prefetch({
      queryKey: ['account', 99],
      queryFn: () => ({ name: 'svelte-shared', age: 99 }),
      staleTime: Infinity,
      gcTime: Infinity,
    });
    const seenFromCopy2: SyncClient[] = [];
    const sharedScreen = render(ContextApp, {
      outerClient: client,
      consumerSyncApi: copy2,
      options: {
        queryKey: ['account', 99],
        queryFn: () => ({ name: 'unused', age: 0 }),
        staleTime: Infinity,
        gcTime: Infinity,
      },
      onOuterClient: (value: SyncClient) => {
        seenFromCopy2.push(value);
      },
    });
    expect(seenFromCopy2[0]?.observe).toBe(client.observe);
    await waitFor(() =>
      expect(sharedScreen.getByTestId('outer').textContent).toBe(
        'svelte-shared'
      )
    );

    const svelteKey = Symbol.for('@stateref/connect-svelte/sync-client');
    expect(svelteKey).not.toBe(Symbol.for('@stateref/connect-vue/sync-client'));
    expect(svelteKey).not.toBe(
      Symbol.for('@stateref/connect-lithent/sync-client-provider')
    );
  });
});
