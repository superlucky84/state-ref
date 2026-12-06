// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createSSRApp, defineComponent, h, onServerPrefetch } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { createSyncClient } from '@stateref/sync';
import { SyncClientPlugin, useSyncClient, useSyncQuery } from '@/sync';

describe('Vue SyncClientPlugin SSR isolation (T-CC-11)', () => {
  it('isolates two SSR apps using SyncClientPlugin and supports onServerPrefetch', async () => {
    const clientA = createSyncClient({ ssr: true });
    const clientB = createSyncClient({ ssr: true });
    const queryA = vi.fn(async () => ({ name: 'Alice' }));
    const queryB = vi.fn(async () => ({ name: 'Bob' }));

    const makePanel = (queryFn: () => Promise<{ name: string }>) =>
      defineComponent({
        setup() {
          const client = useSyncClient();
          const opts = {
            queryKey: ['account', 1],
            queryFn,
            staleTime: Infinity,
            gcTime: Infinity,
          };
          const [account, q] = useSyncQuery(opts);
          const name = account(display => display.data.name.value);
          onServerPrefetch(() => client.prefetch(opts));
          expect(q.handle()).toBeNull();
          return () => h('p', name.value);
        },
      });

    const appA = createSSRApp(makePanel(queryA)).use(SyncClientPlugin, {
      client: clientA,
    });
    const appB = createSSRApp(makePanel(queryB)).use(SyncClientPlugin, {
      client: clientB,
    });

    const [htmlA, htmlB] = await Promise.all([
      renderToString(appA),
      renderToString(appB),
    ]);

    expect(htmlA).toBe('<p>Alice</p>');
    expect(htmlB).toBe('<p>Bob</p>');
    expect(queryA).toHaveBeenCalledTimes(1);
    expect(queryB).toHaveBeenCalledTimes(1);
    expect(clientA.inspectCache()[0].owners).toBe(0);
    expect(clientB.inspectCache()[0].owners).toBe(0);
  });
});
