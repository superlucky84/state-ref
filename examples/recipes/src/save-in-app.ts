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
