<script lang="ts">
  import { connectSvelteRunes } from '@stateref/connect-svelte/runes';
  import type { AccountForm } from './account-form';
  import DraftConflicts from './DraftConflicts.svelte';
  import { NOTICE, saveAccount } from './save-account';

  // One form per component: the parent's {#key} mounts a new one for a new form.
  let { form }: { form: AccountForm } = $props();
  // svelte-ignore state_referenced_locally
  const { draft } = form;

  const account = connectSvelteRunes(draft.watch);
  const name = account(a => a.name);
  const city = account(a => a.address.city);
  const edit = connectSvelteRunes(draft.watchStatus)(s => s);

  let saving = $state(false);
  let notice = $state('');

  function save(event: SubmitEvent) {
    event.preventDefault();
    saving = true;
    void saveAccount(form)
      .then(outcome => (notice = NOTICE[outcome]))
      .finally(() => (saving = false));
  }

  function cancel() {
    draft.reset();
    notice = '';
  }
</script>

<form oninput={() => (notice = '')} onsubmit={save}>
  <fieldset disabled={saving}>
    <label>Name <input bind:value={name.value} /></label>
    <label>City <input bind:value={city.value} /></label>
    <button disabled={!edit.value.dirty || edit.value.conflicts > 0}>
      Save
    </button>
    <button type="button" onclick={cancel}>Cancel</button>
    <DraftConflicts {draft} />
  </fieldset>
  <p role="status">{saving ? 'Saving...' : notice}</p>
</form>
