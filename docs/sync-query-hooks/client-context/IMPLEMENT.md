# IMPLEMENT — SyncClient Context 주입 (Provider / provide / setContext)

- 작성일: 2026-12-03
- 후속(2026-12-08): [issue #30](https://github.com/superlucky84/state-ref/issues/30)의 Lithent `deferRender` 수정으로 `lithent` peer 하한이 `^1.27.1`로 올라가 `1.24.0` 하한 셀을 없앴다([sync-query-hooks IMPLEMENT](../IMPLEMENT.md) 단계 15). 아래 `1.24.0`을 적은 Phase 기록은 당시 결과로 둔다.
- 상태: Phase 0~5 구현·검증 완료(2026-12-04). `T-CC-01`~`T-CC-23` 및 `connector-matrix` 21셀 전체 통과. 최종 코드 리뷰 대기(Node 24 환경 `pnpm gate` 1회 실행 및 사람 수동 체크 남음).
- 기준 commit: `b9a3eeb` (`main`)
- 상위 문서: [sync-query-hooks IMPLEMENT](../IMPLEMENT.md)
- 연계: [REQUIREMENTS](./REQUIREMENTS.md), [DESIGN](./DESIGN.md), [MANUAL_TEST_CHECKLIST](./MANUAL_TEST_CHECKLIST.md)

## 공통 준비 및 완료 조건

- 최초 작업 환경 준비: `pnpm install --frozen-lockfile && pnpm build:core && pnpm build:sync`.
- 모든 구현 단계에서 `packages/state-ref`, `packages/sync`, 각 커넥터의 기본 진입점(`src/index.ts`, `src/runes.ts`) 변경 diff가 0인지 확인한다(`C-CC-01`, `C-CC-02`).
- 각 단계 완료 시 해당 단계의 `Files:` 목록을 `git status --porcelain -uall` / `git diff --name-status` 기준으로 기록하고, 하단 Handoff 블록을 갱신한다.

---

## 테스트 목록

| ID | 내용 | 위치 | 요구·결정 |
|---|---|---|---|
| T-CC-01 | React: `<SyncClientProvider>` 하위에서 `useSyncQuery(options)` 마운트 load·언마운트 해제·`useSyncClient()` 동일 인스턴스 반환 / Provider 미설정 시 `useSyncQuery(options)`와 `useSyncClient()` 모두 `DC-CC-03` 오류 throw | `packages/connect-react/src/tests/` | R-CC-01, R-CC-02, R-CC-03, R-CC-04, DC-CC-01, DC-CC-03 |
| T-CC-02 | React: 명시 `useSyncQuery(client, options)`는 Provider 없이도 동작하고, Provider가 있어도 명시 `client`가 우선 / 중첩 `<SyncClientProvider>`는 내부 서브트리만 덮어씀 | `packages/connect-react/src/tests/` | R-CC-01, R-CC-05, DC-CC-01, DC-CC-05 |
| T-CC-03 | React: StrictMode에서 Provider + 1인자 `useSyncQuery(options)` 요청 1회·취소 0 / props key 전환·`controls`(`refetch`/`invalidate`/`handle`) / Provider의 `client` 교체 시 기존 `bound to another client` 오류 및 Rules of Hooks 경고 없음 | `packages/connect-react/src/tests/` | R-CC-08, R-CC-09, DC-CC-02, DC-CC-05 |
| T-CC-04 | React SSR: `renderToString`으로 서로 다른 `createSyncClient({ ssr: true })` 두 개를 각각 `<SyncClientProvider>`에 주입해 렌더해도 데이터 격리·요청 0·hydration 일치 | `packages/connect-react/src/tests/` | R-CC-06, R-CC-08 |
| T-CC-05 | React 멀티 번들: 같은 `react` 런타임에서 `@stateref/connect-react/sync` 모듈 사본 2개(`vi.resetModules()` 또는 동적 query import) 간 Provider → Consumer 자동 연결, 다른 `createContext` 모의 객체와는 미충돌 | `packages/connect-react/src/tests/` | R-CC-07, DC-CC-04 |
| T-CC-06 | Preact: `<SyncClientProvider>`, `useSyncClient()`, 1인자/2인자 오버로드, 미주입 오류, 중첩 Provider, 명시 우선, `client` 교체 가드, Rules of Hooks 일관성 | `packages/connect-preact/src/tests/` | R-CC-01, R-CC-02, R-CC-03, R-CC-04, R-CC-05, R-CC-09, DC-CC-02 |
| T-CC-07 | Preact: `useSyncQuery(options)`의 동적 key 전환·라우트 교체 해제 지연·`controls` 동작 | `packages/connect-preact/src/tests/` | R-CC-01, R-CC-08, DC-CC-01, DC-CC-03 |
| T-CC-08 | Preact SSR: `preact-render-to-string`으로 서로 다른 `createSyncClient({ ssr: true })` 두 요청 격리 및 요청 0 | `packages/connect-preact/src/tests/` | R-CC-06, R-CC-08 |
| T-CC-09 | Preact 멀티 번들: 같은 `preact` 런타임에서 커넥터 사본 2개 간 Provider → Consumer 자동 연결 및 React 레지스트리 키와 비충돌 | `packages/connect-preact/src/tests/` | R-CC-07, DC-CC-04 |
| T-CC-10 | Vue: `provideSyncClient(client)` 및 `app.use(SyncClientPlugin, { client })`로 1인자 `useSyncQuery(options)`·getter options·`useSyncClient()` 동작 / 미주입 오류 / `SyncClientPlugin`에 `{ client }` 누락 시 즉시 오류 / 중첩 `provideSyncClient`와 명시 `client` 우선 | `packages/connect-vue/src/tests/` | R-CC-01, R-CC-02, R-CC-03, R-CC-04, R-CC-05, DC-CC-03, DC-CC-06 |
| T-CC-11 | Vue SSR 및 `effectScope`: `createSSRApp` + `SyncClientPlugin` 두 요청 격리(`onServerPrefetch` 포함) / 컴포넌트 밖 `effectScope`에서 2인자 `useSyncQuery(client, options)` 호출 시 `inject()` 경고 없음 | `packages/connect-vue/src/tests/` | R-CC-06, R-CC-08, DC-CC-06 |
| T-CC-12 | Solid: `<SyncClientProvider>`, `useSyncClient()`, 1인자/2인자 `createSyncQuery`(고정 객체 및 accessor), 미주입 오류, 중첩 Provider, 명시 우선, `createRoot` 단독 2인자 동작 | `packages/connect-solid/src/tests/` | R-CC-01, R-CC-02, R-CC-03, R-CC-04, R-CC-05, DC-CC-03, DC-CC-07 |
| T-CC-13 | Solid SSR: `test:ssr`에서 `<SyncClientProvider>` + `createSyncQuery(options)` 두 요청 격리 및 요청 0 | `packages/connect-solid/src/tests/*.ssr.test.tsx` | R-CC-06, R-CC-08, DC-CC-07 |
| T-CC-14 | Svelte: `setSyncClient(client)`, `getSyncClient()`, 1인자/2인자 `createSyncQuery`(고정 객체 및 `Readable` store), 미주입 오류, 중첩 스코프, 명시 우선 | `packages/connect-svelte/src/tests/` | R-CC-01, R-CC-02, R-CC-03, R-CC-04, R-CC-05, DC-CC-03, DC-CC-08 |
| T-CC-15 | Svelte SSR: `test:ssr`에서 `setSyncClient` + `createSyncQuery(options)` 두 요청 격리 및 요청 0 | `packages/connect-svelte/src/tests/*.ssr.test.ts` | R-CC-06, R-CC-08, DC-CC-08 |
| T-CC-16 | Lithent: `<SyncClientProvider>` + `withSyncClient` + `useSyncClient()` + 1인자/2인자 `createSyncQuery`(고정 객체 및 getter), 동적 마운트, 미주입 오류, 중첩 스코프, 명시 우선, `lithent@1.27.1` 및 `lithent-concurrent@0.3.1` 동작 | `packages/connect-lithent/src/tests/` | R-CC-01, R-CC-02, R-CC-03, R-CC-04, R-CC-05, R-CC-11, DC-CC-09 |
| T-CC-17 | Lithent SSR: `test:ssr`에서 `withSyncClient`로 base(`lithent@1.27.1`)·`lithent-concurrent@0.3.1` 모두 두 요청 격리·요청 0 및 미주입 시 즉시 오류 | `packages/connect-lithent/src/tests/*.ssr.test.ts` | R-CC-06, R-CC-11, DC-CC-09 |
| T-CC-18 | 경계 케이스 강화: 구버전(`observe` 없는) 공유 client를 Provider에 주입 시 `This sync client has no observe()` 오류 / 2인자 호출에서 명시 `client`가 `null`/`undefined`일 때 오류 / 2인자 호출에서 잘못된 `options`는 기존 `errorSource: 'source'` 표시 유지 / React·Preact에서 `useSyncClient()`로 `mutation`·`invalidate` 실행 | `packages/connect-*/src/tests/` | R-CC-03, R-CC-04, R-CC-08, DC-CC-01, DC-CC-05, DC-CC-10 |
| T-CC-19 | 멀티 번들 강화(Solid·Vue·Svelte·Lithent): 각 커넥터의 사본 2개 간 Provider/`provide`/`setContext` → Consumer 연결 및 프레임워크 간 심볼 비충돌 확인 | `packages/connect-*/src/tests/` | R-CC-07, DC-CC-04, DC-CC-09 |
| T-CC-20 | 독립 빌드 멀티 번들 통합: 실제 빌드 산출물(또는 `examples/bundles` 경계 테스트)에서 호스트 번들 Provider → 독립 번들 Consumer 1인자 훅 호출 검증 | `packages/connect-react` 또는 `examples/e2e` | R-CC-07, DC-CC-04 |
| T-CC-21 | 커넥터 매트릭스(`scripts/connector-matrix.mjs`): React 18/19, Preact 10, Vue 3, Solid 1.9, Svelte 4/5, Lithent `1.24.0`·`1.27.1`·`lithent-concurrent@0.3.1` 전 셀 통과 (2026-12-08부터 Lithent 셀은 `1.27.1`·`1.28.0`·concurrent `0.3.1`, DC-QH-50) | `scripts/connector-matrix.mjs` | R-CC-08, R-CC-11, C-CC-05 |
| T-CC-22 | 패키징 및 소비자 타입 검사(`pnpm check:packaging`): 6개 커넥터 `./sync`의 ESM export, `.d.ts` 오버로드 타입 추론(`useSyncQuery(opts)` / `useSyncQuery(client, opts)`), `SyncClientProviderProps`/`SyncClientPluginOptions` strict `node16` 검증 | `scripts/check-packaging.mjs` | R-CC-01, R-CC-10, DC-CC-11, C-CC-05 |
| T-CC-23 | 문서 및 예제 자동 검증: 6개 커넥터 README와 `stateRefDocs/` 영·한 가이드 갱신 + `scripts/check-doc-examples.mjs`, `scripts/lithent-doc-smoke.mjs`, `pnpm build:docs` 통과 | `packages/connect-*/README.md`, `stateRefDocs/` | R-CC-12, DC-CC-12 |
| T-CC-24 | 전체 릴리스 게이트(`pnpm gate`) + `C-CC-01`/`C-CC-02` 무변경 diff 확인 + 4종 문서 정합성 점검 | 저장소 전체 | C-CC-01, C-CC-02, C-CC-03, C-CC-05 |

---

## Phase 0 — 환경 준비 및 Lithent Context 계약 확정 (`DC-CC-09`): done

Refs: A-CC-03, A-CC-04, U-CC-07, R-CC-11, DC-CC-09

### 진입 조건
- 본 문서 세트(`REQUIREMENTS.md`, `DESIGN.md`, `IMPLEMENT.md`, `MANUAL_TEST_CHECKLIST.md`)가 작성되어 있고 사용자가 방향을 승인했다.

### 구현 체크리스트
- [x] `pnpm install --frozen-lockfile && pnpm build:core && pnpm build:sync` 실행 및 기존 기준선 테스트 통과 확인.
- [x] `lithent@1.27.1`(npm `latest`)·`lithent@1.24.0`과 `lithent-concurrent@0.3.1`(npm `latest`)·`0.1.3`의 코어·`lithent/helper`·`lithent/ssr` 실제 소스를 확인해 `DC-CC-09`를 확정했다(`lithent/helper` 불필요, 코어 `mountReadyCallback` + `getParent()` + `withSyncClient` 동기 스택 조합).
- [x] `packages/connect-lithent/vite.sync.config.js`의 `external` 변경이 불필요함을 확인하고, `Symbol.for` 기반 멀티 번들 공유를 확정했다.
- [x] [DESIGN](./DESIGN.md)의 `DC-CC-09`, 3.6절, `DC-CC-03`(Lithent 문구)과 [REQUIREMENTS](./REQUIREMENTS.md)의 `U-CC-07`·`R-CC-02`·`R-CC-11`에서 `TBD`를 확정 내용으로 닫았다.

### 기준 테스트
- [x] 기존 `pnpm test:sync`(27 files, 372 passed) 및 `pnpm test:lithent`(2 files, 22 passed, 2 skipped) 통과 확인.

### 완료 조건
- [DESIGN](./DESIGN.md)의 `DC-CC-09`가 `[x]`로 닫히고 근거가 기록되었다.
- 프로덕션 코드 변경 없음(문서만 갱신).

Files:
- `docs/sync-query-hooks/REQUIREMENTS.md` (modified)
- `docs/sync-query-hooks/client-context/REQUIREMENTS.md` (added)
- `docs/sync-query-hooks/client-context/DESIGN.md` (added)
- `docs/sync-query-hooks/client-context/IMPLEMENT.md` (added)
- `docs/sync-query-hooks/client-context/MANUAL_TEST_CHECKLIST.md` (added)

---

## Phase 1 — React 및 Preact 커넥터 구현: done

Refs: U-CC-01, U-CC-02, U-CC-04, R-CC-01, R-CC-02, R-CC-03, R-CC-04, R-CC-05, R-CC-06, R-CC-07, R-CC-08, R-CC-09, R-CC-10, DC-CC-01, DC-CC-02, DC-CC-03, DC-CC-04, DC-CC-05, DC-CC-10, DC-CC-11, T-CC-01, T-CC-02, T-CC-03, T-CC-04, T-CC-05, T-CC-06, T-CC-07, T-CC-08, T-CC-09

### 진입 조건
- Phase 0 완료(작업 공간 빌드 및 기준선 테스트 통과).

### 구현 체크리스트
- [x] [`packages/connect-react/src/sync.ts`](../../../packages/connect-react/src/sync.ts)에 `WeakMap` 기반 `SyncClientContext` 레지스트리, `SyncClientProvider`(+ `SyncClientProviderProps`), `useSyncClient`, `useSyncQuery` 1인자/2인자 오버로드를 구현했다(`useContext` 최상단 무조건 호출).
- [x] [`packages/connect-preact/src/sync.ts`](../../../packages/connect-preact/src/sync.ts)에 동일 구조(`createContext`/`h` from `'preact'`, `useContext` from `'preact/hooks'`)로 구현했다.
- [x] React/Preact 단위·SSR·멀티 번들 테스트(`T-CC-01`~`T-CC-09`)를 작성했다.

### 기준 테스트
- [x] `pnpm build:react && pnpm test:react` (17 files, 98/98 passed)
- [x] `pnpm build:preact && pnpm test:preact` (13 files, 55/55 passed)

### 완료 조건
- `T-CC-01`~`T-CC-09` 및 기존 React/Preact 테스트가 모두 통과하고 콘솔 경고가 없다.
- `packages/connect-react/src/index.ts`, `packages/connect-preact/src/index.ts`, `packages/state-ref`, `packages/sync` 무변경 확인.

Files:
- `packages/connect-react/src/sync.ts` (modified)
- `packages/connect-react/src/tests/react/query-context.tsx` (added)
- `packages/connect-react/src/tests/react/query-context-ssr.tsx` (added)
- `packages/connect-preact/src/sync.ts` (modified)
- `packages/connect-preact/src/tests/preact/query-context.tsx` (added)
- `packages/connect-preact/src/tests/preact/query-context-ssr.tsx` (added)
- `docs/sync-query-hooks/client-context/DESIGN.md` (modified)
- `docs/sync-query-hooks/client-context/IMPLEMENT.md` (modified)

---

## Phase 2 — Vue, Solid, Svelte 커넥터 구현: done

Refs: U-CC-01, U-CC-02, U-CC-04, U-CC-05, R-CC-01, R-CC-02, R-CC-03, R-CC-04, R-CC-05, R-CC-06, R-CC-07, R-CC-08, R-CC-10, DC-CC-01, DC-CC-03, DC-CC-04, DC-CC-05, DC-CC-06, DC-CC-07, DC-CC-08, DC-CC-10, DC-CC-11, T-CC-10, T-CC-11, T-CC-12, T-CC-13, T-CC-14, T-CC-15

### 진입 조건
- Phase 1 완료 및 공통 오버로드·오류 메시지 계약 확정.

### 구현 체크리스트
- [x] [`packages/connect-vue/src/sync.ts`](../../../packages/connect-vue/src/sync.ts)에 `Symbol.for` 키, `provideSyncClient`, `SyncClientPlugin`(+ `SyncClientPluginOptions`), `useSyncClient`, `useSyncQuery` 오버로드를 구현했다(2인자 호출 시 `inject` 미호출).
- [x] [`packages/connect-solid/src/sync.ts`](../../../packages/connect-solid/src/sync.ts)에 `WeakMap` 기반 Context 레지스트리, `createComponent` 기반 `SyncClientProvider`(+ `SyncClientProviderProps`), `useSyncClient`, `createSyncQuery` 오버로드를 구현했다.
- [x] [`packages/connect-svelte/src/sync.ts`](../../../packages/connect-svelte/src/sync.ts)에 `Symbol.for` 키, `setSyncClient`, `getSyncClient`, `createSyncQuery` 오버로드를 구현했다.
- [x] Vue·Solid·Svelte 단위 및 SSR 테스트(`T-CC-10`~`T-CC-15`)를 작성했다.

### 기준 테스트
- [x] `pnpm build:vue && pnpm test:vue` (12 files, 65/65 passed)
- [x] `pnpm build:solid && pnpm test:solid && pnpm --filter @stateref/connect-solid test:ssr` (DOM 8 files 48/48, SSR 3 files 6/6 passed)
- [x] `pnpm build:svelte && pnpm test:svelte && pnpm --filter @stateref/connect-svelte test:ssr` (DOM 9 files 56/56, SSR 3 files 6/6 passed)

### 완료 조건
- `T-CC-10`~`T-CC-15` 및 기존 Vue/Solid/Svelte 테스트·SSR 테스트가 모두 통과한다.
- 각 패키지의 `src/index.ts` 및 `src/runes.ts` 무변경 확인.

Files:
- `packages/connect-vue/src/sync.ts` (modified)
- `packages/connect-vue/src/tests/query-context.test.ts` (added)
- `packages/connect-vue/src/tests/query-context-ssr.test.ts` (added)
- `packages/connect-solid/src/sync.ts` (modified)
- `packages/connect-solid/src/tests/query-context.test.tsx` (added)
- `packages/connect-solid/src/tests/query-context.ssr.test.tsx` (added)
- `packages/connect-svelte/src/sync.ts` (modified)
- `packages/connect-svelte/src/tests/svelte/ContextProvider.svelte` (added)
- `packages/connect-svelte/src/tests/svelte/ContextConsumer.svelte` (added)
- `packages/connect-svelte/src/tests/svelte/ContextApp.svelte` (added)
- `packages/connect-svelte/src/tests/query-context.test.ts` (added)
- `packages/connect-svelte/src/tests/query-context.ssr.test.ts` (added)
- `docs/sync-query-hooks/client-context/DESIGN.md` (modified)
- `docs/sync-query-hooks/client-context/IMPLEMENT.md` (modified)

---

## Phase 3 — Lithent 커넥터 구현: done

Refs: U-CC-01, U-CC-02, U-CC-03, U-CC-07, R-CC-01, R-CC-02, R-CC-03, R-CC-04, R-CC-05, R-CC-06, R-CC-07, R-CC-08, R-CC-10, R-CC-11, DC-CC-01, DC-CC-03, DC-CC-05, DC-CC-09, DC-CC-10, DC-CC-11, T-CC-16, T-CC-17

### 진입 조건
- Phase 0에서 `DC-CC-09`가 확정되었고 Phase 2가 완료되었다.

### 구현 체크리스트
- [x] [`packages/connect-lithent/src/sync.ts`](../../../packages/connect-lithent/src/sync.ts)에 `SyncClientProvider`(+ `SyncClientProviderProps`), `withSyncClient`, `useSyncClient(): () => SyncClient`, `createSyncQuery` 1인자/2인자 오버로드를 구현했다(`lithent/helper` 없이 순수 `'lithent'` 코어 사용).
- [x] `packages/connect-lithent/package.json`(및 `scripts/connector-matrix.mjs` 셀)에서 최신 `lithent@1.27.1` 및 `lithent-concurrent@0.3.1` 기준 검증을 포함하고, `lithent@1.24.0` 하한 호환성 셀을 함께 유지했다(`U-CC-07`).
- [x] Lithent DOM·동적 마운트·`lithent-concurrent@0.3.1`·SSR 테스트(`T-CC-16`, `T-CC-17`)를 작성했다.

### 기준 테스트
- [x] `pnpm build:lithent && pnpm test:lithent && LITHENT_CORE=concurrent pnpm test:lithent && pnpm --filter @stateref/connect-lithent test:ssr && LITHENT_CORE=concurrent pnpm --filter @stateref/connect-lithent test:ssr` (base DOM 26/26, concurrent DOM 28/28, base/concurrent SSR 각 7/7 passed)
- [x] `node scripts/connector-matrix.mjs lithent` (`1.24.0` / `1.27.1` / `lithent-concurrent@0.3.1` DOM·SSR 6셀 전체 통과)

### 완료 조건
- `T-CC-16`, `T-CC-17` 및 기존 Lithent base/concurrent/SSR 테스트가 모두 통과한다.
- `packages/connect-lithent/src/index.ts`, `display-ref.ts` 무변경 확인.

Files:
- `packages/connect-lithent/src/sync.ts` (modified)
- `packages/connect-lithent/package.json` (modified)
- `packages/connect-lithent/src/tests/query-context.test.ts` (added)
- `packages/connect-lithent/src/tests/query-context.ssr.test.ts` (added)
- `scripts/connector-matrix.mjs` (modified)
- `pnpm-lock.yaml` (modified)
- `docs/sync-query-hooks/client-context/IMPLEMENT.md` (modified)

---

## Phase 4 — 테스트 강화 (Test Hardening): done

Refs: R-CC-03, R-CC-04, R-CC-07, R-CC-08, DC-CC-01, DC-CC-04, DC-CC-05, DC-CC-10, T-CC-18, T-CC-19, T-CC-20

### 진입 조건
- Phase 1~3 구현 및 단위 테스트가 모두 통과했다.

### 구현 체크리스트
- [x] 경계·부정 케이스 테스트(`T-CC-18`) 추가:
  - `observe` 없는 구버전 `SyncClient`를 Provider에 주입 시 `This sync client has no observe()` 오류 확인(6개 커넥터).
  - 2인자 호출에서 명시 `client`가 `null`/`undefined`일 때 오류, 잘못된 `options`일 때 `errorSource: 'source'` 표시 유지.
  - `useSyncClient()`/`getSyncClient()`로 꺼낸 `client`에서 `mutation`·`invalidate` 실행 검증.
- [x] Solid·Vue·Svelte·Lithent 멀티 번들 사본 간 Context 공유 및 프레임워크 간 심볼 비충돌 테스트(`T-CC-19`) 추가.
- [x] 독립 빌드 산출물 기반 멀티 번들 통합 검증(`T-CC-20`) 추가(`scripts/check-packaging.mjs`의 React·Lithent 빌드 산출물 이중 평가 Provider → Consumer SSR 검증).

### 기준 테스트
- [x] `pnpm test` + 전 커넥터 `test:ssr` + `LITHENT_CORE=concurrent` DOM/SSR 통과.
- [x] `T-CC-18`, `T-CC-19`, `T-CC-20` 전체 통과.

### 완료 조건
- 모든 경계·멀티 번들 테스트가 안정적으로 통과하고 flakiness가 없다.

Files:
- `packages/connect-react/src/tests/react/query-context.tsx` (modified)
- `packages/connect-preact/src/tests/preact/query-context.tsx` (modified)
- `packages/connect-vue/src/tests/query-context.test.ts` (modified)
- `packages/connect-solid/src/tests/query-context.test.tsx` (modified)
- `packages/connect-svelte/src/tests/query-context.test.ts` (modified)
- `packages/connect-lithent/src/tests/query-context.test.ts` (modified)
- `scripts/check-packaging.mjs` (modified)

---

## Phase 5 — 통합 검증, 문서 갱신 및 릴리스 게이트 (Integration Test): done

Refs: R-CC-01, R-CC-10, R-CC-11, R-CC-12, C-CC-01, C-CC-02, C-CC-03, C-CC-05, DC-CC-11, DC-CC-12, T-CC-21, T-CC-22, T-CC-23, T-CC-24, M-CC-01, M-CC-02, M-CC-03, M-CC-04, M-CC-05

### 진입 조건
- Phase 4 완료.

### 구현 체크리스트
- [x] [`scripts/check-packaging.mjs`](../../../scripts/check-packaging.mjs)에 6개 커넥터 `./sync`의 신규 export(Provider/Plugin/`provideSyncClient`/`setSyncClient`/`withSyncClient`/`useSyncClient`/`getSyncClient`) 및 1인자/2인자 오버로드 strict `node16` 소비자 타입 검사를 추가했다(`T-CC-22`).
- [x] 6개 커넥터 README(`packages/connect-*/README.md`), [`packages/sync/README.md`](../../../packages/sync/README.md), [`stateRefDocs/src/content/lithent-sync.ts`](../../../stateRefDocs/src/content/lithent-sync.ts) 및 `stateRefDocs/src/pages/` 영·한 14개 가이드에 Context 주입 기본 패턴, 명시 `client` override, SSR 요청별 주입, `useSyncClient()`/`getSyncClient()` 사용법을 반영했다(`T-CC-23`).
- [x] [`scripts/check-doc-examples.mjs`](../../../scripts/check-doc-examples.mjs) 및 [`scripts/lithent-doc-smoke.mjs`](../../../scripts/lithent-doc-smoke.mjs)가 갱신된 문서 예제를 실제 공개 진입점으로 검증하도록 갱신·실행했다.
- [x] Lithent `SyncClientProvider`에 `SyncClientProviderComponent` 오버로드 타입을 적용해 non-JSX `h(SyncClientProvider, { client }, ...)`와 TSX `<SyncClientProvider client={client}>` 모두 `strictFunctionTypes`에서 컴파일되도록 보강했다.
- [x] [MANUAL_TEST_CHECKLIST](./MANUAL_TEST_CHECKLIST.md)에 자동 검증 증거를 날짜·환경·commit과 함께 기록했다(사람 확인 체크박스는 별도 유지).

### 기준 테스트
- [x] `pnpm build` (전 패키지 빌드 및 declaration 생성 통과)
- [x] `pnpm check:packaging` (`T-CC-20`, `T-CC-22`, `lithent-doc-smoke`, `svelte-cjs-ssr-smoke` 전체 통과)
- [x] `node scripts/connector-matrix.mjs` (`T-CC-21`: 6개 커넥터 21개 셀 전체 통과 — React 18.3.1/19.3.0, Preact 10.24.1/10.29.8, Vue 3.2.47/3.5.10/3.5.43, Svelte 4.2.19/5.57.1 DOM·SSR, Solid 1.9.1/1.9.15 DOM·SSR, Lithent 1.24.0/1.27.1/concurrent 0.3.1 DOM·SSR)
- [x] `node scripts/check-doc-examples.mjs && pnpm build:docs` (`T-CC-23`: README 예제 31/31 컴파일 및 문서 사이트 빌드 통과)
- [ ] `pnpm gate` (`T-CC-24`): 본 VM이 Node `v22.23.5`만 탑재해 `.nvmrc`(Node `24.x`) 버전 가드에서 exit 2로 중단됨. 대신 `gate.mjs`의 개별 단계(`build`, 전 패키지/커넥터/예제 `tsc`/`vue-tsc`/`svelte-check`, `eslint`, `support-table`, `doc-examples`, `test`, `test:ssr`, 전 `*-bundle.mjs`, `check:packaging`, `bundle-size.mjs`)를 모두 직접 실행해 통과 확인. 단, 미수정 `packages/state-ref/bench/read-write.mjs`의 `1000 live index nodes` 항목은 VM/Node 22 환경에서 5.8 ms(목표 ≤ 5 ms) 기록 — Node 24 로컬 환경에서 `pnpm gate` 1회 실행 권장.
- [x] `git status --porcelain -uall`로 `C-CC-01`(`packages/state-ref`, `packages/sync/src`), `C-CC-02`(6개 커넥터 `src/index.ts`, `src/runes.ts`, `display-ref.ts`) 무변경 확인.

### 완료 조건
- `T-CC-01`~`T-CC-23` 전체 통과 및 `T-CC-24`의 Node 24 전용 가드 외 전 항목 통과.
- 상위 `docs/sync-query-hooks/REQUIREMENTS.md`의 `N-QH-05` 링크와 본 4종 문서의 상태·인계 블록이 최신 상태와 일치.

Files:
- `packages/connect-lithent/src/sync.ts` (modified)
- `packages/connect-vue/src/sync.ts` (modified)
- `packages/connect-react/src/tests/react/query-context.tsx` (modified)
- `packages/connect-preact/src/tests/preact/query-context.tsx` (modified)
- `packages/connect-vue/src/tests/query-context.test.ts` (modified)
- `packages/connect-svelte/src/tests/svelte/ContextConsumer.svelte` (modified)
- `packages/connect-svelte/src/tests/svelte/ContextApp.svelte` (modified)
- `packages/connect-svelte/src/tests/query-context.test.ts` (modified)
- `packages/connect-lithent/src/tests/query-context.test.ts` (modified)
- `packages/connect-lithent/src/tests/query-context.ssr.test.ts` (modified)
- `packages/sync/README.md` (modified)
- `packages/connect-react/README.md` (modified)
- `packages/connect-preact/README.md` (modified)
- `packages/connect-vue/README.md` (modified)
- `packages/connect-solid/README.md` (modified)
- `packages/connect-svelte/README.md` (modified)
- `packages/connect-lithent/README.md` (modified)
- `scripts/check-packaging.mjs` (modified)
- `scripts/client-context-e2e.mjs` (added)
- `scripts/lithent-doc-smoke.mjs` (modified)
- `stateRefDocs/src/content/lithent-sync.ts` (modified)
- `stateRefDocs/src/pages/SyncQuery.tsx` (modified)
- `stateRefDocs/src/pages/SyncQuery_ko.tsx` (modified)
- `stateRefDocs/src/pages/React.tsx` (modified)
- `stateRefDocs/src/pages/React_ko.tsx` (modified)
- `stateRefDocs/src/pages/Preact.tsx` (modified)
- `stateRefDocs/src/pages/Preact_ko.tsx` (modified)
- `stateRefDocs/src/pages/Vue.tsx` (modified)
- `stateRefDocs/src/pages/Vue_ko.tsx` (modified)
- `stateRefDocs/src/pages/Solid.tsx` (modified)
- `stateRefDocs/src/pages/Solid_ko.tsx` (modified)
- `stateRefDocs/src/pages/Svelte.tsx` (modified)
- `stateRefDocs/src/pages/Svelte_ko.tsx` (modified)
- `stateRefDocs/src/pages/Lithent.tsx` (modified)
- `stateRefDocs/src/pages/Lithent_ko.tsx` (modified)
- `docs/sync-query-hooks/client-context/REQUIREMENTS.md` (modified)
- `docs/sync-query-hooks/client-context/DESIGN.md` (modified)
- `docs/sync-query-hooks/client-context/IMPLEMENT.md` (modified)
- `docs/sync-query-hooks/client-context/MANUAL_TEST_CHECKLIST.md` (modified)

---

## Handoff

- **done**: Phase 0~5 구현·검증·문서화, `doc-driven-reviewer-v1` 최종 리뷰 반영(Critical 1 + Warning 5 + Suggestion 3), 그리고 실제 Chromium 브라우저 E2E(`node scripts/client-context-e2e.mjs`, `M-CC-01`~`M-CC-05` 14/14 시나리오 PASS — 6개 프레임워크 CSR·StrictMode·Lithent concurrent·중첩/override/standalone·6개 프레임워크 SSR 요청 격리 + 실제 브라우저 Hydration 경고 0·`stateRefDocs/dist` 14페이지 스모크)까지 모두 완료(2026-12-04).
- **next**: Node 24 환경에서 `pnpm gate` 1회 실행 및 `M-CC-05` 문서 가독성 사람 최종 확인 후 커밋.
- **blockers**: 본 VM에 Node 24 미설치(`v22.23.5` 환경)로 `scripts/gate.mjs`의 `.nvmrc` 버전 가드(`pnpm gate`) 직접 실행 불가(개별 게이트 단계, `connector-matrix` 21셀, `check:packaging`, `check-doc-examples`, `build:docs`, 실제 브라우저 E2E 14/14 모두 통과).
- **commit**: `b9a3eeb` (`main`, Phase 0~5 + 리뷰 반영 + 브라우저 E2E 스크립트는 미커밋 작업 트리에 있음).
