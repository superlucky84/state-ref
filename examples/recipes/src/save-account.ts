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
