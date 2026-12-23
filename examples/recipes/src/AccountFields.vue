<script setup lang="ts">
import { ref } from 'vue';
import { connectVue } from '@stateref/connect-vue';
import type { AccountForm } from './account-form';
import DraftConflicts from './DraftConflicts.vue';
import { NOTICE, saveAccount } from './save-account';

// One form per component: the parent's :key mounts a new one for a new form.
const props = defineProps<{ form: AccountForm }>();
const { draft } = props.form;

const account = connectVue(draft.watch);
const name = account(a => a.name);
const city = account(a => a.address.city);
const edit = connectVue(draft.watchStatus)(s => s);

const saving = ref(false);
const notice = ref('');

function save() {
  saving.value = true;
  void saveAccount(props.form)
    .then(outcome => (notice.value = NOTICE[outcome]))
    .finally(() => (saving.value = false));
}

function cancel() {
  draft.reset();
  notice.value = '';
}
</script>

<template>
  <form @input="notice = ''" @submit.prevent="save">
    <fieldset :disabled="saving">
      <label>Name <input v-model="name.value" /></label>
      <label>City <input v-model="city.value" /></label>
      <button :disabled="!edit.value.dirty || edit.value.conflicts > 0">
        Save
      </button>
      <button type="button" @click="cancel">Cancel</button>
      <DraftConflicts :draft="draft" />
    </fieldset>
    <p role="status">
      {{ saving ? 'Saving...' : notice }}
    </p>
  </form>
</template>
