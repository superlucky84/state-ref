# MANUAL_TEST_CHECKLIST — SyncClient Context 주입 (Provider / provide / setContext)

- 작성일: 2026-12-03
- 상태: 자동 검증 완료(2026-12-04), 사람 수동 확인(`M-CC-01`~`M-CC-05`) 미수행.
- 기준 commit: `b9a3eeb` (`main`)
- 상위 문서: [sync-query-hooks MANUAL_TEST_CHECKLIST](../MANUAL_TEST_CHECKLIST.md)
- 연계: [REQUIREMENTS](./REQUIREMENTS.md), [DESIGN](./DESIGN.md), [IMPLEMENT](./IMPLEMENT.md)

릴리스 전 수동·체험 확인 기준과 통과/실패 판정 기준을 기록한다. 각 수행에는 날짜, 브라우저/환경, 결과, commit과 근거를 남기며, 자동 테스트 결과를 사람이 직접 확인한 것으로 대체 표시하지 않는다.

---

## M-CC-01 — React / Preact Provider 기반 기본 사용감과 오류 안내

- **대상**: `@stateref/connect-react/sync`, `@stateref/connect-preact/sync`
- **확인 절차**:
  - [ ] 앱 루트를 `<SyncClientProvider client={client}>`로 한 번 감싸고, 하위 컴포넌트에서 `client` import 없이 `useSyncQuery(accountOptions(id))`와 `useSyncClient()`를 호출해 정상 조회·무효화·mutation이 동작한다.
  - [ ] `<SyncClientProvider>`를 의도적으로 빼고 1인자 `useSyncQuery(accountOptions(id))` 또는 `useSyncClient()`를 호출했을 때, 오류 메시지만 보고 `<SyncClientProvider>`로 감싸거나 2인자 `(client, options)`로 넘기는 해결 방법을 바로 이해할 수 있다.
  - [ ] StrictMode가 켜진 개발 서버에서 마운트 READ 1회·취소 0·콘솔 경고 0을 유지한다.
- **통과 기준**: 위 3개 항목 모두 정상 동작 및 콘솔 경고 0. 실패 조건: `null`/`undefined` 조용한 실패, 모호한 오류 문구, StrictMode 이중 요청 또는 Hooks 경고 발생.

---

## M-CC-02 — Vue / Solid / Svelte / Lithent 프레임워크 관용 사용성

- **대상**: `@stateref/connect-vue/sync`, `@stateref/connect-solid/sync`, `@stateref/connect-svelte/sync`, `@stateref/connect-lithent/sync`
- **확인 절차**:
  - [ ] Vue: `app.use(SyncClientPlugin, { client })`와 컴포넌트 `provideSyncClient(client)` 두 방식 모두 `useSyncQuery(options)` / `useSyncClient()`에서 자연스럽게 동작한다.
  - [ ] Solid: `<SyncClientProvider client={client}>` 하위에서 `createSyncQuery(() => accountOptions(id()))`가 reactive key 전환과 함께 정상 동작한다.
  - [ ] Svelte: 부모 컴포넌트의 `setSyncClient(client)` 이후 하위 컴포넌트에서 `createSyncQuery(options)` / `getSyncClient()`가 Svelte 4·5 모두에서 동작한다.
  - [ ] Lithent: `DC-CC-09`에서 확정된 Context 주입 방식이 기본 빌드와 `lithent-concurrent` 빌드에서 모두 동작한다.
- **통과 기준**: 4개 프레임워크에서 각 관용 API로 `client` prop drilling 없이 조회·key 전환·명령 호출이 동작한다.

---

## M-CC-03 — 중첩 스코프와 명시 `client` override

- **대상**: 여섯 커넥터 공통
- **확인 절차**:
  - [ ] 상위 Provider(`clientA`) 아래에 중첩 Provider(`clientB`)를 둔 화면에서 안쪽 컴포넌트가 `clientB` 캐시를 사용하고 바깥쪽 `clientA` 캐시와 데이터가 섞이지 않는다.
  - [ ] Provider(`clientA`) 아래에서 `useSyncQuery(clientB, options)`(또는 `createSyncQuery(clientB, options)`)로 명시 전달한 컴포넌트가 `clientB`를 사용한다.
  - [ ] Provider 없이 기존 2인자 `useSyncQuery(client, options)` 코드가 수정 없이 그대로 동작한다.
