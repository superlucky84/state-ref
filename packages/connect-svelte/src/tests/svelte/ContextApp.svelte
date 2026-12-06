<script lang="ts">
  import type { Readable } from 'svelte/store';
  import type { ObserveOptions, SyncClient } from '@stateref/sync';
  import * as defaultSync from '@/sync';
  import ContextProvider from './ContextProvider.svelte';
  import ContextConsumer from './ContextConsumer.svelte';

  type Account = { name: string; age: number };
  type SyncApi = Pick<typeof defaultSync, 'createSyncQuery' | 'getSyncClient'>;

  export let outerClient: SyncClient;
  export let innerClient: SyncClient | undefined = undefined;
  export let overrideClient: SyncClient | undefined = undefined;
  export let options: ObserveOptions<Account> | Readable<ObserveOptions<Account>>;
  export let onOuterClient: ((client: SyncClient) => void) | undefined = undefined;
  export let onInnerClient: ((client: SyncClient) => void) | undefined = undefined;
  export let consumerSyncApi: SyncApi = defaultSync;
</script>

<ContextProvider client={outerClient}>
  <ContextConsumer
    testId="outer"
    {options}
    onClient={onOuterClient}
    syncApi={consumerSyncApi}
  />
  {#if overrideClient}
    <ContextConsumer testId="override" explicitClient={overrideClient} {options} />
  {/if}
  {#if innerClient}
    <ContextProvider client={innerClient}>
      <ContextConsumer testId="inner" {options} onClient={onInnerClient} />
    </ContextProvider>
  {/if}
</ContextProvider>
