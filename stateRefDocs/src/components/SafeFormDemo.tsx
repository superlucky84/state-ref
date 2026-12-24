import { mount, mountCallback } from 'lithent';
import { FIELDS, openAfter, openBefore } from '@/content/safe-form-demo';
import type { Account, Field } from '@/content/safe-form-demo';

const TEXT = {
  en: {
    steps: [
      'Type a name in both forms',
      'Someone else changes the phone',
      'Someone else changes the name',
      'Save both forms',
    ],
    again: 'Start over',
    before: 'Before',
    after: 'After',
    beforeWith: 'useQuery + useEffect + useState',
    afterWith: '@stateref/sync + createDraft',
    lost: (field: string) => `The refetch replaced what you typed in ${field}.`,
    edited: 'edited',
    conflict: (field: string, value: string) =>
      `Someone else changed ${field} to "${value}".`,
    mine: 'Keep mine',
    theirs: 'Use theirs',
    blocked: 'Choose a value before you save.',
    request: 'Sent when you save',
    none: '(nothing sent yet)',
    saving: 'Saving...',
    server: 'On the server',
  },
  ko: {
    steps: [
      '두 폼에 이름 입력하기',
      '다른 사람이 전화번호 변경',
      '다른 사람이 이름 변경',
      '두 폼 저장하기',
    ],
    again: '처음부터',
    before: '이전',
    after: '이후',
    beforeWith: 'useQuery + useEffect + useState',
    afterWith: '@stateref/sync + createDraft',
    lost: (field: string) => `재조회가 ${field}에 입력한 값을 덮어썼습니다.`,
    edited: '수정됨',
    conflict: (field: string, value: string) =>
      `다른 사람이 ${field} 값을 "${value}"(으)로 바꿨습니다.`,
    mine: '내 값 유지',
    theirs: '서버 값 사용',
    blocked: '저장하려면 값을 먼저 고르세요.',
    request: '저장할 때 보낸 내용',
    none: '(아직 보내지 않음)',
    saving: '저장 중...',
    server: '서버에 있는 값',
  },
};

const BUTTON =
  'px-3 py-1.5 rounded-md text-sm font-medium border transition-colors ' +
  'border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 ' +
  'hover:bg-gray-100 dark:hover:bg-gray-700 ' +
  'disabled:opacity-50 disabled:cursor-not-allowed';
const PANEL =
  'min-w-0 p-4 rounded-lg border border-gray-200 dark:border-gray-700';
const NOTE = 'mt-3 px-3 py-2 rounded-md text-sm ';
const LABEL =
  'mt-4 mb-1 text-xs font-semibold text-gray-500 dark:text-gray-400';
const CODE =
  'm-0 px-3 py-2 rounded-md text-xs font-mono whitespace-pre-wrap break-all ' +
  'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200';