- **통과 기준**: 격리와 하위 호환 모두 깨짐 없음.

---

## M-CC-04 — SSR 요청별 격리 및 Hydration 일치

- **대상**: React, Preact, Vue(`createSSRApp` + `SyncClientPlugin`), Solid, Svelte, Lithent SSR
- **확인 절차**:
  - [ ] 서로 다른 `createSyncClient({ ssr: true })`에 다른 데이터를 미리 채워 두 요청을 연속/병렬 렌더할 때, 각 HTML 응답에 자기 요청의 데이터만 들어가고 렌더 중 READ가 0회다.
  - [ ] 클라이언트 hydration 시 hydration mismatch 경고가 없다.
- **통과 기준**: 요청 간 데이터 누출 0, 서버 렌더 중 READ 0, hydration 경고 0.

---

## M-CC-05 — 영·한 문서 사이트와 README의 예제 가독성 (사람 확인)

- **대상**: `packages/connect-*/README.md`, `stateRefDocs/` 영·한 가이드 페이지
- **확인 절차**:
  - [ ] 로컬 문서 사이트(`pnpm dev:docs` 또는 `pnpm build:docs`)에서 React/Preact/Vue/Solid/Svelte/Lithent sync 가이드의 첫 예제가 Context 주입 방식으로 간결하게 읽히는지 확인한다.
  - [ ] 기존 명시 `client` 전달(`useSyncQuery(client, options)`), `useSyncClient()`/`getSyncClient()`, SSR 요청별 주입, 멀티 번들(`state-ref/shared`) 안내가 서로 모순되지 않고 쉽게 찾을 수 있는지 확인한다.
- **통과 기준**: 초심자가 "컴포넌트마다 `client`를 끌고 다녀야 한다"는 오해 없이 앱 루트 1회 주입 패턴을 첫 화면에서 바로 파악할 수 있다.

---

## 자동 검증 실행 기록 (사람 수동 확인 아님)

> 아래 기록은 자동 테스트·빌드·패키징·매트릭스 실행 결과이며, 위 `M-CC-01`~`M-CC-05` 체크박스를 대체하지 않는다.

- **일시**: 2026-12-04
- **기준 commit**: `b9a3eeb` (`main`, 미커밋 작업 트리)
- **환경**: Linux VM, Node `v22.23.5`, pnpm `9.12.3`
- **실행 결과**:
  - `pnpm build`: PASS (전 패키지 빌드 및 `.d.ts`/`.d.cts` 생성)
  - `pnpm test` + 전 커넥터 `test:ssr` + `LITHENT_CORE=concurrent` DOM/SSR: PASS
  - `pnpm check:packaging`: PASS (`T-CC-20` React·Lithent 빌드 산출물 멀티 번들 SSR, `T-CC-22` 6개 커넥터 ESM export 및 strict `node16` 소비자 타입, `lithent-doc-smoke`, `svelte-cjs-ssr-smoke`)
  - `node scripts/connector-matrix.mjs`: PASS (6개 커넥터 21개 셀 전체 통과 — React 18.3.1/19.3.0, Preact 10.24.1/10.29.8, Vue 3.2.47/3.5.10/3.5.43, Svelte 4.2.19/5.57.1 DOM·SSR, Solid 1.9.1/1.9.15 DOM·SSR, Lithent 1.24.0/1.27.1/concurrent 0.3.1 DOM·SSR)
  - `node scripts/check-doc-examples.mjs` & `pnpm build:docs`: PASS (31/31 코드 블록 컴파일, 문서 사이트 프로덕션 빌드 통과)
  - `pnpm exec eslint packages/*/src examples/*/src --ext .ts,.tsx`, `pnpm types:examples`, `node scripts/check-support-table.mjs`, 전 패키지 `tsc --noEmit`, 전 `*-bundle.mjs`, `bundle-size.mjs`: PASS
  - 미실행/주의: 본 VM에 Node 24가 없어 `pnpm gate`의 `.nvmrc`(Node 24) 버전 가드는 직접 통과하지 못함; 미수정 `packages/state-ref/bench/read-write.mjs`는 VM/Node 22에서 `1000 live index nodes`가 5.8 ms(목표 ≤ 5 ms) 기록. Node 24 로컬 환경에서 `pnpm gate` 1회 실행 필요.

