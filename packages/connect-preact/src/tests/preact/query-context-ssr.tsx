// @vitest-environment node
/** Preact SSR isolation with SyncClientProvider and 1-arg useSyncQuery (T-CC-08). */
import renderToString from 'preact-render-to-string';
import { h } from 'preact';
import { createSyncClient } from '@stateref/sync';
import { SyncClientProvider, useSyncClient, useSyncQuery } from '@/sync';

void h;

if (import.meta.vitest) {
  const { describe, it, expect, vi } = import.meta.vitest;

  describe('preact SyncClientProvider SSR (T-CC-08)', () => {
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
        const [display, q] = useSyncQuery({
          queryKey: ['account', 1],
          queryFn,
          staleTime: Infinity,
          gcTime: Infinity,
        });
        expect(q.handle()).toBeNull();
        expect(currentClient.size()).toBe(1);
        return (
          <p>{`${display.fetchStatus.value}:${display.data.name.value}`}</p>
        );
      }

      const htmlA = renderToString(
        <SyncClientProvider client={clientA}>
          <Panel />
        </SyncClientProvider>
      );
      const htmlB = renderToString(
        <SyncClientProvider client={clientB}>
          <Panel />
        </SyncClientProvider>
      );

      expect(htmlA).toBe('<p>idle:Alice</p>');
      expect(htmlB).toBe('<p>idle:Bob</p>');
      expect(queryFn).not.toHaveBeenCalled();
      expect(clientA.inspectCache()[0].owners).toBe(0);
      expect(clientB.inspectCache()[0].owners).toBe(0);
    });
  });
}
