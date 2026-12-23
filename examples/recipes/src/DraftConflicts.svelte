<script lang="ts">
  import { connectSvelteRunes } from '@stateref/connect-svelte/runes';
  import { keepMine, shown } from './conflicts';
  import type { AnyDraft } from './conflicts';

  /** The fields that both sides changed. Works with the draft of any form. */
  let { draft }: { draft: AnyDraft } = $props();
  // svelte-ignore state_referenced_locally
  const status = connectSvelteRunes(draft.watchStatus)(s => s);
  const conflicts = $derived(
    // Reading the status computes this again whenever the draft changes.
    status.value.conflicts > 0
      ? draft.changes().filter(change => change.conflict)
      : []
  );
</script>

{#if conflicts.length > 0}
  <ul>
    {#each conflicts as change (change.id)}
      <li>
        {change.path.join('.')} is now {shown(change.source)}. You entered
        {shown(change.after)}.
        <button type="button" onclick={() => draft.resolve(change, 'source')}>
          Use theirs
        </button>
        <button type="button" onclick={() => keepMine(draft, change)}>
          Keep mine
        </button>
      </li>
    {/each}
  </ul>
{/if}
