<script lang="ts">
  import { openAccountForm } from './account-form';
  import type { AccountFormState } from './account-form';
  import AccountFields from './AccountFields.svelte';

  let { id }: { id: number } = $props();
  let view = $state.raw<AccountFormState>({ status: 'loading' });

  $effect(() => openAccountForm(id, next => (view = next)));
</script>

{#if view.status === 'loading'}
  <p>Loading...</p>
{:else if view.status === 'error'}
  <p>
    Could not load this account.
    <button onclick={view.retry}>Try again</button>
  </p>
{:else}
  {#key view.form.key}
    <AccountFields form={view.form} />
  {/key}
{/if}
