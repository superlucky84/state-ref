import { mount } from 'lithent';
import { CodeBlock } from '@/components/CodeBlock';
import { SafeFormDemo } from '@/components/SafeFormDemo';

export const SafeFormsKo = mount(() => {
  return () => (
    <div>
      <h1>재조회에도 입력이 남는 폼</h1>

      <p>
        폼은 서버에 있는 데이터를 편집하는데, 그 데이터는 계속 바뀝니다. 창에
        포커스가 돌아오면 앱이 다시 읽고, 다른 사람도 저장합니다. 폼이 데이터를
        자기 상태로 복사해 두면 둘 중 하나는 사라집니다. StateRef는 편집 내용을
        서버 값과 따로 <strong>draft</strong>에 두고 필드별로 합칩니다.
      </p>

      <h2>직접 해 보기</h2>

      <p>
        두 폼에 같은 일이 일어납니다. 버튼을 순서대로 누르거나 입력창에 직접
        입력해 보세요.
      </p>

      <SafeFormDemo lang="ko" />

      <ul>
        <li>
          <strong>다른 필드가 바뀌면</strong> draft에 반영되고, 입력한 값은
          그대로 남습니다.
        </li>
        <li>
          <strong>수정하던 필드가 바뀌면</strong> 충돌입니다. 하나를 고를 때까지
          draft가 두 값을 모두 갖고 있습니다.
        </li>
        <li>
          <strong>저장하면</strong> 바꾼 필드만 보냅니다. 건드리지 않은 필드를
          옛 값으로 되돌릴 일이 없습니다. 저장이 끝날 때까지 폼은 잠깁니다.
        </li>
      </ul>

      <p>
        오른쪽은 이 페이지에서 <code>@stateref/sync</code>와{' '}
        <code>state-ref/draft</code>를 실제로 실행합니다. 왼쪽은 아래 첫 번째
        코드의 동작을 React 없이 같은 순서로 실행합니다. 서버는 둘 다
        가상입니다.
      </p>

      <h2>코드</h2>

      <h3>이전</h3>

      <CodeBlock
        language="tsx"
        code={`function AccountForm() {
  const { data } = useQuery({ queryKey: ['account'], queryFn: readAccount });
  const [form, setForm] = useState(data);

  // 새 응답이 올 때마다 방금 입력한 값까지 폼 전체를 갈아치웁니다.
  useEffect(() => setForm(data), [data]);

  if (!form) return null; // 아직 불러오는 중

  // 무엇이 바뀌었는지 모르므로 전부 보냅니다.
  const save = () => putAccount(form);
  // ...setForm을 호출하는 입력창들
}`}
      />

      <p>
        흔한 첫 번째 해결책은 사용자가 입력을 시작하면 초기화를 건너뛰는
        것입니다. 입력은 남지만 나머지 필드는 옛 값을 보여 주고 옛 값으로
        저장하며, 충돌이 나도 아무도 모릅니다. 제대로 하려면 필드마다 편집을
        시작할 때의 값, 서버의 현재 값, 편집한 값이 모두 필요합니다. draft가
        갖고 있는 것이 바로 이 셋입니다.
      </p>

      <h3>이후</h3>

      <CodeBlock
        language="tsx"
        code={`const client = createSyncClient();
const account = client.query({ queryKey: ['account'], queryFn: readAccount });
await account.load();

// 편집 내용은 서버 값과 따로 여기에 둡니다.
const draft = createDraft(account.ref);
const useDraft = connectReact(draft.watch);
const useStatus = connectReact(account.watchStatus);

const patchAccount = client.mutation({
  mutationFn: (fields: Partial<Account>) => sendPatch(fields),
});

async function save() {
  // 저장은 한 번에 하나씩, 충돌은 사용자가 먼저 정합니다.
  if (account.status.pending.value > 0 || draft.status.conflicts.value > 0) {
    return;
  }
  // changes()에는 수정한 필드만 들어 있습니다.
  const fields = Object.fromEntries(
    draft.changes().map(({ path, after }) => [path[0], after.value])
  );
  const result = await patchAccount.run(fields, {
    links: [{ query: account, accept: { kind: 'refetch' } }],
  });
  if (result.kind === 'success') draft.reset(); // 서버에 남은 값을 보여 줍니다
}

function AccountForm() {
  const { name } = useDraft();
  // reset()은 그사이 입력한 값도 버리므로, 저장하는 동안 폼을 잠급니다.
  const saving = useStatus().pending.value > 0;
  return (
    <fieldset disabled={saving}>
      <input
        value={name.value}
        onChange={event => (name.value = event.target.value)}
      />
      <button onClick={save}>저장</button>
    </fieldset>
  );
}`}
      />

      <h2>내 앱에 적용하기</h2>

      <ul>
        <li>
          <a href="#/ko/guide/sync-form">폼 저장 레시피</a> - 실패한 저장과
          결과를 모르는 저장까지 포함한 전체 흐름
        </li>
        <li>
          <a href="#/ko/guide/draft-conflicts">충돌과 해소</a> - draft가 충돌을
          찾고 해소하는 방법
        </li>
        <li>
          <a href="https://github.com/superlucky84/state-ref/blob/main/skills/state-ref/examples/adoption-recipes.md">
            도입 레시피
          </a>{' '}
          - 쓰던 조회 라이브러리는 그대로 두고 React, Vue, Svelte 앱의 폼 하나를
          옮기는, 테스트된 파일 (영문)
        </li>
      </ul>
    </div>
  );
});
