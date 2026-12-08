# REQUIREMENTS — SyncClient Context 주입 (Provider / provide / setContext)

- 작성일: 2026-12-03
- 후속(2026-12-08): [issue #30](https://github.com/superlucky84/state-ref/issues/30)의 Lithent `deferRender` 수정으로 `lithent` peer 하한이 `^1.27.1`로 올라가 `1.24.0` 하한 셀을 없앴다([sync-query-hooks DESIGN](../DESIGN.md) DC-QH-50). 아래 `1.24.0`을 적은 Phase 기록은 당시 결과로 둔다.
- 상태: Phase 0~5 구현 및 자동 검증 완료(2026-12-04). 최종 코드 리뷰 및 사람 수동 확인(`MANUAL_TEST_CHECKLIST.md`) 대기.
- 기준 commit: `b9a3eeb` (`main`)
- 상위 문서: [sync-query-hooks REQUIREMENTS](../REQUIREMENTS.md) (`N-QH-05`에서 후속 확장으로 승격)
- 연계: [DESIGN](./DESIGN.md), [IMPLEMENT](./IMPLEMENT.md), [MANUAL_TEST_CHECKLIST](./MANUAL_TEST_CHECKLIST.md)
- 문서 위치: `docs/sync-query-hooks/client-context/`. 관련 코드는 여섯 커넥터의 `./sync` 진입점(`packages/connect-{react,preact,vue,solid,svelte,lithent}/src/sync.ts`)과 테스트·패키징 검증(`scripts/check-packaging.mjs`, `scripts/connector-matrix.mjs`)·문서(`packages/connect-*/README.md`, `stateRefDocs/`)다.

---

## 1. 배경과 문제

현재 여섯 커넥터의 sync 관찰자 훅(`useSyncQuery`, `createSyncQuery`)은 첫 번째 필수 인자로 `SyncClient`를 받는다([`packages/connect-react/src/sync.ts`](../../../packages/connect-react/src/sync.ts#L14-L17) 등).

- 브라우저 SPA에서는 컴포넌트마다 `client` 모듈을 import해서 `useSyncQuery(client, options)`처럼 반복 전달해야 한다.
- 요청마다 `createSyncClient({ ssr: true })`를 생성하는 SSR 환경에서는 컴포넌트 트리 깊숙이 `client`를 props로 내려보내야(prop drilling) 한다.
- 컴포넌트 안에서 `client.mutation(...)`·`client.invalidate(...)`·`client.prefetch(...)`를 호출할 때도 동일하게 `client`를 따로 끌고 다녀야 한다.

상위 문서의 [N-QH-05](../REQUIREMENTS.md#L114)는 "TanStack의 `QueryClientProvider` 같은 context 주입. 필요하면 나중에 더한다"로 1차 범위 밖에 두었으며, 본 문서는 그 확장을 정의한다.

---

## 2. 사용자와 확정한 방향 (2026-12-03 대화)

- **U-CC-01** 기존 `(client, options)` 호출을 깨지 않고, `client`를 생략하는 1인자 오버로드(`useSyncQuery(options)` / `createSyncQuery(options)`)를 추가한다(후보 A).
- **U-CC-02** 주입·조회 API는 각 프레임워크의 관용적 네이밍과 패턴을 따른다(React/Preact/Solid는 `<SyncClientProvider>` + `useSyncClient`, Vue는 `provideSyncClient` + `SyncClientPlugin` + `useSyncClient`, Svelte는 `setSyncClient` + `getSyncClient`, Lithent는 런타임 검증 후 확정).
- **U-CC-03** 여섯 커넥터 전체를 하나의 공통 계약으로 설계하고, 구현은 React/Preact → Vue/Solid/Svelte → Lithent → 문서·통합 검증 단계로 나누어 진행한다.
- **U-CC-04** 멀티 번들(`state-ref/shared` 환경 등)에서 호스트 번들만 Provider를 감싸고 하위 독립 번들이 커넥터 사본을 별도로 번들링한 경우에도 같은 프레임워크 런타임 안에서는 Context가 자동으로 연결되게 한다(React/Preact/Solid는 `WeakMap` 기반 공유 레지스트리, Vue/Svelte는 `Symbol.for` 키).
- **U-CC-05** Vue는 앱 진입점·SSR용 `app.use(SyncClientPlugin, { client })`와 서브트리 격리·테스트용 `provideSyncClient(client)`를 둘 다 제공한다.
- **U-CC-06** 문서 기반(`doc-driven-designer-v1`)으로 진행하며, 기존 `docs/sync-query-hooks/` 하위의 `client-context/` 디렉토리로 그룹화한다.
- **U-CC-07** (2026-12-04 추가) Lithent는 최신 릴리스(`lithent@1.27.1`, `lithent-concurrent@0.3.1`) 기준으로 잘 동작하도록 검증·반영한다(기존 `^1.24.0` 호환성도 매트릭스에서 함께 유지). (2026-12-08 갱신: U-QH-18로 하한을 `^1.27.1`로 올려 `1.24.0` 셀은 유지하지 않는다.)

---

## 3. 요구사항

### 기능

- **R-CC-01 (하위 호환 오버로드)** 모든 커넥터의 `useSyncQuery` / `createSyncQuery`는 기존 `(client, options)` 호출을 100% 그대로 지원하고, `client`를 생략한 `(options)` 호출을 추가 지원한다. `options`가 객체·getter 함수(Vue/Solid/Lithent)·`Readable` store(Svelte)인 모든 형태에서 모호함 없이 타입 추론과 런타임 판별이 동작한다.
- **R-CC-02 (프레임워크별 Context 주입)** 각 커넥터의 `./sync` 진입점은 컴포넌트 트리(또는 앱 인스턴스) 스코프로 `SyncClient`를 주입하는 API를 제공한다:
  - React / Preact / Solid: `SyncClientProvider` 컴포넌트 (`client`, `children` props)
  - Vue: `provideSyncClient(client)` 컴포저블 + `SyncClientPlugin` (`app.use(SyncClientPlugin, { client })`)
  - Svelte: `setSyncClient(client)` 함수 (`setContext` 기반, Svelte 4·5 공용)
  - Lithent: `SyncClientProvider` 컴포넌트 (브라우저 CSR·동적 마운트·`lithent-concurrent`용) + `withSyncClient(client, render)` 동기 스코프 헬퍼 (SSR `renderToString` 및 첫 draw 동기 해결용) (`DC-CC-09`)
- **R-CC-03 (Context 조회 훅/함수)** 각 커넥터의 `./sync` 진입점은 주입된 `SyncClient`를 직접 꺼내는 API(`useSyncClient` / Svelte `getSyncClient`)를 제공한다. Lithent는 mounter가 `<SyncClientProvider>`보다 먼저 평가되는 특성 때문에 `useSyncClient(): () => SyncClient` 접근자 함수 형태로 제공한다(`connectLithent` 관례와 동일). 컴포넌트 내부에서 `client.mutation`, `client.invalidate`, `client.prefetch` 등을 prop drilling 없이 호출할 수 있어야 한다.
- **R-CC-04 (미주입 시 명확한 오류)** 상위 Context에 `SyncClient`가 없는 상태에서 `useSyncClient()`/`getSyncClient()` 또는 1인자 `useSyncQuery(options)`/`createSyncQuery(options)`를 호출하면, `null`/`undefined`를 조용히 반환하지 않고 해당 프레임워크의 주입 방법과 명시 전달 대안을 포함한 명확한 `Error`를 던진다.
- **R-CC-05 (명시 `client` 우선 및 중첩 스코프)**
  - 2인자 `(explicitClient, options)` 호출은 상위 Context 존재 여부와 무관하게 항상 `explicitClient`를 사용한다(상위 Provider가 없어도 동작, 있어도 `explicitClient`가 우선).
  - 중첩된 Provider / `provideSyncClient` / `setSyncClient` / `withSyncClient`는 하위 트리에 대해 바깥쪽 `SyncClient`를 덮어쓴다.
- **R-CC-06 (SSR 요청별 격리)** 모든 커넥터의 Context 주입은 컴포넌트 트리 또는 앱 인스턴스 스코프에 한정된다. 동시에 실행되는 두 SSR 요청이 서로 다른 `createSyncClient({ ssr: true })`를 주입해도 캐시와 관찰자 상태가 요청 간에 섞이지 않는다.
- **R-CC-07 (멀티 번들 Context 연속성)** 같은 UI 프레임워크 런타임을 공유하는 두 독립 번들에서 호스트 번들이 Provider/`provide`/`setContext`/`withSyncClient`로 `SyncClient`를 주입하고 하위 번들이 별도의 커넥터 사본으로 1인자 훅이나 `useSyncClient()`를 호출해도 동일한 `SyncClient`를 조회한다. 단, 서로 다른 프레임워크 커넥터끼리(예: React와 Preact가 같은 페이지에 공존)는 Context 키가 충돌하지 않는다.
- **R-CC-08 (기존 관찰자 계약 보존)** Context로 주입된 `client`를 사용하는 관찰자 훅은 기존 `R-QH-01`~`R-QH-26`(마운트 시 load, StrictMode/라우트 교체 해제 지연, 동적 key 전환, `keepPreviousData`, `controls`, `ssr: true` 무요청, `observe` 없는 구버전 client 거절, 마운트 중 다른 `client`로 변경 시 거절)을 동일하게 만족한다.
- **R-CC-09 (React/Preact Hooks 규칙 준수)** React와 Preact의 `useSyncQuery`는 명시 `client` 전달 여부와 무관하게 훅 호출 순서가 일정해야 한다(조건부 `useContext` 호출 금지).
- **R-CC-10 (무-JSX 순수 TypeScript 빌드 유지)** 모든 커넥터의 `./sync` 진입점은 기존 Vite 라이브러리 빌드(`vite.sync.config.js`, JSX 플러그인 및 `.svelte` 컴파일 없이 순수 `.ts` → ESM + `.d.ts`)로 빌드되고, `pnpm check:packaging`의 strict `node16` 소비자 타입 검사를 통과한다.
- **R-CC-11 (Lithent 최신 통합)** Lithent의 Context 주입·조회 API가 `lithent@1.27.1`(latest) 및 `lithent@1.24.0`(하한) 기본 빌드(2026-12-08 현행: 하한 `1.27.1`·latest `1.28.0`, DC-QH-50), `lithent-concurrent@0.3.1`(latest) 알리아스 빌드, `lithent/ssr` 서버 렌더에서 모두 동작한다.
- **R-CC-12 (문서 및 예제 갱신)** 여섯 커넥터의 README와 `stateRefDocs/` 영·한 가이드에 Provider/Context 기반 기본 사용법과 명시 `client` override 패턴을 안내하고, 문서 예제가 자동 검증(`scripts/check-doc-examples.mjs`, `scripts/lithent-doc-smoke.mjs`)을 통과한다.

### 제약

- **C-CC-01** `packages/state-ref` 코어와 `packages/sync` 코어는 수정하지 않는다. 모든 구현은 `packages/connect-*/src/sync.ts`(및 필요 시 커넥터 내부 보조 모듈·`vite.sync.config.js` external 목록)에 국한한다.
- **C-CC-02** 기존 기본 커넥터(`connectReact(View)`, `connectPreact(View)`, `connectVue(View)`, `connectSolid(View)`, `connectSvelte(View)`, `connectSvelteRunes`, `connectLithent(View)`)의 소스와 공개 동작을 바꾸지 않는다.
- **C-CC-03** `@stateref/sync`는 UI 프레임워크를 import하지 않는다는 기존 제약(`C-QH-04`)을 유지한다.
- **C-CC-04** 모듈 전역 싱글톤 기본 client(`setDefaultSyncClient` 등)는 추가하지 않는다(SSR 요청 간 누출 위험 방지).
- **C-CC-05** 기존 테스트 전체, `scripts/connector-matrix.mjs`, `pnpm check:packaging`, `pnpm gate`가 통과한다.

### 전제

- **A-CC-01** React 18/19, Preact 10, Vue 3.2+, Solid 1.9+, Svelte 4/5 모두 컴포넌트 트리 스코프 Context API(`createContext`/`useContext`, `provide`/`inject`/`app.provide`, `setContext`/`getContext`)를 peerDependencies 범위 내에서 기본 제공한다.
- **A-CC-02** 멀티 번들 환경에서 React/Preact/Solid 컴포넌트가 한 트리 안에서 함께 렌더되려면 호스트와 위젯이 동일한 프레임워크 런타임 인스턴스(따라서 동일한 `createContext` 함수 참조)를 공유한다는 전제가 이미 필요하다(프레임워크 자체가 중복 인스턴스에서 훅 호출을 허용하지 않음).
- **A-CC-03** (Phase 0 실측 완료, 2026-12-04) `lithent@1.24.0`·`1.27.1`과 `lithent-concurrent@0.1.3`·`0.3.1` 모두 코어 `'lithent'`에서 `h`, `Fragment`, `mount`, `getComponentKey`, `getComponentSubInfo`, `mountCallback`, `mountReadyCallback`, `updateCallback`, `useRenew`를 동일하게 export한다. `lithent/helper`의 `createContext`/`createLContext`는 `mountReadyCallback` 시점에만 Provider를 탐색하고 `lithent/ssr`의 `renderToString`은 `mountReadyCallback`을 실행하지 않는다.
- **A-CC-04** (Phase 0 완료, 2026-12-04) `pnpm install --frozen-lockfile && pnpm build:core && pnpm build:sync` 및 기준선 테스트(`test:sync` 372/372, `test:lithent` 22/22) 통과를 확인했다.

---

## 4. 범위 밖

- **N-CC-01** 전역 싱글톤 기본 client(`setDefaultSyncClient` 등). SSR 격리 원칙에 어긋나므로 제외한다.
- **N-CC-02** `useSyncMutation` / `useSyncInfiniteQuery` 훅 신설. 이번 범위에서는 `useSyncClient()`/`getSyncClient()`로 기존 `client.mutation`·`client.infiniteQuery` 접근 경로만 제공한다.
- **N-CC-03** Svelte runes(`@stateref/connect-svelte/runes`)용 sync 진입점(상위 `N-QH-07` 유지).
- **N-CC-04** Provider의 `client` prop을 마운트 도중 동적으로 교체할 때 기존 observer를 자동 재바인딩하는 기능. 기존 가드(`This query observer is bound to another client.`)를 유지하며, 동적 교체가 필요하면 컴포넌트에 `key`를 부여해 리마운트하도록 안내한다.
- **N-CC-05** `examples/` 별빛 정비소 데모 전면 재작성. 기존 데모와 E2E를 깨지 않으며, 필요 시 Context 사용 검증은 전용 테스트·문서 예제로 수행한다.

---

## 5. 수용 기준

- `R-CC-01`~`R-CC-12`가 [IMPLEMENT](./IMPLEMENT.md)의 테스트 ID(`T-CC-01`~`T-CC-24`)와 연결되어 모두 통과한다.
- `C-CC-01`~`C-CC-02`가 `git diff --name-only`로 확인된다(`packages/state-ref`, `packages/sync/src`, 각 커넥터의 `src/index.ts`·`src/runes.ts`·`display-ref.ts` 무변경).
- `pnpm build`, `pnpm test`, `pnpm check:packaging`, `scripts/connector-matrix.mjs`, `pnpm gate`가 모두 통과한다.
- 멀티 번들 시뮬레이션(독립 모듈/번들 사본 간 Provider → Consumer 연결 및 프레임워크 간 비충돌)이 자동 테스트로 검증된다.
- [MANUAL_TEST_CHECKLIST](./MANUAL_TEST_CHECKLIST.md)의 자동 판정 항목과 사람 확인 항목이 구분되어 기록된다.
