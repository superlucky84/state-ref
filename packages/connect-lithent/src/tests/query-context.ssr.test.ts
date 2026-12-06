import { describe, expect, it, vi } from 'vitest';
import { h, mount } from 'lithent';
import { renderToString } from 'lithent/ssr';
import { createSyncClient } from '@stateref/sync';
import { createSyncQuery, useSyncClient, withSyncClient } from '@/sync';

const MISSING_MESSAGE =
  'No SyncClient found in Lithent context. Wrap your tree in <SyncClientProvider client={client}> (or use withSyncClient(client, () => ...) for SSR), or pass a client to createSyncQuery(client, options).';

describe('Lithent withSyncClient SSR isolation (T-CC-17)', () => {
  it('isolates two SSR clients with withSyncClient and performs zero READs', async () => {
    const clientA = createSyncClient({ ssr: true });
    const clientB = createSyncClient({ ssr: true });
    await clientA.prefetch({
      queryKey: ['account', 1],
      queryFn: () => ({ name: 'Alice' }),
      staleTime: Infinity,
      gcTime: Infinity,
    });
    await clientB.prefetch({
      queryKey: ['account', 1],
      queryFn: () => ({ name: 'Bob' }),
      staleTime: Infinity,
      gcTime: Infinity,
    });

    const queryFn = vi.fn(() => ({ name: 'should-not-run' }));
    const Panel = mount(() => {
      const getClient = useSyncClient();
      expect(getClient().size()).toBe(1);
      const [account, q] = createSyncQuery({
        queryKey: ['account', 1],
        queryFn,
        staleTime: Infinity,
        gcTime: Infinity,
      });
      expect(q.handle()).toBeNull();
      return () => h('p', {}, account.data.name.value ?? '');
    });

    const htmlA = renderToString(withSyncClient(clientA, () => h(Panel, {})));
    const htmlB = renderToString(withSyncClient(clientB, () => h(Panel, {})));

    expect(htmlA).toBe('<p>Alice</p>');
    expect(htmlB).toBe('<p>Bob</p>');
    expect(queryFn).not.toHaveBeenCalled();
    expect(clientA.inspectCache()[0].owners).toBe(0);
    expect(clientB.inspectCache()[0].owners).toBe(0);
  });

  it('throws immediately on the server when withSyncClient is missing', () => {
    const MissingQuery = mount(() => {
      const [account] = createSyncQuery({
        queryKey: ['account', 1],
        queryFn: () => ({ name: 'x' }),
      });
      return () => h('p', {}, account.data.name.value ?? '');
    });
    const MissingClient = mount(() => {
      useSyncClient();
      return () => h('p', {}, 'x');
    });

    expect(() => renderToString(h(MissingQuery, {}))).toThrow(MISSING_MESSAGE);
    expect(() => renderToString(h(MissingClient, {}))).toThrow(MISSING_MESSAGE);
    expect(() =>
      withSyncClient(
        null as unknown as ReturnType<typeof createSyncClient>,
        () => h(MissingQuery, {})
      )
    ).toThrow(MISSING_MESSAGE);
  });

  it('clears the withSyncClient stack when rendering throws so subsequent SSR requests do not leak', () => {
    const clientA = createSyncClient({ ssr: true });
    const MissingQuery = mount(() => {
      const [account] = createSyncQuery({
        queryKey: ['account', 1],
        queryFn: () => ({ name: 'x' }),
      });
      return () => h('p', {}, account.data.name.value ?? '');
    });

    expect(() =>
      withSyncClient(clientA, () => {
        throw new Error('ssr render boom');
      })
    ).toThrow('ssr render boom');

    expect(() => renderToString(h(MissingQuery, {}))).toThrow(MISSING_MESSAGE);
  });
});
