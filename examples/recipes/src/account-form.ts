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
