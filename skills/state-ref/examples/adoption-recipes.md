# Adoption Recipes: One Form on `@stateref/sync` + `createDraft`

Five recipes that move **one** form or editor view of an existing React, Vue or
Svelte app onto an editable server resource with a local draft. The rest of the
app stays as it is: no provider, no store, no change to its other queries.

**Use them when** state-ref is installed or the user asks to adopt it, and the
view shows one of these:

- An effect copies fetched data into form state, and a refetch overwrites what
  the user typed.
- The form tracks its changed fields by hand to build a `PATCH`.
- Two people, or two tabs, edit the same record.

A form that is filled in once and never read again needs none of this.

## Order of work

```bash
npm install state-ref @stateref/sync @stateref/connect-react
# or @stateref/connect-vue, or @stateref/connect-svelte
```

| Recipe | Files | Needed |
|---|---|---|
| 1. Open the form | `account-form.ts` | always |
| 2. Save only what changed | `save-account.ts` | always |
| 3. Settle conflicts | `conflicts.ts`, `DraftConflicts` (React also `use-watch.ts`) | always |
| 4. Bind the view | `AccountEditor` (Vue, Svelte also `AccountFields`) | always |
| 5. Keep the app's query library in step | `save-in-app.ts` | if other views read the same record |

Copy the files next to the view, then change four things: the `Account` type,
what `readAccount` fills in, the two URLs and the inputs. Put
`<AccountEditor id={...} />` where the old form was, and delete the old form's
effect and its copied state.

Three rules keep the result correct:

1. **Inputs write to the draft only**, never to `query.ref`.
2. **Do not call `draft.apply()` here.** It moves the edits into the query and
   leaves the draft clean, so after a refused save `draft.changes()` is empty
   and the retry sends an empty patch.
3. **Lock the inputs while `saveAccount` runs.** It ends with `draft.reset()`,
   which would drop anything typed in the meantime.

## Recipe 1: Open the form

One module, no framework code. `query` holds the account as the server has it,
`draft` holds what the user types. Background reads merge by themselves: fields
the user has not touched follow the server, edited fields stay.

```ts
// account-form.ts
import { createBrowserSyncEnvironment, createSyncClient } from '@stateref/sync';
import type { QueryHandle } from '@stateref/sync';
import { createDraft } from 'state-ref/draft';
import type { Draft } from 'state-ref/draft';

export type Account = {
  name: string;
  email: string;
  address: { city: string; zip: string };
};

export type AccountForm = {
  key: number;
  id: number;
  /** The account as the server has it. */
  query: QueryHandle<Account>;
  /** What the user is typing. Inputs write here and nowhere else. */
  draft: Draft<Account>;
};

export type AccountFormState =
  | { status: 'loading' }
  | { status: 'error'; error: unknown; retry: () => void }
  | { status: 'ready'; form: AccountForm };

/** One per app. The environment reads again on focus and on reconnect. */
export const client = createSyncClient(
  typeof window === 'undefined'
    ? {}
    : { environment: createBrowserSyncEnvironment() }
);

// Use the app's own fetcher here if it already has one.
async function readAccount(id: number, signal: AbortSignal): Promise<Account> {
  const response = await fetch(`/api/accounts/${id}`, { signal });
  if (!response.ok) throw new Error(`Read failed (${response.status})`);
  const account = await response.json();
  // An input cannot write below a missing object, so fill the ones the API may
  // leave out or answer as null.
  return { ...account, address: { city: '', zip: '', ...account.address } };
}

/** Reads the account, after a save of it that is still running. */
async function load(query: QueryHandle<Account>): Promise<void> {
  // The form may have been closed and opened again during a save. The client
  // refuses to read until that save has ended.
  while (query.status.pending.value > 0)
    await new Promise<void>(done => {
      query.watchStatus(({ pending }) => {
        if (pending.value === 0) done();
        return pending.value > 0; // false ends the subscription
      });
    });
  await query.load();
}

let opened = 0;

/**
 * Loads the account and opens an edit session on it. Call it in the browser
 * only (an effect), and call the returned function to close the session.
 */
export function openAccountForm(
  id: number,
  show: (state: AccountFormState) => void
): () => void {
  let closed = false;
  let draft: Draft<Account> | undefined;
  const query = client.query<Account>({
    queryKey: ['account', id],
    queryFn: ({ signal }) => readAccount(id, signal),
  });
  const open = () =>
    load(query).then(
      () => {
        if (closed) return;
        draft = createDraft(query.ref);
        show({ status: 'ready', form: { key: ++opened, id, query, draft } });
      },
      error => {
        if (!closed) show({ status: 'error', error, retry });
      }
    );
  const retry = () => {
    show({ status: 'loading' });
    void open();
  };
  void open();
  return () => {
    closed = true;
    show({ status: 'loading' });
    draft?.discard();
    query.dispose();
  };
}
```

