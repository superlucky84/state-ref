import { mount } from 'lithent';
import { CodeBlock } from '@/components/CodeBlock';
import { SafeFormDemo } from '@/components/SafeFormDemo';

export const SafeForms = mount(() => {
  return () => (
    <div>
      <h1>Forms That Survive a Refetch</h1>

      <p>
        A form edits data that lives on a server, and that data keeps changing:
        the app reads it again when the window gets focus, and other people save
        too. If the form copies the data into its own state, one of the two gets
        lost. StateRef keeps the edits in a <strong>draft</strong> next to the
        server&apos;s value and merges them field by field.
      </p>

      <h2>Try It</h2>

      <p>
        Both forms get the same events. Press the buttons in order, or type in
        the fields yourself.
      </p>

      <SafeFormDemo lang="en" />

      <ul>
        <li>
          <strong>A change to another field</strong> arrives in the draft, and
          what you typed stays.
        </li>
        <li>
          <strong>A change to the field you edited</strong> is a conflict. The
          draft keeps both values until you pick one.
        </li>
        <li>
          <strong>Saving</strong> sends the fields you changed, so it cannot put
          back an old value of a field you never touched. The form is locked
          until the save ends.
        </li>
      </ul>

      <p>
        The right side runs <code>@stateref/sync</code> and{' '}
        <code>state-ref/draft</code> on this page. The left side runs the steps
        of the first code block below without React, and both have a made-up
        server.
      </p>

      <h2>The Code</h2>

      <h3>Before</h3>

      <CodeBlock
        language="tsx"
        code={`function AccountForm() {
  const { data } = useQuery({ queryKey: ['account'], queryFn: readAccount });
  const [form, setForm] = useState(data);

  // Every new answer replaces the whole form, also what the user just typed.
  useEffect(() => setForm(data), [data]);

  if (!form) return null; // still loading

  // The form does not know what changed, so it sends everything.
  const save = () => putAccount(form);
  // ...inputs that call setForm
}`}
      />

      <p>
        A common first fix is to skip the reset once the user has typed. The
        input survives, but the form then shows and saves old values of every
        other field, and nobody learns about a conflict. Doing it right takes
        the value the edit started from, the server&apos;s current value and the
        edit, for each field. That is what a draft holds.
      </p>

      <h3>After</h3>

      <CodeBlock
        language="tsx"
        code={`const client = createSyncClient();
const account = client.query({ queryKey: ['account'], queryFn: readAccount });
await account.load();

// The edits live here, next to the server's value.
const draft = createDraft(account.ref);
const useDraft = connectReact(draft.watch);
const useStatus = connectReact(account.watchStatus);

const patchAccount = client.mutation({
  mutationFn: (fields: Partial<Account>) => sendPatch(fields),
});

async function save() {
  // One save at a time, and a conflict is for the user to settle first.
  if (account.status.pending.value > 0 || draft.status.conflicts.value > 0) {
    return;
  }
  // changes() has the edited fields and nothing else.
  const fields = Object.fromEntries(
    draft.changes().map(({ path, after }) => [path[0], after.value])
  );
  const result = await patchAccount.run(fields, {
    links: [{ query: account, accept: { kind: 'refetch' } }],
  });
  if (result.kind === 'success') draft.reset(); // show what the server kept
}

function AccountForm() {
  const { name } = useDraft();
  // reset() drops everything typed since, so the form is locked for the save.
  const saving = useStatus().pending.value > 0;
  return (
    <fieldset disabled={saving}>
      <input
        value={name.value}
        onChange={event => (name.value = event.target.value)}
      />
      <button onClick={save}>Save</button>
    </fieldset>
  );
}`}
      />

      <h2>In Your App</h2>

      <ul>
        <li>
          <a href="#/guide/sync-form">Form Save Recipe</a> - the whole flow,
          with failed and uncertain saves
        </li>
        <li>
          <a href="#/guide/draft-conflicts">Conflicts</a> - how a draft finds
          and settles them
        </li>
        <li>
          <a href="https://github.com/superlucky84/state-ref/blob/main/skills/state-ref/examples/adoption-recipes.md">
            Adoption recipes
          </a>{' '}
          - tested files that move one form of a React, Vue or Svelte app, and
          keep the query library you already use
        </li>
      </ul>
    </div>
  );
});
