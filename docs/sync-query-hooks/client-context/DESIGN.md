# DESIGN — SyncClient Context 주입 (Provider / provide / setContext)

- 작성일: 2026-12-03
- 후속(2026-12-08): [issue #30](https://github.com/superlucky84/state-ref/issues/30)의 Lithent `deferRender` 수정으로 `lithent` peer 하한이 `^1.27.1`로 올라가 `1.24.0` 하한 셀을 없앴다([sync-query-hooks DESIGN](../DESIGN.md) DC-QH-50). 아래 `1.24.0`을 적은 Phase 기록은 당시 결과로 둔다.
- 상태: Phase 0~5 구현 및 자동 검증 완료(2026-12-04). 모든 결정(`DC-CC-01`~`12`) 구현 반영 완료.
- 기준 commit: `b9a3eeb` (`main`)
- 상위 문서: [sync-query-hooks DESIGN](../DESIGN.md)
- 연계: [REQUIREMENTS](./REQUIREMENTS.md), [IMPLEMENT](./IMPLEMENT.md), [MANUAL_TEST_CHECKLIST](./MANUAL_TEST_CHECKLIST.md)

---

## 1. 아키텍처 개요

모든 변경은 각 커넥터 패키지의 `./sync` 진입점(`packages/connect-*/src/sync.ts`) 안에 국한된다(`C-CC-01`, `C-CC-02`). `@stateref/sync`와 `state-ref` 코어는 수정하지 않는다.

```text
  [앱 루트 / SSR 요청 스코프]
    React/Preact/Solid: <SyncClientProvider client={client}>
    Vue:                app.use(SyncClientPlugin, { client })  또는  provideSyncClient(client)
    Svelte:             setSyncClient(client)
    Lithent:            <SyncClientProvider client={client}> (CSR) / withSyncClient(client, () => ...) (SSR)
          │
          ▼  (컴포넌트 트리 스코프 Context — 프레임워크별 키/WeakMap 레지스트리)
  [하위 컴포넌트]
    ├─ useSyncQuery(options) / createSyncQuery(options)   → Context에서 client 획득
    ├─ useSyncQuery(client, options) / createSyncQuery(client, options) → 명시 client 우선
    └─ useSyncClient() / getSyncClient()                  → mutation / invalidate / prefetch 용 직접 조회
```

### 현재 커넥터별 빌드·런타임 기준선 (코드 확인 완료)

| 패키지 | 진입점 파일 | 현재 externals (`vite.sync.config.js`) | peerDependencies |
|---|---|---|---|
| `@stateref/connect-react` | [`packages/connect-react/src/sync.ts`](../../../packages/connect-react/src/sync.ts) | `state-ref`, `react`, `react-dom`, `@stateref/sync` | `react: ^18.0.0 \|\| ^19.0.0` |
| `@stateref/connect-preact` | [`packages/connect-preact/src/sync.ts`](../../../packages/connect-preact/src/sync.ts) | `state-ref`, `preact`, `preact/hooks`, `@stateref/sync` | `preact: ^10.0.0` |
| `@stateref/connect-vue` | [`packages/connect-vue/src/sync.ts`](../../../packages/connect-vue/src/sync.ts) | `state-ref`, `vue`, `@stateref/sync` | `vue: ^3.2.0` |
| `@stateref/connect-solid` | [`packages/connect-solid/src/sync.ts`](../../../packages/connect-solid/src/sync.ts) | `state-ref`, `solid-js`, `solid-js/web`, `@stateref/sync` | `solid-js: ^1.9.1` |
| `@stateref/connect-svelte` | [`packages/connect-svelte/src/sync.ts`](../../../packages/connect-svelte/src/sync.ts) | `state-ref`, `svelte`, `svelte/store`, `@stateref/sync` | `svelte: ^4.0.0 \|\| ^5.0.0` |
| `@stateref/connect-lithent` | [`packages/connect-lithent/src/sync.ts`](../../../packages/connect-lithent/src/sync.ts) | `lithent`, `state-ref`, `@stateref/sync` | `lithent: ^1.24.0` (2026-12-08부터 `^1.27.1`, DC-QH-50) |

---

## 2. 결정 체크리스트

- [x] **DC-CC-01 — 오버로드 시그니처와 런타임 판별 (확정, U-CC-01)**
  - **결정**: 기존 `(client, options)`를 유지하고 1인자 `(options)` 오버로드를 추가한다.
  - **근거**: 100% 하위 호환(minor 릴리스 가능)이며, 1인자 vs 2인자 판별이 `arguments.length >= 2`로 완벽히 결정된다. `options`가 일반 객체(React/Preact/Vue/Solid/Svelte/Lithent), getter 함수(Vue/Solid/Lithent), `Readable` store(Svelte) 중 어떤 형태여도 런타임 휴리스틱이나 타입 충돌이 없다.
  - **세부 규칙**:
    - `arguments.length >= 2`: 첫 번째 인자를 명시 `client`, 두 번째 인자를 `options`로 취급한다. 명시 `client`가 nullish(`null`/`undefined`)이면 `DC-CC-03` 오류를 던진다. 두 번째 인자(`options`)가 `undefined` 등 잘못된 값이면 기존 `client.observe(options)`의 오류 표시 계약(`R-QH-15`)에 위임한다.
    - `arguments.length < 2`: 첫 번째 인자를 `options`로 취급하고 Context에서 `client`를 조회한다. Context에 `client`가 없으면 `DC-CC-03` 오류를 던진다.
  - **검증**: `T-CC-01`, `T-CC-02`, `T-CC-07`, `T-CC-10`, `T-CC-12`, `T-CC-14`, `T-CC-22`.

- [x] **DC-CC-02 — React/Preact의 무조건 `useContext` 호출 (확정, R-CC-09)**
  - **결정**: React·Preact의 `useSyncQuery`는 명시 `client` 전달 여부와 무관하게 함수 최상단에서 `const contextClient = useContext(SyncClientContext);`를 무조건 호출한다.
  - **근거**: Rules of Hooks를 위반하지 않고, 동일한 컴포넌트가 렌더 사이에 조건부로 명시/암묵 호출을 오가더라도 훅 호출 순서가 깨지지 않는다(물론 다른 `client` 인스턴스로 바뀌면 기존 `This query observer is bound to another client.` 가드가 일관되게 발동한다).
  - **검증**: `T-CC-03`, `T-CC-06`, `T-CC-18`.

- [x] **DC-CC-03 — 미주입 시 오류 메시지 규격 (확정, R-CC-04)**
  - **결정**: Context에 `SyncClient`가 없을 때 `useSyncClient()`/`getSyncClient()`와 1인자 `useSyncQuery(options)`/`createSyncQuery(options)`는 동일한 안내 문구로 `Error`를 던진다.
  - **커넥터별 문구**:
    - React / Preact: `'No SyncClient found in context. Wrap your app in <SyncClientProvider client={client}> or pass a client to useSyncQuery(client, options).'`
    - Solid: `'No SyncClient found in context. Wrap your app in <SyncClientProvider client={client}> or pass a client to createSyncQuery(client, options).'`
    - Vue: `'No SyncClient found in Vue context. Call provideSyncClient(client), install SyncClientPlugin with app.use(SyncClientPlugin, { client }), or pass a client to useSyncQuery(client, options).'`
    - Svelte: `'No SyncClient found in Svelte context. Call setSyncClient(client) in a parent component or pass a client to createSyncQuery(client, options).'`
    - Lithent: `'No SyncClient found in Lithent context. Wrap your tree in <SyncClientProvider client={client}> (or use withSyncClient(client, () => ...) for SSR), or pass a client to createSyncQuery(client, options).'`
  - **근거**: 사용자가 어떤 진입점을 호출했는지와 관계없이 해결 방법(Provider/provide/setContext 또는 명시 전달)을 즉시 알 수 있다.
  - **검증**: `T-CC-01`, `T-CC-07`, `T-CC-10`, `T-CC-12`, `T-CC-14`, `T-CC-16`.

- [x] **DC-CC-04 — 멀티 번들 Context 공유 레지스트리 (확정, U-CC-04, R-CC-07)**
  - **결정**:
    - **React / Preact / Solid**: 커넥터별 고유 `Symbol.for(...)` 키 아래 `globalThis`에 `WeakMap<object, Context>`를 보관하고, 각 프레임워크의 `createContext` 함수 참조를 키로 `Context` 인스턴스를 캐싱한다.
      - React: `Symbol.for('@stateref/connect-react/sync-client-context')`
      - Preact: `Symbol.for('@stateref/connect-preact/sync-client-context')`
      - Solid: `Symbol.for('@stateref/connect-solid/sync-client-context')`
    - **Vue / Svelte / Lithent**: 커넥터별 고유 `Symbol.for(...)` 키를 사용한다.
      - Vue: `Symbol.for('@stateref/connect-vue/sync-client') as InjectionKey<SyncClient>`
      - Svelte: `Symbol.for('@stateref/connect-svelte/sync-client')`
      - Lithent: `Symbol.for('@stateref/connect-lithent/sync-client-provider')` (Provider WDom `compProps` 표지) 및 `Symbol.for('@stateref/connect-lithent/sync-client-stack')` (`globalThis` 동기 렌더 스택)
  - **근거**:
    - 호스트 번들이 Provider를 감싸고 독립 빌드된 위젯 번들이 별도의 커넥터 사본으로 1인자 훅을 호출해도, 같은 프레임워크 런타임(`createContext` 동일 참조)이라면 동일한 Context 객체를 바라본다.
    - `WeakMap` 키가 프레임워크의 `createContext` 함수 자체이므로, 다른 프레임워크 인스턴스나 테스트 환경의 `vi.resetModules()`에서 서로 오염되지 않고 이전 인스턴스는 GC로 수거된다.
    - 커넥터별 심볼 네임스페이스를 분리해 한 페이지에 React와 Preact 등 복수 프레임워크 아일랜드가 공존해도 충돌하지 않는다.
    - Context 객체는 키(식별자)일 뿐 실제 `client` 값은 컴포넌트 트리(요청) 스코프가 소유하므로 SSR 요청 격리를 해치지 않는다.
  - **검증**: `T-CC-05`, `T-CC-09`, `T-CC-19`, `T-CC-20`.

- [x] **DC-CC-05 — 명시 `client` 우선·중첩 스코프·동적 `client` 교체 계약 (확정, R-CC-05, N-CC-04)**
  - **결정**:
    - 2인자 `(explicitClient, options)` 호출은 상위 Context를 무시하고 `explicitClient`를 사용한다.
    - 중첩 Provider / `provideSyncClient` / `setSyncClient` / `withSyncClient`는 해당 서브트리의 `client`를 덮어쓴다.
    - 마운트된 React/Preact 컴포넌트의 해석된 `client`가 렌더 도중 다른 인스턴스로 바뀌면 기존 가드(`This query observer is bound to another client.`)를 유지한다.
  - **근거**: `state-ref` sync의 다중 client 격리 테스트/데모(예: 둘째 client 열기)와 기존 observer 바인딩 불변식을 그대로 지킨다.
  - **검증**: `T-CC-02`, `T-CC-03`, `T-CC-18`.

- [x] **DC-CC-06 — Vue 이중 주입 API (`provideSyncClient` + `SyncClientPlugin`) (확정, U-CC-05, R-CC-02)**
  - **결정**: `@stateref/connect-vue/sync`는 아래 두 주입 경로와 `useSyncClient()`를 모두 export한다:
    - `provideSyncClient(client: SyncClient): void` — `provide(SYNC_CLIENT_KEY, client)` 호출.
    - `SyncClientPlugin`: `{ install(app: App, options?: SyncClientPluginOptions): void }` (`SyncClientPluginOptions = Readonly<{ client: SyncClient }>`). `options?.client`가 없으면 즉시 명확한 `Error`를 던지고, 있으면 `app.provide(SYNC_CLIENT_KEY, options.client)`를 호출한다.
    - `useSyncClient(): SyncClient` — `inject(SYNC_CLIENT_KEY)` 호출, 미주입 시 `DC-CC-03` 오류.
  - **근거**: Vue 3 SPA/SSR 진입점(`createApp`/`createSSRApp`)의 `app.use(...)` 관례와 컴포넌트 `setup()` 서브트리 격리/테스트 관례를 모두 10줄 이내의 최소 표면으로 충족한다.
  - **검증**: `T-CC-10`, `T-CC-11`.

- [x] **DC-CC-07 — Solid 무-JSX `SyncClientProvider`와 getter 기반 props 전달 (확정, R-CC-02, R-CC-10)**
  - **결정**: `SyncClientProvider`는 `createComponent(SyncClientContext.Provider, { get value() { return props.client; }, get children() { return props.children; } })`로 구현한다.
  - **근거**: Solid에서 props를 구조 분해하면 children 평가 시점과 반응성이 깨지며, `createComponent`를 쓰면 JSX 변환기 없이 순수 `.ts` 라이브러리 빌드로 클라이언트·SSR(`solid-js/web`) 모두 정상 동작한다.
  - **검증**: `T-CC-12`, `T-CC-13`.

- [x] **DC-CC-08 — Svelte 순수 `.ts` `setSyncClient` / `getSyncClient` (확정, R-CC-02, R-CC-10)**
  - **결정**: `@stateref/connect-svelte/sync`는 `.svelte` 컴포넌트 없이 `setSyncClient(client: SyncClient): void`와 `getSyncClient(): SyncClient`를 export한다.
  - **근거**: Svelte 4와 Svelte 5의 컴포넌트 빌드 포맷 차이(`.svelte` 패키징 이슈)를 피하면서 `svelte`의 표준 `setContext`/`getContext`를 클라이언트·SSR 양쪽에서 100% 동일하게 지원한다.
  - **검증**: `T-CC-14`, `T-CC-15`.

- [x] **DC-CC-09 — Lithent Context 주입 API 및 최신 `lithent@1.27.1` / `lithent-concurrent@0.3.1` 호환성 (확정, Phase 0 실측 2026-12-04, U-CC-07)**
  - **실측 근거**:
    - `lithent@1.27.1`·`lithent@1.24.0`과 `lithent-concurrent@0.3.1`·`0.1.3` 모두 코어 `'lithent'`에서 `h`, `Fragment`, `mount`, `getComponentKey`, `getComponentSubInfo`, `mountCallback`, `mountReadyCallback`, `updateCallback`, `useRenew`를 동일하게 export한다(`lithent/helper` 의존 불필요, `vite.sync.config.js` externals 변경 없음).
    - Lithent의 `h(Provider, props, h(Child, {}))`는 JS 평가 순서상 `Child`의 mounter를 `Provider`보다 먼저 실행하며, 동적 마운트(`diff.ts`)에서도 `newWDom.resolve()` 뒤에 `getParent`가 연결된다. 반면 `mountReadyCallback`은 base(`render.ts:633`)와 concurrent(`render.ts:104, 798`) 모두 `compKeyRef.value = compKey`를 설정한 상태에서 DOM 마운트 및 `mountCallback` 직전에 실행된다.
    - `lithent/ssr`의 `renderToString(wDom)`은 이미 평가된 `wDom`을 문자열화하며 `mountReadyCallback`을 호출하지 않는다.
  - **결정**:
    - **`SyncClientProvider`** (`SyncClientProviderComponent`): `props[SYNC_CLIENT_PROVIDER_SYMBOL] = props.client`를 WDom `compProps`에 기록하고 `h(Fragment, {}, ...children)`을 반환한다. 브라우저 CSR의 일반 JSX children과 동적 마운트(`{show && <Child />}`), 중첩 Provider를 `mountReadyCallback`의 `getParent()` 상향 탐색으로 해결한다. Lithent 코어의 `h()`가 `TagFunction`(`Props = Partial<Record<string, unknown>>`)을 받으므로 `strictFunctionTypes`에서 non-JSX `h(SyncClientProvider, { client }, ...)`와 TSX `<SyncClientProvider client={client}>`가 모두 컴파일되도록 `SyncClientProviderComponent` 오버로드 타입으로 공개한다(트레이드오프: 두 번째 `Props` 오버로드로 인해 TSX에서 `client` 누락 시 컴파일 오류가 아닌 런타임 `DC-CC-03` 오류로 포착된다).
    - **`withSyncClient<R>(client: SyncClient, render: () => R): R`**: 시작부에서 `if (!client)`를 검사해 nullish `client`는 즉시 `DC-CC-03` 오류를 던지고, 정상 `client`만 `globalThis[SYNC_CLIENT_STACK_SYMBOL]` 스택에 push/pop(`try/finally`)해 동기 렌더 중 mounter가 즉시 `client`를 읽게 한다. `renderToString(withSyncClient(client, () => h(App, {})))`로 요청별 SSR 격리와 첫 draw 캐시 읽기를 보장한다.
    - **`useSyncClient(): () => SyncClient`**: Lithent의 mounter 평가 순서 특성상 접근자 함수(`connectLithent`와 동일 관례)로 제공한다. `withSyncClient` 스코프 안에서는 mounter 시점에 즉시 해결되고, `<SyncClientProvider>` 하위 CSR에서는 `mountReadyCallback` 시점에 해결된다(마운트 이전 조기 호출 시 전용 안내 오류, 미주입 시 `DC-CC-03` 오류).
    - **`createSyncQuery(options)`**: `withSyncClient` 스택 최상단에 `client`가 있으면 mounter 시점에 즉시 바인딩(CSR·SSR 공용)한다. 스택이 비어 있으면: 서버(`typeof window === 'undefined'`)에서는 즉시 `DC-CC-03` 오류를 던지고, 브라우저에서는 `followDisplayRef` 기반 지연 바인딩을 반환한 뒤 `mountReadyCallback`에서 `SyncClientProvider`를 찾아 `client.observe` + `mountCallback(setOptions)` + `connectLithentView`를 연결한다(미발견 시 `DC-CC-03` 오류).
    - **버전 검증**: 워크스페이스 및 `scripts/connector-matrix.mjs`에서 최신 `lithent@1.27.1`과 `lithent-concurrent@0.3.1`을 기본 검증 대상으로 두고, `lithent@1.24.0` 하한 호환성 셀도 함께 유지한다. (2026-12-08 갱신: 하한 `^1.27.1`로 1.24.0 셀을 없앴다. 매트릭스는 base `1.27.1`·latest `1.28.0`·concurrent `1.27.1`+`0.3.1`, DC-QH-50.)
  - **검증**: `T-CC-16`, `T-CC-17`, `T-CC-18`, `T-CC-19`, `T-CC-21`.

- [x] **DC-CC-10 — `observe` 없는 구버전 `SyncClient` 검증 순서 (확정, R-CC-08, R-QH-16)**
  - **결정**: Context에서 `client`를 조회한 직후 기존과 동일하게 `typeof client.observe !== 'function'` 검사를 수행한다. `useSyncClient()` 자체는 조회 시 `client` 객체의 존재 여부만 검증한다(`observe`는 관찰자 훅의 요구사항).
  - **근거**: `state-ref/shared`로 공유된 구버전 `@stateref/sync@0.2.0` client를 Provider에 넣은 경우에도 기존 `R-QH-16`의 버전 정렬 오류 메시지가 정확히 출력되어야 한다.
  - **검증**: `T-CC-18`.

- [x] **DC-CC-11 — 패키징·선언 파일(`*.d.ts`) 호환성 (확정, R-CC-10)**
  - **결정**: 각 커넥터의 `dist/sync.d.ts`는 오버로드 시그니처와 Provider/Plugin/Props 타입을 모두 명시적으로 export한다. React/Preact/Solid/Lithent의 `SyncClientProviderProps`(Lithent는 `SyncClientProviderComponent` 포함)와 Vue의 `SyncClientPluginOptions`(필수 `options` 인자) 타입을 함께 공개한다.
  - **근거**: strict `node16` TypeScript 소비자 환경(`scripts/check-packaging.mjs`)과 `scripts/fix-declarations.mjs`에서 누락된 타입 참조 오류가 나지 않도록 한다.
  - **검증**: `T-CC-22`.

- [x] **DC-CC-12 — 문서 예제 전환 전략 (확정, R-CC-12)**
  - **결정**: 각 커넥터 README와 `stateRefDocs/` 영·한 가이드의 기본 sync 예제를 Context 주입 기반(`useSyncQuery(accountOptions(id))` 등)으로 안내하되, 명시 `client` 전달(`useSyncQuery(client, options)`)과 SSR 요청별 주입, `useSyncClient()`/`getSyncClient()` 사용법을 별도 절로 명확히 유지한다.
  - **근거**: 처음 읽는 사용자가 TanStack Query 수준의 간결한 DX를 바로 경험하면서도, 기존 명시 전달 패턴과 SSR/다중 client 탈출구도 놓치지 않게 한다.
  - **검증**: `T-CC-23`, `T-CC-24`.

---

## 3. 커넥터별 상세 계약

### 3.1 React (`@stateref/connect-react/sync`)

```ts
export type SyncClientProviderProps = Readonly<{
  client: SyncClient;
  children?: ReactNode;
}>;

export function SyncClientProvider(props: SyncClientProviderProps): ReactElement;
export function useSyncClient(): SyncClient;

export function useSyncQuery<T, S = T>(
  options: ObserveOptions<T, S>
): readonly [QueryDisplayRef<QueryDisplayState<S>>, QueryObserverControls<T>];
export function useSyncQuery<T, S = T>(
  client: SyncClient,
  options: ObserveOptions<T, S>
): readonly [QueryDisplayRef<QueryDisplayState<S>>, QueryObserverControls<T>];
```

- **구현 핵심**:
  ```ts
  const CONTEXT_REGISTRY_KEY = Symbol.for(
    '@stateref/connect-react/sync-client-context'
  );

  function getSyncClientContext(): Context<SyncClient | null> {
    const g = globalThis as Record<PropertyKey, unknown>;
    let registry = g[CONTEXT_REGISTRY_KEY] as
      | WeakMap<object, Context<SyncClient | null>>
      | undefined;
    if (!registry) {
      registry = new WeakMap();
      g[CONTEXT_REGISTRY_KEY] = registry;
    }
    let ctx = registry.get(createContext);
    if (!ctx) {
      ctx = createContext<SyncClient | null>(null);
      registry.set(createContext, ctx);
    }
    return ctx;
  }
  ```
- `SyncClientProvider`: `createElement(SyncClientContext.Provider, { value: props.client }, props.children)` (React 18·19 모두 호환).
- `useSyncQuery`: 최상단에서 `const contextClient = useContext(SyncClientContext);`를 무조건 호출한 뒤 `arguments.length >= 2`로 `(explicitClient, options)` vs `(contextClient, options)`를 분기한다.
- `client`가 nullish면 `DC-CC-03` 오류를 throw한다. 이후 로직(`useState`, `useEffect`, `useSyncExternalStore`, `link.client !== client` 가드)은 기존과 100% 동일하다.

### 3.2 Preact (`@stateref/connect-preact/sync`)

```ts
export type SyncClientProviderProps = Readonly<{
  client: SyncClient;
  children?: ComponentChildren;
}>;

export function SyncClientProvider(
  props: SyncClientProviderProps
): VNode<Attributes & { value: SyncClient | null }>;
export function useSyncClient(): SyncClient;

export function useSyncQuery<T, S = T>(
  options: ObserveOptions<T, S>
): readonly [QueryDisplayRef<QueryDisplayState<S>>, QueryObserverControls<T>];
export function useSyncQuery<T, S = T>(
  client: SyncClient,
  options: ObserveOptions<T, S>
): readonly [QueryDisplayRef<QueryDisplayState<S>>, QueryObserverControls<T>];
```

- `createContext`, `h`는 `'preact'`에서, `useContext`는 `'preact/hooks'`에서 import한다(둘 다 이미 `vite.sync.config.js` externals에 등록됨).
- 레지스트리 키: `Symbol.for('@stateref/connect-preact/sync-client-context')`.
- `SyncClientProvider`: `h(SyncClientContext.Provider, { value: props.client }, props.children)`.
- `useSyncQuery`: React와 동일하게 `useContext(SyncClientContext)`를 무조건 최상단에서 호출 후 분기한다.

### 3.3 Vue (`@stateref/connect-vue/sync`)

```ts
export type SyncClientPluginOptions = Readonly<{
  client: SyncClient;
}>;

export const SyncClientPlugin: {
  install(app: App, options?: SyncClientPluginOptions): void;
};
export function provideSyncClient(client: SyncClient): void;
export function useSyncClient(): SyncClient;

export function useSyncQuery<T, S = T>(
  options: ObserveOptions<T, S> | (() => ObserveOptions<T, S>)
): readonly [
  <V>(select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V) => Readonly<Ref<V>>,
  QueryObserverControls<T>
];
export function useSyncQuery<T, S = T>(
  client: SyncClient,
  options: ObserveOptions<T, S> | (() => ObserveOptions<T, S>)
): readonly [
  <V>(select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V) => Readonly<Ref<V>>,
  QueryObserverControls<T>
];
```

- 키: `const SYNC_CLIENT_KEY = Symbol.for('@stateref/connect-vue/sync-client') as InjectionKey<SyncClient>;`
- `provideSyncClient(client)`: `provide(SYNC_CLIENT_KEY, client)`.
- `SyncClientPlugin`: `install(app, options)`에서 `if (!options?.client)` 검사 후 `app.provide(SYNC_CLIENT_KEY, options.client)`.
- `useSyncClient()`: `inject(SYNC_CLIENT_KEY, undefined)`가 없으면 `DC-CC-03` 오류 throw.
- `useSyncQuery`: `arguments.length >= 2`이면 명시 `client`, 아니면 `useSyncClient()` 호출. (Vue `setup()`에서는 조건부 `inject`에 대한 Hooks 규칙 제약이 없으므로 명시 `client` 전달 시 `inject`를 아예 부르지 않아 컴포넌트 외부 `effectScope()` 등에서도 기존 동작을 100% 유지한다!)
  - **중요**: 이 덕분에 Vue의 `effectScope` 단독 사용(컴포넌트 없이 `useSyncQuery(client, opts)` 호출)에서 Vue가 `[Vue warn]: inject() can only be used inside setup()` 경고를 내지 않는다!

### 3.4 Solid (`@stateref/connect-solid/sync`)

```ts
export type SyncClientProviderProps = Readonly<{
  client: SyncClient;
  children?: JSX.Element;
}>;

export function SyncClientProvider(props: SyncClientProviderProps): JSX.Element;
export function useSyncClient(): SyncClient;

export function createSyncQuery<T, S = T>(
  options: ObserveOptions<T, S> | Accessor<ObserveOptions<T, S>>
): readonly [
  <V>(select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V) => Accessor<V>,
  QueryObserverControls<T>
];
export function createSyncQuery<T, S = T>(
  client: SyncClient,
  options: ObserveOptions<T, S> | Accessor<ObserveOptions<T, S>>
): readonly [
  <V>(select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V) => Accessor<V>,
  QueryObserverControls<T>
];
```

- 레지스트리 키: `Symbol.for('@stateref/connect-solid/sync-client-context')`, `WeakMap` 키는 `solid-js`의 `createContext`.
- `SyncClientProvider`: `createComponent(SyncClientContext.Provider, { get value() { return props.client; }, get children() { return props.children; } })`.
- `useSyncClient()`: `useContext(SyncClientContext)`가 없으면 `DC-CC-03` 오류 throw.
- `createSyncQuery`: `arguments.length >= 2`이면 명시 `client`, 아니면 `useSyncClient()` 호출(Solid `createRoot` 단독 스코프에서 명시 `client` 호출 시에도 기존 동작 100% 보존).

### 3.5 Svelte (`@stateref/connect-svelte/sync`)

```ts
export function setSyncClient(client: SyncClient): void;
export function getSyncClient(): SyncClient;

export function createSyncQuery<T, S = T>(
  options: ObserveOptions<T, S> | Readable<ObserveOptions<T, S>>
): readonly [
  <V>(select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V) => Readable<V>,
  QueryObserverControls<T>
];
export function createSyncQuery<T, S = T>(
  client: SyncClient,
  options: ObserveOptions<T, S> | Readable<ObserveOptions<T, S>>
): readonly [
  <V>(select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V) => Readable<V>,
  QueryObserverControls<T>
];
```

- 키: `const SYNC_CLIENT_KEY = Symbol.for('@stateref/connect-svelte/sync-client');`
- `setSyncClient(client)`: `setContext(SYNC_CLIENT_KEY, client)`.
- `getSyncClient()`: `getContext<SyncClient | undefined>(SYNC_CLIENT_KEY)`가 없으면 `DC-CC-03` 오류 throw.
- `createSyncQuery`: `arguments.length >= 2`이면 명시 `client`, 아니면 `getSyncClient()` 호출(명시 `client` 호출 시 불필요한 `getContext` 호출 없음).

### 3.6 Lithent (`@stateref/connect-lithent/sync`)

```ts
export type SyncClientProviderProps = Readonly<{
  client: SyncClient;
}>;

export type SyncClientProviderComponent = {
  (
    props: SyncClientProviderProps,
    children?: MiddleStateWDomChildren
  ): Component<SyncClientProviderProps>;
  (props: Props, children?: MiddleStateWDomChildren): Component<Props>;
};

export const SyncClientProvider: SyncClientProviderComponent;
export function withSyncClient<R>(client: SyncClient, render: () => R): R;
export function useSyncClient(): () => SyncClient;

export function createSyncQuery<T, S = T>(
  options: ObserveOptions<T, S> | (() => ObserveOptions<T, S>)
): readonly [QueryDisplayRef<QueryDisplayState<S>>, QueryObserverControls<T>];
export function createSyncQuery<T, S = T>(
  client: SyncClient,
  options: ObserveOptions<T, S> | (() => ObserveOptions<T, S>)
): readonly [QueryDisplayRef<QueryDisplayState<S>>, QueryObserverControls<T>];
```

- 심볼 키:
  - Provider 표지: `Symbol.for('@stateref/connect-lithent/sync-client-provider')` (WDom `compProps`에 `SyncClient` 저장)
  - 동기 스코프 스택: `Symbol.for('@stateref/connect-lithent/sync-client-stack')` (`globalThis`의 `SyncClient[]`)
- `SyncClientProvider`: `mount<SyncClientProviderProps>((_renew, props, children) => { (props as Record<PropertyKey, unknown>)[SYNC_CLIENT_PROVIDER_SYMBOL] = props.client; return () => h(Fragment, {}, ...(children ?? [])); })` — `lithent/helper` 없이 순수 `'lithent'` 코어만 사용하며, non-JSX `h()`의 `TagFunction` 호환을 위해 `SyncClientProviderComponent` 오버로드로 export한다.
- `withSyncClient(client, render)`: nullish `client`는 즉시 `DC-CC-03` 오류를 던지고, 정상 `client`를 스택에 push한 뒤 `try { return render(); } finally { stack.pop(); }`으로 동기 스코프를 실행한다. `renderToString(withSyncClient(client, () => h(App, {})))` 및 중첩 호출에서 요청별 격리 보장.
- `useSyncClient()`: `() => SyncClient` 접근자 반환. 스택에 `client`가 있으면 즉시 캡처하고, 없으면 서버(`typeof window === 'undefined'`)에서 즉시 `DC-CC-03` 오류, 브라우저에서는 `mountReadyCallback`에서 `getComponentKey()` + `getComponentSubInfo(myCompKey, 'vd')` → `wdom.getParent?.()` 상향 탐색으로 가장 가까운 `SyncClientProvider`를 찾아 바인딩(미발견 시 `DC-CC-03` 오류).
- `createSyncQuery`:
  - `arguments.length >= 2`: 명시 `client`를 즉시 사용(기존 로직 100% 동일).
  - `arguments.length < 2`:
    - 동기 스택에 `client`가 있으면 즉시 바인딩(CSR·SSR 공용, 추가 렌더 0).
    - 스택이 비어 있고 서버(`typeof window === 'undefined'`)이면 즉시 `DC-CC-03` 오류.
    - 스택이 비어 있고 브라우저이면 `followDisplayRef` 기반 지연 바인딩(초기 pre-mount draw는 읽기 전용 `pending`/`idle` 표시, `controls`는 안정적 위임 객체)을 반환하고, `mountReadyCallback`에서 상위 `SyncClientProvider`를 찾아 `client.observe` → `mountCallback(setOptions)` → `connectLithentView(observer.watch)` 순서로 연결한다(미발견 시 `DC-CC-03` 오류, `observe` 없는 구버전 client면 `R-QH-16` 오류).

---

## 4. 경계 조건 및 위험 분석

| 위험 | 원인 | 대응 |
|---|---|---|
| Vue `effectScope()`에서 경고 발생 | Vue `inject()`를 명시 `client` 호출 때도 무조건 부르면 컴포넌트 밖 `effectScope`에서 Vue 경고 출력 | Vue/Solid/Svelte는 Hooks 순서 제약이 없으므로 `arguments.length >= 2`일 때 Context 조회를 건너뛴다. |
| React/Preact 조건부 훅 호출 오류 | 명시 `client`와 Context `client`를 조건부로 분기해 `useContext`를 건너뛰면 Hooks 규칙 위반 | React/Preact는 `useContext(SyncClientContext)`를 무조건 최상단에서 호출(`DC-CC-02`). |
| React 18/19 `Context.Provider` 차이 | React 19에서 `<Context value={...}>`도 지원하지만 React 18(`peerDependencies: ^18.0.0 \|\| ^19.0.0`)에서는 미지원 | `createElement(SyncClientContext.Provider, { value: props.client }, props.children)`로 React 18·19 모두 호환. |
| Solid JSX 없는 빌드에서 children 즉시 평가 | `props.children`을 미리 읽거나 구조 분해하면 Provider 컨텍스트가 열리기 전에 자식이 평가되어 `useContext`가 `undefined` 반환 | `createComponent(Provider, { get value() { return props.client; }, get children() { return props.children; } })` getter 유지(`DC-CC-07`). |
| Lithent mounter 선평가 및 SSR `mountReadyCallback` 미실행 | Lithent `h(Provider, props, h(Child))`는 `Child` mounter가 먼저 실행되고, `renderToString`은 `mountReadyCallback`을 실행하지 않음 | CSR은 `mountReadyCallback`의 `getParent()` 상향 탐색 + `connectLithentView` 지연 바인딩으로, SSR은 `withSyncClient(client, () => ...)` 동기 스택으로 해결(`DC-CC-09`). |
| 멀티 번들 `WeakMap` 키 오염 | `globalThis`에 단일 Context 객체를 직접 저장하면 서로 다른 React 인스턴스나 Vitest `vi.resetModules()`에서 깨짐 | `WeakMap` 키를 해당 프레임워크의 `createContext` 함수 참조로 지정(`DC-CC-04`). |
| 같은 페이지의 다중 프레임워크 공존 | React와 Preact가 같은 전역 심볼을 쓰면 잘못된 타입의 Context 반환 | 커넥터 패키지명 포함 고유 `Symbol.for('@stateref/connect-<fw>/sync-client...')` 사용(`DC-CC-04`). |
| `SyncClientPlugin` 옵션 누락 | 사용자가 `app.use(SyncClientPlugin)`만 쓰고 `{ client }`를 빠뜨리면 조용히 `undefined` 주입 | `install()` 시점에 `if (!options?.client)` 검사 후 즉시 명확한 오류 throw(`DC-CC-06`). |
| Provider `client` prop 동적 변경 | 마운트된 React/Preact 컴포넌트 위에서 `<SyncClientProvider client={clientB}>`로 교체 | 기존 `link.client !== client` 가드로 명확한 오류 throw(`N-CC-04`, `DC-CC-05`). 리마운트가 필요하면 `key` 변경을 문서에 안내. |
