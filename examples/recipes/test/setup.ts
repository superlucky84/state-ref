import { vi } from 'vitest';
import type { SyncClientOptions } from '@stateref/sync';
import { queryDefaults } from './query-defaults';

// The real client; a test may add query options through `queryDefaults`.
vi.mock('@stateref/sync', async importOriginal => {
  const sync = await importOriginal<typeof import('@stateref/sync')>();
  return {
    ...sync,
    createSyncClient(options?: SyncClientOptions) {
      const client = sync.createSyncClient(options);
      const query = (own: any) => client.query({ ...own, ...queryDefaults });
      return { ...client, query };
    },
  };
});
