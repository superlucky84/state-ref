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
