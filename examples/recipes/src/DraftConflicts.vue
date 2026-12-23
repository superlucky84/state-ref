<script setup lang="ts">
import { computed } from 'vue';
import { connectVue } from '@stateref/connect-vue';
import { keepMine, shown } from './conflicts';
import type { AnyDraft } from './conflicts';

/** The fields that both sides changed. Works with the draft of any form. */
const props = defineProps<{ draft: AnyDraft }>();
const { draft } = props;
const status = connectVue(draft.watchStatus)(s => s);
const conflicts = computed(() =>
  // Reading the status computes this again whenever the draft changes.
  status.value.conflicts > 0
    ? draft.changes().filter(change => change.conflict)
    : []
);
</script>

<template>
  <ul v-if="conflicts.length > 0">
    <li v-for="change in conflicts" :key="change.id">
      {{ change.path.join('.') }} is now {{ shown(change.source) }}. You entered
      {{ shown(change.after) }}.
      <button type="button" @click="draft.resolve(change, 'source')">
        Use theirs
      </button>
      <button type="button" @click="keepMine(draft, change)">Keep mine</button>
    </li>
  </ul>
</template>
