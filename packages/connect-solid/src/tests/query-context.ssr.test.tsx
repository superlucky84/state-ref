import { describe, expect, it, vi } from 'vitest';
import { renderToString } from 'solid-js/web';
import { createSyncClient } from '@stateref/sync';
import { SyncClientProvider, createSyncQuery, useSyncClient } from '@/sync';

describe('Solid SyncClientProvider SSR isolation (T-CC-13)', () => {
  it('isolates two SSR clients rendered through SyncClientProvider with zero READs', async () => {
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
    function Panel() {
      const currentClient = useSyncClient();
      const [account, q] = createSyncQuery({
        queryKey: ['account', 1],
        queryFn,
        staleTime: Infinity,
        gcTime: Infinity,
      });
      expect(q.handle()).toBeNull();
      expect(currentClient.size()).toBe(1);
      const name = account(display => display.data.name.value);
      return <p>{name()}</p>;
    }

    const htmlA = renderToString(() => (
      <SyncClientProvider client={clientA}>
        <Panel />
      </SyncClientProvider>
    ));
    const htmlB = renderToString(() => (
      <SyncClientProvider client={clientB}>
        <Panel />
      </SyncClientProvider>
    ));

    expect(htmlA).toContain('>Alice<');
    expect(htmlB).toContain('>Bob<');
    expect(queryFn).not.toHaveBeenCalled();
    expect(clientA.inspectCache()[0].owners).toBe(0);
    expect(clientB.inspectCache()[0].owners).toBe(0);
  });
});
