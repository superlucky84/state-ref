import { createSyncClient } from '@stateref/sync';
import { createStore } from 'state-ref';
import { createDraft } from 'state-ref/draft';

export type Account = { name: string; phone: string; city: string };
export type Field = keyof Account;

export const FIELDS: readonly Field[] = ['name', 'phone', 'city'];
const FIRST: Account = { name: 'Lee', phone: '010-1111', city: 'Seoul' };

/** An account on a server, with an answer that takes a moment. */
function createServer() {
  const watch = createStore({ account: FIRST, request: '' });
  const ref = watch();
  const answer = () => new Promise<void>(done => setTimeout(done, 250));
  return {
    watch,
    ref,
    read: async (): Promise<Account> => {
      await answer();
      return { ...ref.account.value };
    },
    write: async (method: 'PUT' | 'PATCH', fields: Partial<Account>) => {
      ref.request.value = `${method} /account\n${JSON.stringify(
        fields,
        null,
        2
      )}`;
      await answer();
      ref.account.value = { ...ref.account.value, ...fields };
    },
  };
}

/**
 * The steps of `useQuery`, `useState` and
 * `useEffect(() => setForm(data), [data])`, without React.
 */
export function openBefore() {
  const server = createServer();
  const watch = createStore({ form: FIRST, lost: [] as Field[] });
  const { form, lost } = watch();
  let data = FIRST;

  const refetch = async () => {
    const next = await server.read();
    // The query keeps its object when nothing changed: no effect runs.
    if (FIELDS.every(field => next[field] === data[field])) return;
    const typed = form.value;
    lost.value = FIELDS.filter(
      field =>
        lost.value.includes(field) ||
        (typed[field] !== data[field] && typed[field] !== next[field])
    );
    data = next;
    form.value = data;
  };

  return {
    server,
    watch,
    refetch,
    type: (field: Field, text: string) => {
      form[field].value = text;
      lost.value = lost.value.filter(name => name !== field);
    },
    save: async () => {
      await server.write('PUT', form.value);
      await refetch();
    },
    close: () => {},
  };
}

/** `@stateref/sync` and `createDraft`, as an app uses them. */
export function openAfter() {
  const server = createServer();
  const client = createSyncClient();
  const query = client.query<Account>({
    queryKey: ['account'],
    queryFn: server.read,
    initialData: FIRST,
  });
  const draft = createDraft(query.ref);
  const patch = client.mutation({
    mutationFn: (fields: Partial<Account>) => server.write('PATCH', fields),
  });
  let open = true;

  return {
    server,
    draft,
    refetch: () => query.refetch(),
    type: (field: Field, text: string) => {
      draft.ref[field].value = text;
    },
    save: async () => {
      if (draft.status.conflicts.value > 0 || !draft.isDirty()) return;
      const changed = draft
        .changes()
        .map(({ path, after }) => [path[0], after.value]);
      const { kind } = await patch.run(Object.fromEntries(changed), {
        links: [{ query, accept: { kind: 'refetch' } }],
      });
      // The page may be gone by now, and the draft with it.
      if (open && kind === 'success') draft.reset();
    },
    close: () => {
      open = false;
      draft.discard();
      query.dispose();
    },
  };
}