---

## 실제 브라우저 E2E 실행 기록 (Playwright / Chromium)

> 실제 헤드리스 Chrome(`/usr/bin/google-chrome`, Playwright `1.63.0`)에서 빌드된 6개 커넥터 `dist/`와 `stateRefDocs/dist`를 대상으로 자동화 가능한 브라우저 동작(`M-CC-01`~`M-CC-04` 전체 및 `M-CC-05` 렌더링/오류 스모크)을 검증한 기록이다. `M-CC-05`의 문서 가독성(초심자 이해도) 등 주관적 체험 판정은 위 체크박스의 사람 확인 영역으로 남겨 둔다.

- **일시**: 2026-12-04
- **기준 commit**: `b9a3eeb` (`main`, 미커밋 작업 트리)
- **실행 명령**: `node scripts/client-context-e2e.mjs`
- **결과**: **14/14 시나리오 PASS**
  - `M-CC-01 + M-CC-03` **React 19 StrictMode (dev)**: `<SyncClientProvider>` + 1인자 `useSyncQuery` 마운트 READ=1 / abort=0, `useSyncClient()` mutation·invalidate·key 전환, 중첩 Provider·명시 override·Provider 없는 2인자, 미주입 오류 문구, 콘솔 경고 0 — PASS
  - `M-CC-01 + M-CC-03` **Preact 10**: `<SyncClientProvider>` + 1인자 `useSyncQuery`·`useSyncClient()` mutation·invalidate·key 전환·중첩·명시 override·2인자·미주입 오류, 콘솔 경고 0 — PASS
  - `M-CC-02 + M-CC-03` **Vue 3**: `app.use(SyncClientPlugin, { client })` 및 `provideSyncClient(client)` 두 방식 모두 1인자 `useSyncQuery` getter key 전환·`useSyncClient()` mutation·중첩·명시 override·2인자·미주입 오류 — PASS
  - `M-CC-02 + M-CC-03` **Solid 1.9**: `<SyncClientProvider>` + 1인자 `createSyncQuery` accessor signal key 전환·`useSyncClient()` mutation·중첩·명시 override·2인자·미주입 오류, 콘솔 경고 0 — PASS
  - `M-CC-02 + M-CC-03` **Svelte 5**: `setSyncClient(client)` + 1인자 `createSyncQuery` `Readable` store key 전환·`getSyncClient()` mutation·중첩·명시 override·2인자·미주입 오류, 콘솔 경고 0 — PASS
  - `M-CC-02 + M-CC-03` **Lithent base (`1.27.1`) & concurrent (`0.3.1`)**: `<SyncClientProvider>` 동적 마운트·key 전환·이벤트 핸들러 내 `useSyncClient()` mutation·중첩·명시 override·2인자·미주입 오류, 콘솔 경고 0 — 두 모드 모두 PASS
  - `M-CC-04` **6개 프레임워크 SSR + 실제 브라우저 Hydration** (React, Preact, Vue, Solid, Svelte, Lithent): 요청별 `createSyncClient({ ssr: true })` 병렬 요청(`req=A`/`req=B`) 데이터 격리, 서버 렌더 READ 0회, 브라우저 hydration 후 값 일치·추가 READ 0회·`pageerror`/`console.error`/`console.warn` 0건 — 6/6 PASS
  - `M-CC-05` **문서 사이트 브라우저 스모크** (`stateRefDocs/dist`): 영·한 14개 가이드 페이지(`sync-query`, `react`, `preact`, `vue`, `solid`, `svelte`, `lithent`) 실제 렌더링, Context API 예제 텍스트 노출 확인, 콘솔 오류 0 — PASS (주관적 가독성 평가는 사람 최종 확인)
