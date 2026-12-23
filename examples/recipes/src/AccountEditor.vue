<script setup lang="ts">
import { onMounted, shallowRef, watchEffect } from 'vue';
import { openAccountForm } from './account-form';
import type { AccountFormState } from './account-form';
import AccountFields from './AccountFields.vue';

const props = defineProps<{ id: number }>();
const state = shallowRef<AccountFormState>({ status: 'loading' });

onMounted(() => {
  watchEffect(onCleanup => {
    onCleanup(openAccountForm(props.id, next => (state.value = next)));
  });
});
</script>

<template>
  <p v-if="state.status === 'loading'">Loading...</p>
  <p v-else-if="state.status === 'error'">
    Could not load this account.
    <button @click="state.retry()">Try again</button>
  </p>
  <AccountFields v-else :key="state.form.key" :form="state.form" />
</template>
