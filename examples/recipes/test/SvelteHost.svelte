<script lang="ts">
  import AccountEditor from '../src/AccountEditor.svelte';

  let { first }: { first: number } = $props();
  // svelte-ignore state_referenced_locally
  let id = $state(first);
  export const setId = (next: number) => (id = next);
</script>

<AccountEditor {id} />
