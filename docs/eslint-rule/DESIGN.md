# DESIGN — `state-ref/eslint`의 `no-bare-ref`

- 작성일: 2026-12-23. 상태: 결정 완료, 구현 반영.
- 연계: 이슈 [#32](https://github.com/superlucky84/state-ref/issues/32) 1절의 "Optional lightweight ESLint rules". 실행 시점의 JSX 경고는 [DC-DT-13](../devtools/DESIGN.md).

## 1. 왜 필요한가

`.value`를 빠뜨린 코드를 TypeScript 5.9 strict, 실행 결과와 함께 쟀다.

| 코드 | TypeScript | 실행 |
|---|---|---|
| `if (ref.on)`, `!ref.on`, `ref.name \|\| 'x'`, `ref.nil ?? 'x'` | 통과 | 조용히 틀림: 항상 참 |
| `ref.nil === null`, `ref.maybe === undefined`, `typeof ref.name === 'string'`, `Array.isArray(ref.tags)` | 통과 | 조용히 틀림: 항상 거짓 |
| `[...ref.items].filter(item => item.done)`, `some`·`every`·`find` | 통과 | 조용히 틀림: 모든 항목이 통과 |
| `` `${ref.name}` ``, `String(ref.name)`, `text += ref.name` | 통과 | 예외 |
| `<p>{ref.name}</p>` | React·Solid 오류, Preact·Lithent 통과 | 프레임워크마다 다름 |
| `ref.name === 'a'`, `ref.count + 1` | 오류 | — |

typescript-eslint의 `strictTypeChecked`는 이 가운데 일부를 `no-unnecessary-condition`으로 잡는다(`if (ref.on)`, `if (!ref.on)`, `ref.nil === null`, `filter` 콜백). 값으로 쓴 `!ref.on`, `Boolean(ref.on)`, `typeof`, `Array.isArray`, 선택 필드의 `ref.maybe === undefined`·`ref.maybe ?? 'x'`는 놓친다. 메시지가 "불필요한 조건"이라 에이전트가 `.value`를 붙이는 대신 조건을 지울 수 있다.

## 2. 결정 목록

- [x] **DC-ES-01 배치 — 같은 패키지의 선택적 진입점 `state-ref/eslint`. 사용자 확정.**
  - 근거: 설치할 것이 늘지 않고, 규칙이 읽는 타입 선언과 버전이 항상 같다.
  - 대안: `@stateref/eslint-plugin` 패키지는 ESLint 관례에 맞고 따로 배포할 수 있지만, 첫 버전을 손으로 배포하고 Trusted Publisher를 등록해야 하며 코어와 버전이 어긋날 수 있다.
  - 대가: 규칙만 고쳐도 코어를 배포한다. ESLint 8의 `.eslintrc`에서는 쓸 수 없다.
- [x] **DC-ES-02 타입이 선언된 패키지로 판별한다. 설계 선택.**
  - 문법만으로는 다른 파일에서 import한 훅의 반환값이 ref인지 알 수 없다. 모양(`{ value: string }`)으로는 다른 객체와 구분되지 않는다. 그래서 `state-ref`·`@stateref/sync` 패키지 안에서 정해진 alias로 선언된 타입만 ref로 본다.
  - 패키지는 폴더 이름이 아니라 가장 가까운 `package.json`의 `name`으로 찾는다. 처음에는 경로에서 `state-ref/dist`를 찾았는데, Yarn의 `nodeLinker: pnpm`이 `.store/state-ref-…/package/dist`에 설치해 아무것도 잡지 못하고 통과했다.
  - alias(`StateRefStore`, `ProvidedRef`, sync의 `DisplayMember`·`PresentNode`·`OpenPaths`) 이름을 바꾸면 `src/eslint/ref-type.ts`도 함께 바꾼다. 하나라도 빠뜨리면 fixture가 실패한다.
- [x] **DC-ES-03 확실할 때만 보고한다. 설계 선택, 배열 요소는 사용자 확정.**
  - 선택적 ref의 존재 확인, ref 전달, 두 ref의 비교, `any`는 보고하지 않는다. `ref.maybe`처럼 ref 아래의 선택 필드는 실행 중에 항상 ref이므로 보고한다.
  - `refs[i]`, `byId[key]`는 `noUncheckedIndexedAccess`가 꺼져 있으면 없을 수 있어도 타입은 ref다. `if (refs[i])`는 옳은 코드이고 제안대로 `.value`를 붙이면 예외가 난다. 그래서 조건과 비교에서는 ref가 온 곳을 따라가(`src/eslint/missing.ts`), 타입에 선언되지 않은 key로 꺼낸 것이면 보고하지 않는다. 튜플의 요소와 이름이 정해진 속성은 선언돼 있으므로 보고한다.
  - 대가: `const first = refs[0]; if (first)`에서 `.value`를 빠뜨린 실수는 놓친다.
  - `strictNullChecks`가 꺼져 있으면 선택적 ref를 구분할 수 없어 ref 아래 경로만 보고한다.
- [x] **DC-ES-04 `eslint`와 `typescript`를 import하지 않는다. 설계 선택.**
  - 둘은 ESLint context로 들어온다. 코어에 의존성이 생기지 않고, 프로젝트가 쓰는 버전과 다른 TypeScript를 읽을 일이 없다.
  - TypeScript 6은 `TypeFlags`의 숫자를 바꿨다(`String` 4 → 32). 숫자를 적지 않고 checker에게 묻는다.
- [x] **DC-ES-05 자동 수정 대신 제안. 설계 선택.** `.value`를 붙이면 동작이 바뀌므로 `--fix`로는 적용하지 않는다.
- [x] **DC-ES-06 결과가 조건이 되는 배열 콜백도 검사한다. 사용자 확정.**
  - `filter`·`find`·`findIndex`·`findLast`·`findLastIndex`·`some`·`every`에 바로 넘긴 함수의 반환값이 대상이다. 같은 이름의 메서드를 가진 다른 객체는 제외하려고 받는 쪽이 배열인지 확인한다.
- [x] **DC-ES-07 설정은 `extends` 하나로 넣는다. 설계 선택.**
  - `recommended`를 따로 나열하면 파서를 켠 파일과 규칙의 대상이 어긋날 수 있다. 그때 규칙은 타입이 없다는 예외를 던지고 린트 전체가 멈춘다. 처음 예시가 `.mts` 파일이 있는 프로젝트에서 그랬다. `extends`에 넣으면 `files`를 한 곳에만 적는다.

## 3. 검증

`packages/state-ref/test/eslint-rule.mjs`(gate의 `eslint-rule`)가 빌드된 플러그인으로 다음을 확인한다.

- 배포 타입으로 만든 fixture. `mistakes.tsx`는 오류 없이 컴파일돼야 하므로 "TypeScript가 놓친다"는 전제도 함께 검증한다. 제안을 모두 적용한 코드가 컴파일되고 보고가 없는지도 본다.
- README의 설정 예시. 위 Yarn 폴더 구조로 만든 임시 프로젝트에 `.mts` 파일을 함께 두고 실행한다. 저장소의 ESLint가 8이라 `defineConfig`는 같은 동작의 대역을 쓴다.
- `examples/`. 그대로 린트하면 보고가 없어야 하고, `.value`를 지우면 React·Preact·Lithent·Solid·shared·bundles에서 각각 보고가 나와야 한다.

tarball을 설치해 README 설정으로 확인한 조합(gate에는 없음):

- ESLint 8.57.1 + TypeScript 4.8.4·5.4.5(`tseslint.config`), 9.39.5 + 5.6.3·5.9.3, 10.17.0 + 6.0.3, TypeScript 7.1.2 옆에 설치한 6.0.
- npm, pnpm, Yarn의 `node-modules`·`pnpm`·`pnp` linker.
- ESLint 9·10에서 설정 파일의 타입 검사.

## 4. 한계

- typescript-eslint 8이 TypeScript 7을 지원하지 않는다. TypeScript 7 프로젝트는 린트용 TypeScript 6이 따로 필요하다.
- 빌드된 `.d.ts`에서는 추론된 타입이 alias 없이 풀려 있어 ref로 알아보지 못한다. 내보내는 값에 `Watch<User>`처럼 타입을 적거나, project reference와 `projectService`를 함께 쓰면 된다.
- `refs[i]`를 돌려주는 함수의 결과는 타입만 보면 항상 ref라서 `if (find(id))`를 보고한다. 반환 타입에 `| undefined`를 적거나 `noUncheckedIndexedAccess`를 켜면 된다.
- `.vue`·`.svelte` 파일과 컴포넌트에 넘기는 값(Solid의 `<Show when={ref.on}>`)은 검사하지 않는다.
- `PendingRef`가 섞인 공유 ref의 `if (ref)`는 보고하지 않는다. 고칠 방법이 `.value`가 아니라 `isProvided`/`isReady`라서 이 규칙의 메시지가 맞지 않는다.
