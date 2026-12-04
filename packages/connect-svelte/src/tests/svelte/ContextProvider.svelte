<script lang="ts">
  import type { SyncClient } from '@stateref/sync';
  import { setSyncClient } from '@/sync';

  export let client: SyncClient;
  setSyncClient(client);
</script>

<slot />