- Data must be plain JSON-like objects and arrays: keep dates as strings.
- For a list of tags or rows, an array is one field: the last writer's whole
  array wins, or it conflicts as a whole.
- To poll as well, add `refetchInterval: 30_000` to the query options.
- If the app already has a sync client, import that one instead of making
  another, and check that it was created with
  `environment: createBrowserSyncEnvironment()`. Without it nothing reads again
  on focus or reconnect, and the form learns of other people's edits only after
  its own save.
- Do not call `query.load()` yourself: `load` above also waits for a save that is
  still running, which a form that is closed and opened again quickly runs into.

## Recipe 2: Save only what changed

`draft.changes()` is the list of edited fields, so the request carries nothing
else. The write is linked to the query: no automatic read runs during it, a read
that started earlier cannot bring the old values back, and the account is read
again afterwards.

```ts
// save-account.ts
import { MutationRejectedError } from '@stateref/sync';
import type { DraftChange } from 'state-ref/draft';
import { client } from './account-form';
import type { AccountForm } from './account-form';

export type SaveOutcome =
  | 'saved'
  | 'conflict'
  | 'rejected'
  | 'unknown'
  | 'busy';

/** What to tell the user, until they edit again. */
export const NOTICE: Record<SaveOutcome, string> = {
  saved: 'Saved.',
  conflict: 'Someone else changed a field you edited.',
  rejected: 'The server refused these changes.',
  unknown: 'Could not confirm the save. Check your connection and try again.',
  busy: 'Another form is saving this account. Try again in a moment.',
};

/** Only the changed fields, as a JSON Merge Patch: nested, null = removed. */
function toPatch(changes: readonly DraftChange[]): unknown {
  return changes.reduce<unknown>(
    (patch, { path, after }) =>
      put(patch, path.map(String), after.value ?? null),
    {}
  );
}

function put(target: unknown, path: string[], value: unknown): unknown {
  const [key, ...rest] = path;
  if (key === undefined) return value;
  const fields = target as Record<string, unknown> | undefined;
  return { ...fields, [key]: put(fields?.[key], rest, value) };
}

const patchAccount = client.mutation({
  mutationFn: async (input: { id: number; patch: unknown }, { signal }) => {
    const response = await fetch(`/api/accounts/${input.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/merge-patch+json' },
      body: JSON.stringify(input.patch),
      signal,
    });
    // 4xx: refused, nothing changed. Any other failure may have been applied.
    if (response.status >= 400 && response.status < 500)
      throw new MutationRejectedError(`Refused (${response.status})`);
    if (!response.ok) throw new Error(`Save failed (${response.status})`);
  },
});

export async function saveAccount(form: AccountForm): Promise<SaveOutcome> {
  const { id, query, draft } = form;
  if (draft.status.conflicts.value > 0) return 'conflict';
  // One save of an account at a time. The other form's values arrive here when
  // its save ends.
  if (query.status.pending.value > 0) return 'busy';
  const { kind } = await patchAccount.run(
    { id, patch: toPatch(draft.changes()) },
    { links: [{ query, accept: { kind: 'refetch' } }] }
  );
  const written = kind === 'success' || kind === 'sync-error';
  try {
    // 'success' has read the account again. After anything else, read it now:
    // edits the server turns out to have stop being changes, and someone
    // else's edit shows up as a conflict.
    if (kind !== 'success') await query.refetch();
    if (written) draft.reset(); // show what the server kept
    if (!draft.isDirty()) return 'saved';
  } catch {
    // Still offline, or the form was closed. The edits stay in the draft.
  }
  return written ? 'saved' : kind;
}
```

- `rejected` keeps the edits, so the user can correct them and save again.
- `unknown` means no answer arrived. The code reads first: if the write did
  land, the edits are no longer changes and the result is `saved`.
- `busy` means a second form of the same account is still saving. Nothing was
  sent and the edits stay.
- Throw `MutationRejectedError` only when the server refused the write. Any
  other error counts as `unknown`.
- To remove a key, set it to `undefined` or `null`. Writing the object around it
  without that key removes nothing: a merge patch leaves out what it keeps.
- If the API takes a full `PUT`, send `draft.ref.value` instead of the patch.

## Recipe 3: Settle conflicts

A field becomes a conflict when the user edited it and a read brings a different
value for the same field. The user's text stays in the input until they choose.

```ts
// conflicts.ts
import type { Draft, DraftChange, DraftValue } from 'state-ref/draft';

