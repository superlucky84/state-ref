<script lang="ts">
  import type { Readable } from 'svelte/store';
  import type { ObserveOptions, SyncClient } from '@stateref/sync';
  import * as defaultSync from '@/sync';

  type Account = { name: string; age: number };
  type SyncApi = Pick<typeof defaultSync, 'createSyncQuery' | 'getSyncClient'>;

  export let options: ObserveOptions<Account> | Readable<ObserveOptions<Account>>;
  export let explicitClient: SyncClient | undefined = undefined;
  export let testId = 'name';
  export let onClient: ((client: SyncClient) => void) | undefined = undefined;
  export let readClientOnly = false;
  export let showStatus = false;
  export let syncApi: SyncApi = defaultSync;

  const clientFromContext =
    !explicitClient && (readClientOnly || onClient)
      ? syncApi.getSyncClient()
      : undefined;
  if (clientFromContext && onClient) onClient(clientFromContext);

  const [account] = readClientOnly
    ? [null]
    : explicitClient
      ? syncApi.createSyncQuery(explicitClient, options)
      : syncApi.createSyncQuery(options);

  const label = account
    ? account(display =>
        showStatus
          ? `${display.status.value}:${display.errorSource.value}`
          : (display.data.name.value ?? 'waiting')
      )
    : null;
</script>

{#if label}
  <p data-testid={testId}>{$label}</p>
{/if}
