import { mount } from 'lithent';
import { CodeBlock } from '@/components/CodeBlock';

export const EslintRuleKo = mount(() => {
  return () => (
    <div>
      <h1>ESLint 규칙</h1>
      <p>
        stateRef는 객체입니다. 그래서 <code>on</code>이 <code>false</code>여도{' '}
        <code>if (ref.on)</code>은 참입니다. TypeScript는 이 코드를 통과시키고,
        실행해도 에러가 나지 않습니다. <code>state-ref/eslint</code>의{' '}
        <code>no-bare-ref</code> 규칙은 값이 필요한 자리에 ref를 그대로 쓴
        코드를 알려줍니다.
      </p>
      <table>
        <thead>
          <tr>
            <th>잡는 코드</th>
            <th>규칙이 없으면</th>
            <th>이렇게 쓰세요</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>{'if (ref.on)'}</code>
            </td>
            <td>항상 참</td>
            <td>
              <code>{'if (ref.on.value)'}</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>{'ref.nil === null'}</code>
            </td>
            <td>항상 거짓</td>
            <td>
              <code>{'ref.nil.value === null'}</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>{"ref.name || 'x'"}</code>
            </td>
            <td>기본값을 쓰지 않음</td>
            <td>
              <code>{"ref.name.value || 'x'"}</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>{"typeof ref.name === 'string'"}</code>
            </td>
            <td>항상 거짓</td>
            <td>
              <code>{"typeof ref.name.value === 'string'"}</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>{'[...ref.items].filter(item => item.done)'}</code>
            </td>
            <td>모든 항목이 남음</td>
            <td>
              <code>{'item => item.done.value'}</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>{'`${ref.name}`'}</code>
            </td>
            <td>에러</td>
            <td>
              <code>{'`${ref.name.value}`'}</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>{'<p>{ref.name}</p>'}</code>
            </td>
            <td>프레임워크에 따라 빈 화면 또는 에러</td>
            <td>
              <code>{'<p>{ref.name.value}</p>'}</code>
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        메시지에 고칠 코드가 그대로 나오므로, 사람도 AI 에이전트도 따로 찾아보지
        않고 고칠 수 있습니다. 예를 들어 <code>if (ref.on)</code>에는 이렇게
        나옵니다.
      </p>
      <blockquote>
        <code>ref.on</code> is a stateRef, which is truthy whatever its value
        is. Check <code>ref.on.value</code> instead.
      </blockquote>
      <h2>설정</h2>
      <p>
        이 규칙은 타입을 읽어 ref와 <code>value</code>를 가진 다른 객체를
        구분합니다. 그래서{' '}
        <a href="https://typescript-eslint.io">typescript-eslint</a>와 flat
        config가 필요합니다.
      </p>
      <CodeBlock language="bash" code={`npm i -D eslint typescript-eslint`} />
      <CodeBlock
        language="javascript"
        code={`// eslint.config.mjs
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import stateRef from 'state-ref/eslint';

export default defineConfig({
  files: ['**/*.ts', '**/*.tsx'],
  extends: [tseslint.configs.base, stateRef.configs.recommended],
  languageOptions: { parserOptions: { projectService: true } },
});`}
      />
      <p>
        위처럼 <code>projectService</code>를 켠 설정의 <code>extends</code>에{' '}
        <code>stateRef.configs.recommended</code>를 넣으세요. 그러면 타입 정보가
        있는 파일에만 규칙이 적용됩니다. <code>defineConfig</code>는 ESLint
        9.22부터 쓸 수 있습니다. 그 전 버전에서는 typescript-eslint의{' '}
        <code>tseslint.config</code>에 같은 값을 넘기면 됩니다.
      </p>
      <p>
        보고마다 <code>.value</code>를 붙이는 에디터 제안이 함께 나옵니다.
        코드의 동작이 바뀌는 수정이라 <code>eslint --fix</code>로는 적용되지
        않습니다. 이 진입점은 앱 번들에 들어가지 않습니다.
      </p>
      <h2>보고하지 않는 코드</h2>
      <CodeBlock
        language="tsx"
        code={`<Field field={ref.name} />; // ref를 넘겨주기
if (props.field || refs[index]) {
  // ref가 있는지 확인
}
prev.field === next.field; // 두 ref 비교`}
      />
      <h2>요구 사항과 한계</h2>
      <ul>
        <li>ESLint 8.57·9·10, TypeScript 4.8~6.0에서 확인했습니다.</li>
        <li>
          typescript-eslint가 아직 TypeScript 7을 지원하지 않습니다. TypeScript
          7 프로젝트는 린트용으로{' '}
          <a href="https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#running-side-by-side-with-typescript-60">
            TypeScript 6을 함께 설치
          </a>
          해야 합니다.
        </li>
        <li>
          <code>strictNullChecks</code>를 끄면 선택적 ref와 ref의 타입이
          같아집니다. 이때는 ref 아래 경로(<code>ref.on</code>)만 보고하고, 그
          자체가 ref인 변수는 보고하지 않습니다.
        </li>
        <li>
          빌드된 <code>.d.ts</code> 파일에서 가져온 스토어는 타입 이름이 적혀
          있어야 알아봅니다. 타입을 적지 않으면 TypeScript가 선언 파일에 타입을
          모두 풀어 쓰기 때문입니다. 공유 스토어 패키지에서는 내보내는 값에
          타입을 적어 주세요:{' '}
          <code>
            {'export const watchUser: Watch<User> = createStore(user)'}
          </code>
        </li>
        <li>
          <code>refs[index]</code>를 돌려주는 함수는 반환 타입에{' '}
          <code>| undefined</code>를 적거나 컴파일러 옵션{' '}
          <code>noUncheckedIndexedAccess</code>를 켜야 합니다. 그러지 않으면
          타입으로는 ref가 항상 있는 것이 되어 <code>if (find(id))</code>도
          보고됩니다.
        </li>
        <li>
          <code>.vue</code>와 <code>.svelte</code> 파일은 검사하지 않습니다.
          Solid의 <code>{'<Show when={ref.on}>'}</code>처럼 컴포넌트에 넘기는
          값도 검사하지 않습니다.
        </li>
      </ul>
    </div>
  );
});