/** What the conflict list needs of a draft, whatever the draft holds. */
export type AnyDraft = Pick<
  Draft<unknown>,
  'changes' | 'resolve' | 'watchStatus'
> & { readonly ref: unknown };

type Node = { [key: PropertyKey]: Node };

/** A value as the list shows it. */
export function shown({ value }: DraftValue): string {
  if (value === undefined || value === null || value === '') return '(empty)';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/**
 * Keeps the user's value. When the server has removed the object around the
 * field, the field has no place there any more: then that object is kept too.
 */
export function keepMine(draft: AnyDraft, change: DraftChange): void {
  let result = draft.resolve(change, 'draft');
  for (
    let depth = change.path.length - 1;
    !result.ok && result.reason === 'boundary' && depth >= 0;
    depth--
  ) {
    const around = change.path.slice(0, depth);
    const node = around.reduce((at, key) => at[key]!, draft.ref as Node);
    const object = node as unknown as { value: object };
    object.value = { ...object.value };
    const kept = draft
      .changes()
      .find(({ path }) => path.every((key, i) => key === around[i]))!;
    result = draft.resolve(kept, 'draft');
  }
}
```

React, with a hook the view in recipe 4 uses too:

```ts
// use-watch.ts
import { useState } from 'react';
import { connectReact } from '@stateref/connect-react';
import type { StateRefStore, Watch } from 'state-ref';

/** Reads a watch that exists only at run time. It keeps the first one. */
export function useWatch<T>(watch: Watch<T>) {
  const [useBound] = useState(() => connectReact(watch));
  return useBound();
}

/**
 * `ref.value = value`, outside the component: the React hooks lint rules
 * report an assignment inside one as a mutation.
 */
export function write<T>(ref: StateRefStore<T>, value: T) {
  ref.value = value;
}
```

```tsx
// DraftConflicts.tsx
import { keepMine, shown } from './conflicts';
import type { AnyDraft } from './conflicts';
import { useWatch } from './use-watch';

/** The fields that both sides changed. Works with the draft of any form. */
export function DraftConflicts({ draft }: { draft: AnyDraft }) {
  // Reading the whole status renders again whenever the draft changes. React
  // Compiler cannot see that `draft.changes()` depends on it.
  'use no memo';
  const { conflicts } = useWatch(draft.watchStatus).value;
  if (conflicts === 0) return null;

  return (
    <ul>
      {draft
        .changes()
        .filter(change => change.conflict)
        .map(change => (
          <li key={change.id}>
            {change.path.join('.')} is now {shown(change.source)}. You entered{' '}
            {shown(change.after)}.
            <button
              type="button"
              onClick={() => draft.resolve(change, 'source')}
            >
              Use theirs
            </button>
            <button type="button" onClick={() => keepMine(draft, change)}>
              Keep mine
            </button>
          </li>
        ))}
    </ul>
  );
}
```

Vue:

```vue
<!-- DraftConflicts.vue -->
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
```

Svelte 5:

```svelte
<!-- DraftConflicts.svelte -->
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
```

- Read `draft.changes()` again after every choice; an old change is refused as
  stale.
- Use `keepMine` rather than `draft.resolve(change, 'draft')`. The latter is
  refused with `reason: 'boundary'` when the server has removed the object around
  the field, and the button would do nothing.
- Only a read reveals a conflict, so a save sent before the next read overwrites
  the other person's value. If the API has a version field, send it with the
  patch (`query.ref.version.value`, the version last read) and answer 409 or
  412 when it is old. Recipe 2 then reads again and the conflict appears here.

## Recipe 4: Bind the view

The outer component opens and closes the session, the inner one binds it.

React 18 and 19:

```tsx
// AccountEditor.tsx
import { useEffect, useState } from 'react';
import { openAccountForm } from './account-form';
import type { AccountForm, AccountFormState } from './account-form';
import { DraftConflicts } from './DraftConflicts';
import { NOTICE, saveAccount } from './save-account';
import { useWatch, write } from './use-watch';

export function AccountEditor({ id }: { id: number }) {
  const [state, setState] = useState<AccountFormState>({ status: 'loading' });
  useEffect(() => openAccountForm(id, setState), [id]);

  if (state.status === 'loading') return <p>Loading...</p>;
  if (state.status === 'error')
    return (
      <p>
        Could not load this account.{' '}
        <button onClick={state.retry}>Try again</button>
      </p>
    );
  return <AccountFields key={state.form.key} form={state.form} />;
}

function AccountFields({ form }: { form: AccountForm }) {
  const { draft } = form;
  const account = useWatch(draft.watch);
  const edit = useWatch(draft.watchStatus).value;
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  function save() {
    setSaving(true);
    void saveAccount(form)
      .then(outcome => setNotice(NOTICE[outcome]))
      .finally(() => setSaving(false));
  }

  function cancel() {
    draft.reset();
    setNotice('');
  }

  return (
    <form
      onChange={() => setNotice('')}
      onSubmit={event => {
        event.preventDefault();
        save();
      }}
    >
      <fieldset disabled={saving}>
        <label>
          Name
          <input
            value={account.name.value}
            onChange={event => write(account.name, event.target.value)}
          />
        </label>
        <label>
          City
          <input
            value={account.address.city.value}
            onChange={event => write(account.address.city, event.target.value)}
          />
        </label>
        <button disabled={!edit.dirty || edit.conflicts > 0}>Save</button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <DraftConflicts draft={draft} />
      </fieldset>
      <p role="status">{saving ? 'Saving...' : notice}</p>
    </form>
  );
}
```

Vue 3:

```vue
<!-- AccountEditor.vue -->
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
```

```vue
<!-- AccountFields.vue -->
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
```

Svelte 5:

```svelte
<!-- AccountEditor.svelte -->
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
```

```svelte
<!-- AccountFields.svelte -->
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
```

- Keep the `key`: a hook or a selection stays with the draft it was made for.
- Keep `openAccountForm` in the effect (`onMounted`, `$effect`). On a server it
  would open a query that nobody closes.
- In the Next.js App Router, start `AccountEditor.tsx` with `'use client'`.
- An input for a nested field is one more selection: `account.address.zip` in
  React, `account(a => a.address.zip)` in Vue and Svelte.
- Svelte 4 has no runes. Write the three components with `connectSvelte` from
  `@stateref/connect-svelte`: the same selections are stores there (`$city`,
  `bind:value={$city}`, `$edit.dirty`), and `conflicts` is a `$:` statement that
  reads `$status.conflicts`. Open the form with
  `onMount(() => openAccountForm(id, next => (view = next)))`, and put
  `<AccountEditor>` in `{#key id}` so that another id mounts a new one. The `.ts`
  files stay the same.
- A new record has nothing to load or to conflict with. Keep the app's own
  create form for it.

## Recipe 5: Keep the app's query library in step

The form has its own client, so other views do not see its save until their
library reads again. Tell that library after every save. With TanStack Query:

```ts
// save-in-app.ts
import type { AccountForm } from './account-form';
import { queryClient } from './query-client'; // the client the app already has
import { saveAccount } from './save-account';

/** Use this instead of `saveAccount` while other views read with `useQuery`. */
export async function saveAccountInApp(form: AccountForm) {
  const outcome = await saveAccount(form);
  // After every outcome: a save that could not be confirmed may be on the server.
  void queryClient.invalidateQueries({ queryKey: ['account', form.id] });
  return outcome;
}
```

- With another library, use its own call: `mutate(key)` in SWR, a tag
  invalidation in RTK Query.
- The other direction: when code elsewhere writes the same record while the form
  is open, call `form.query.refetch()`. Without it the form catches up at the
  next focus or reconnect.
- Do not move the other views only because this one moved. They can stay on
  their library for good.

## Check the result

1. Type in a field, change **another** field on the server, switch to another
   tab and back: the other field updates and the typed text stays.
2. Save: the request body contains the edited field only.
3. Type in a field, change the **same** field on the server, switch tabs: the
   conflict appears and Save stays disabled until it is settled.
4. Make the API answer 422: the text stays, and saving again sends the same
   patch.