export const SafeFormDemo = mount<{ lang: 'en' | 'ko' }>((renew, props) => {
  let before = openBefore();
  let after = openAfter();
  let watching = new AbortController();
  let saving = false;

  const follow = () => {
    const { signal } = (watching = new AbortController());
    const redraw = (ref: { readonly value: unknown }, first: boolean) => {
      void ref.value;
      if (!first) renew();
      return signal;
    };
    for (const watch of [
      before.watch,
      before.server.watch,
      after.server.watch,
      after.draft.watch,
      after.draft.watchStatus,
    ])
      (watch as (callback: typeof redraw) => unknown)(redraw);
  };
  const close = () => {
    watching.abort();
    before.close();
    after.close();
  };
  mountCallback(() => {
    follow();
    return close;
  });

  const both = [() => before, () => after];
  const change = (fields: Partial<Account>) => {
    for (const panel of both) {
      const { ref } = panel().server;
      ref.account.value = { ...ref.account.value, ...fields };
      // A real app reads again on focus, on an interval or after a save.
      void panel().refetch();
    }
  };
  // A save ends by showing what the server kept, so nobody types until then.
  const save = async () => {
    const { signal } = watching;
    saving = true;
    renew();
    await Promise.all(both.map(panel => panel().save()));
    if (signal.aborted) return;
    saving = false;
    renew();
  };
  const steps = [
    () => both.forEach(panel => panel().type('name', 'Lee Minsu')),
    () => change({ phone: '010-2222' }),
    () => change({ name: 'Lee Sunhee' }),
    save,
  ];
  const restart = () => {
    close();
    before = openBefore();
    after = openAfter();
    saving = false;
    follow();
    renew();
  };

  return () => {
    const text = TEXT[props.lang];
    const { form, lost } = before.watch().value;
    const { status } = after.draft;
    const changes = after.draft.changes();
    const conflicts = changes.filter(({ conflict }) => conflict);

    const inputs = (
      id: string,
      value: Account,
      type: (field: Field, text: string) => void,
      edited: readonly unknown[]
    ) =>
      FIELDS.map(field => (
        <label class="block mt-2 text-sm text-gray-700 dark:text-gray-300">
          <span class="flex justify-between">
            <span>{field}</span>
            <span class="text-xs text-indigo-600 dark:text-indigo-300">
              {edited.includes(field) ? text.edited : ''}
            </span>
          </span>
          <input
            name={`${id}-${field}`}
            autocomplete="off"
            class="w-full mt-1 px-2 py-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 disabled:opacity-50"
            disabled={saving}
            value={value[field]}
            onInput={(event: Event) =>
              type(field, (event.target as HTMLInputElement).value)
            }
          />
        </label>
      ));
    const traffic = (panel: typeof before | typeof after) => (
      <div>
        <p class={LABEL}>{text.request}</p>
        <pre class={CODE}>{panel.server.ref.request.value || text.none}</pre>
        <p class={LABEL}>{text.server}</p>
        <pre class={CODE}>
          {JSON.stringify(panel.server.ref.account.value, null, 2)}
        </pre>
      </div>
    );

    return (
      <div class="my-6">
        <div class="flex flex-wrap gap-2">
          {steps.map((step, index) => (
            <button
              type="button"
              class={BUTTON}
              disabled={saving}
              onClick={step}
            >
              {`${index + 1}. ${text.steps[index]}`}
            </button>
          ))}
          <button type="button" class={BUTTON} onClick={restart}>
            {text.again}
          </button>
          <span
            role="status"
            class="self-center text-sm text-gray-600 dark:text-gray-400"
          >
            {saving ? text.saving : ''}
          </span>
        </div>

        <div class="mt-4 grid gap-4 md:grid-cols-2">
          <section class={PANEL} data-panel="before">
            <strong>{text.before}</strong>
            <p class="m-0 text-xs text-gray-500 dark:text-gray-400">
              {text.beforeWith}
            </p>
            {inputs('before', form, before.type, [])}
            {lost.map(field => (
              <p
                role="status"
                class={`${NOTE} bg-red-50 dark:bg-red-900/30 text-red-800 dark:text-red-200`}
              >
                {text.lost(field)}
              </p>
            ))}
            {traffic(before)}
          </section>

          <section class={PANEL} data-panel="after">
            <strong>{text.after}</strong>
            <p class="m-0 text-xs text-gray-500 dark:text-gray-400">
              {text.afterWith}
            </p>
            {inputs(
              'after',
              after.draft.ref.value,
              after.type,
              changes.map(({ path }) => path[0])
            )}
            {conflicts.map(entry => (
              <div
                role="status"
                class={`${NOTE} bg-amber-50 dark:bg-amber-900/30 text-amber-900 dark:text-amber-100`}
              >
                <p class="m-0">
                  {text.conflict(
                    String(entry.path[0]),
                    String(entry.source.value)
                  )}
                </p>
                <div class="mt-2 flex gap-2">
                  <button
                    type="button"
                    class={BUTTON}
                    disabled={saving}
                    onClick={() => after.draft.resolve(entry, 'draft')}
                  >
                    {text.mine}
                  </button>
                  <button
                    type="button"
                    class={BUTTON}
                    disabled={saving}
                    onClick={() => after.draft.resolve(entry, 'source')}
                  >
                    {text.theirs}
                  </button>
                </div>
              </div>
            ))}
            {status.conflicts.value > 0 ? (
              <p class="mt-2 mb-0 text-sm text-gray-600 dark:text-gray-400">
                {text.blocked}
              </p>
            ) : null}
            {traffic(after)}
          </section>
        </div>
      </div>
    );
  };
});
