# DESIGN — state-ref 런타임·번들 성능 최적화 (2026-12-01)

- 작성일: 2026-12-01 (최종 동기화: 2026-12-02)
- 상태: **구현 및 자동 검증 완료**
- 작업 브랜치 / 기준 커밋: `perf/store-perf` (기준: `main` `64db159`)
- 연계: [REQUIREMENTS](./REQUIREMENTS.md), [IMPLEMENT](./IMPLEMENT.md), [MANUAL_TEST_CHECKLIST](./MANUAL_TEST_CHECKLIST.md)

---

## 1. 결정 목록 (Decision Checklist)

- [x] **DC-PERF-01 (`RQ-PERF-03`) — 옵션 A 확정 (`U-PERF-04`): 개발 빌드(`__STATE_REF_DEVTOOLS__`)에서만 타깃 `[Symbol.toStringTag]` 유지, 프로덕션 빌드에서는 생략한다.**
  - 근거: 프로덕션 핫패스에서 프록시 생성당 `pathToString()` 배열·문자열 할당을 0으로 없애면서, 개발 모드 Chrome 콘솔의 `Proxy(root.john.age)` UX(`CI-28`)를 100% 보존한다. `get` 트랩의 `prop === NAVI || prop === Symbol.toStringTag`와 `NODE_INSPECT`는 프로덕션에서도 유지된다.
  - 검증: `T-PERF-03`, `M-PERF-01`.

- [x] **DC-PERF-02 (`RQ-PERF-04`) — 제외 확정 (`U-PERF-05`): `PathNode` `subCount` 기반 죽은 서브트리 DFS 스킵은 이번 범위에서 제외한다 (`skipped`).**
  - 근거: Phase 1·2 실측 결과 코어 번들 예산 여유 및 4곳(`collector`, `removeRun`, `forgetDeps`, `restoreDeps`) 카운터 불변식 유지 복잡도 대비 체감 이득이 작아 `DC-PERF-02` 조건부 기준에 따라 제외했다.
  - 검증: `T-PERF-04` (`skipped`).

- [x] **DC-PERF-03 (`RQ-PERF-06`) — 옵션 A 확정 (`U-PERF-04`): `@stateref/connect-react` 마운트 단일 렌더화(내부 심볼 `DEFERRED_CONNECT` 지연 부착 + 미지원 `ViewWatch` 자동 폴백)를 포함한다.**
  - 근거: `js-store-benchmark` Workspace 병목(`sort` 2배, `filter` +21ms, `search` +7.5ms, `startup` +17ms)의 최대 원인인 `DC-CN-03` 마운트 이중 렌더를 제거하면서도 React 순수 렌더·SSR·StrictMode·concurrent no-tearing·커스텀 `Watch` 호환성을 모두 유지한다. 동일한 코어 프리미티브는 향후 Preact·Lithent 커넥터에서도 재사용 가능하다.
  - 검증: `T-PERF-06`, `T-PERF-07`, `T-PERF-08`, `M-PERF-02`.

- [x] **DC-PERF-04 (`C-PERF-03`) — 4,100 B 캡 조정 확정 (`U-PERF-05`): 코어 minified gzip 캡을 `3,800 B → 4,100 B`로 조정한다 (`devtools-bundle.mjs` 개발 빌드 캡도 비례 조정 `6,500 B → 7,000 B`).**
  - 근거: 공유 `ProxyTarget`/`ProxyContext`(프록시 힙 `-71%`, 생성 속도 `~3×`)와 `DEFERRED_CONNECT`(React 마운트 단일 렌더 `-50%` 렌더)의 구조적 성능 이득을 수용하기 위해 Phase 2 실측 보고 후 재합의했다. 최종 실측은 `bundle-size.mjs` `4,073 B gzip`(여유 27 B), `devtools-bundle.mjs` 프로덕션 `4,044 B` / 개발 `6,787 B`로 모두 예산 이내다. 개발 빌드 캡은 이후 [`DC-DT-14`](../devtools/DESIGN.md)에서 `8,500 B`로 올렸다. 코어 캡은 그대로다.
  - 검증: `T-PERF-00`, `T-PERF-07`, `M-PERF-01`.

- [x] **DC-PERF-05 (`RQ-PERF-05`) — 옵션 B+ 확정 (`U-PERF-04`): `package.json`에 `sideEffects` 필드는 추가하지 않고, 트리쉐이킹 실측 점검만 수행한다.**
  - 근거: 향후 모듈 로드 시 훅을 등록하는 새 서브패스(`state-ref/batch`류)가 `sideEffects` 목록에서 누락되어 프로덕션 번들에서 조용히 제거되는 유지보수 위험을 원천 차단한다. esbuild 실측 결과 `cloneDeep`, `copyable`, `createComputed`, `combineWatch`, `memoRefs`는 추가 주석이나 `sideEffects` 없이 이미 100% 트리쉐이킹됨을 확인했다.
  - 검증: `T-PERF-05`, `T-PERF-08`, `M-PERF-03`.

---

## 2. 영역별 상세 설계 (구현 반영)

### 2.1 `Lens` 핫패스 최적화 (`RQ-PERF-01`)
대상: [`packages/state-ref/src/lens/index.ts`](../../packages/state-ref/src/lens/index.ts), [`packages/state-ref/src/proxy/index.ts`](../../packages/state-ref/src/proxy/index.ts)

1. **`get(targetObject)` 인덱스 루프 전환:**
   - `.reduce()`와 매 호출 화살표 함수 할당을 제거하고 `for (let i = 0; i < list.length; i += 1)`로 순회한다. `current == null` 시 `undefined`를 반환해 기존 optional chaining 동작을 그대로 유지한다.
2. **`copyOnWrite` 루프 전환 및 직접 호출:**
   - `copyOnWrite(targetObject, value)`를 `for (let i = 0; i < last; i += 1)` 루프로 전환하고 마지막 세그먼트 할당을 루프 밖으로 호이스팅했다.
   - 배열 얕은 복사는 V8 12.4 마이크로벤치 실측상 `[...x]`가 `.slice()`보다 유리하므로 기존 `[...x]`를 유지했다.
   - 공개 API `set(value)`는 `(targetObject: Root) => this.copyOnWrite(targetObject, value)`를 그대로 유지하고, `proxy` 내부 쓰기에서만 `(l as any).copyOnWrite(x.v, value)`를 직접 호출해 커링 클로저 할당을 제거했다.
   - 기존 `DC-01`(누락 중간 경로 시 에러 메시지·미커밋 보장)은 100% 동일하게 유지된다.

### 2.2 읽기/쓰기 핫패스 할당 최소화 (`RQ-PERF-02`)
대상: [`proxy/index.ts`](../../packages/state-ref/src/proxy/index.ts), [`collector.ts`](../../packages/state-ref/src/connectors/collector.ts), [`runner.ts`](../../packages/state-ref/src/connectors/runner.ts), [`path/index.ts`](../../packages/state-ref/src/path/index.ts)

1. **비구독 읽기 가드 및 `collector` 지연 클로저:**
   - [`proxy/index.ts`](../../packages/state-ref/src/proxy/index.ts) `get` 트랩에서 `prop === 'value'`를 최상단에 두고, `if (x.r)`가 참일 때만 `collectTarget(t, currentValue)` → `ownNode(t)` / `collector(...)`를 호출한다. 콜백 없는 `live` ref 읽기에서 `PathNode` 실체화와 클로저 할당이 0이 된다(`DC-14`).
   - 모든 심볼 트랩 검사(`REF_IDENTITY`, `REF_CONNECTION`, `NAVI`, `Symbol.toStringTag`, `TYPE`, `NODE_INSPECT`, `Symbol.toPrimitive`, `Symbol.iterator`)를 `if (typeof prop === 'symbol')` 분기 안으로 묶어 일반 문자열 프로퍼티 접근의 분기 횟수를 10개 → 3개로 줄였다.
   - `collector`는 `subList.has(pathNode)` 통과 이후(최초 등록 시점)에만 `getNextValue: () => lensValue.get(root)`를 생성한다. `RunInfo` 형태는 유지해 `internal/ref-connection.ts`의 `observeRef` 호환을 보존했다.
   - `collector.ts`의 중복 `subList` 초기화를 `ensureSubs`로, `endRun`을 `forgetDeps(storeRenderList, run, end)`로 통합해 코드와 번들 바이트를 함께 줄였다.
2. **`forEachAffected` / `visitSiblings` 경량화:**
   - 리프 쓰기(`!node.children`)에서 빈 `pending = []` 배열을 할당하지 않고, 하위 순회는 스택 안전성을 위해 `for..of`를 사용한다.
   - `visitSiblings`: 비숫자 키를 `segment >= '0' && segment < ':' && INDEX.test(segment)`로 즉시 단락한다.
3. **`runner` 할당 최소화:**
   - `runableRenewList`(`Set`)와 `errors` 배열을 실제 변경/오류 발생 시에만 지연 생성한다.
   - `node.subs`와 `runableRenewList` 순회를 `for..of`로 전환하고, `removeRun`이 `forgetDeps(storeRenderList, run, true)`를 재사용하도록 정리했다. (단일 구독자 `firstRun` 분기는 실측 이득 대비 번들 +28 B 비용이 커 채택하지 않음.)

### 2.3 `makeProxy` 지연 할당 및 핸들러 공유 (`RQ-PERF-03`)
대상: [`packages/state-ref/src/proxy/index.ts`](../../packages/state-ref/src/proxy/index.ts), [`packages/state-ref/src/core/ref.ts`](../../packages/state-ref/src/core/ref.ts)

구독 트리당 1개의 공유 `ProxyContext`와 프록시당 경량 `ProxyTarget`, 모듈 전역 단일 `PROXY_HANDLER` 구조로 전환했다:

```ts
export type ProxyContext = {
  s: StoreRenderList<any>;
  r: Run;
  a: boolean;
  e: boolean;
  v: WithRoot;
  w?: (write: RefWrite) => void;
  d?: Map<ProxyTarget, unknown>;
};

export class ProxyTarget {
  declare x: ProxyContext;
  declare p: PathNode;
  declare g: string | symbol | null;
  declare n: PathNode | undefined;
  declare l: Lens<any, any>;
  declare c: Map<string | symbol, unknown> | undefined;
  declare [Symbol.toStringTag]?: string;
}
```

- **모노모픽 형태 유지**: `makeReference`도 `d: undefined`를 명시해 `ProxyContext` 히든 클래스를 단일화한다.
- **`c` (`childProxies`) 지연 할당**: 첫 자식 접근 시에만 `new Map()`을 할당해 리프 프록시에서 빈 `Map` 비용을 제거한다.
- **프로토타입 공유 및 `DC-PERF-01`**: `[NODE_INSPECT]`는 `ProxyTarget.prototype`에 두고, `[Symbol.toStringTag]`는 `__STATE_REF_DEVTOOLS__` 개발 빌드에서만 타깃에 설정한다.
- **Proxy invariant 보장**: `ProxyTarget`의 모든 슬롯은 일반 configurable 데이터 속성이며 `ownKeys`/`getOwnPropertyDescriptor`/`has` 트랩이 실제 상태값의 shape만 반환하므로 내부 슬롯이 노출되지 않고 동일 이름의 상태 키(`x`, `p`, `g`, `n`, `l`, `c`)와도 충돌하지 않는다.

### 2.4 죽은 `PathNode` 서브트리 순회 스킵 (`RQ-PERF-04`, `DC-PERF-02`) — **제외 (`skipped`)**
- `U-PERF-05` 합의에 따라 이번 범위에서 제외한다. 향후 대량 언마운트 뒤 루트 교체가 독립 병목으로 확인될 때 별도 과제로 재검토한다.

### 2.5 `/*#__PURE__*/` 기반 트리쉐이킹 점검 (`RQ-PERF-05`, `DC-PERF-05`)
- `package.json`에 `sideEffects`를 추가하지 않았다.
- esbuild로 `import { createStore } from 'state-ref'` 단독 엔트리를 번들링해 검증한 결과, `cloneDeep`, `copyable`, `createComputed`, `combineWatch`, `memoRefs`가 이미 100% 제거되어 추가 `/*#__PURE__*/` 수정 없이 `RQ-PERF-05`를 충족했다.

### 2.6 `@stateref/connect-react` 마운트 단일 렌더화 (`RQ-PERF-06`, `DC-PERF-03`)
대상: [`packages/connect-react/src/index.ts`](../../packages/connect-react/src/index.ts), [`packages/state-ref/src/internal/ref-connection-key.ts`](../../packages/state-ref/src/internal/ref-connection-key.ts), [`packages/state-ref/src/core/index.ts`](../../packages/state-ref/src/core/index.ts), [`packages/state-ref/src/core/ref.ts`](../../packages/state-ref/src/core/ref.ts), [`packages/state-ref/src/proxy/index.ts`](../../packages/state-ref/src/proxy/index.ts)

1. **내부 심볼 (`DEFERRED_CONNECT = Symbol.for('state-ref.deferred-connect')`)**:
   - `create()`가 반환하는 `watch` 함수 객체에 비열거 속성(`Object.defineProperty`)으로 팩토리를 부착한다(`createStore`, `createStoreManualSync`만 지원).
   - `createComputed`, `combineWatch`, `draft.watch`, `sharedWatch`, `@stateref/sync`의 `watchDisplay`, 커스텀 `ViewWatch` 래퍼에는 해당 심볼이 없으므로 `connect-react`의 기존 `createLink` 경로로 자동 폴백한다.
2. **단일 프록시 트리 & 지연 부착 (`createDeferredLink`)**:
   - `useState` 초기화에서 `DEFERRED_CONNECT()`를 1회 호출해 `{ ref, getRoot, attach }`를 만든다(`AbortController` 할당 0, 프록시 트리 1벌).
   - **미구독 상태(`attached === false`, 첫 렌더 · SSR · 버려진 concurrent 렌더):**
     - `.value` 읽기 시 `x.d.set(target, currentValue)`로 컴포넌트 로컬 `recorded` 맵에만 기록하고 `storeRenderList`나 리프 `PathNode`를 건드리지 않는다(SSR 누수 0, 리프 노드 0).
     - `Symbol.iterator` 접근 시 `if (x.r || x.d) void (childProxy(t, 'length') as any).value`로 배열 길이 의존성도 첫 렌더에서 기록한다.
     - `getSnapshot()`은 `snapshot = conn.getRoot()`를 반환해 concurrent 마운트 tearing을 기존과 동일하게 감지한다(`concurrent.tsx`).
   - **커밋 후 `subscribe(onChange)` 실행:**
     - `conn.attach(() => { bump(); onChange(); })`가 새 `run`을 생성(`trackDeps` 활성 시 `makeTrackRun` 공유 + `recorded.clear()`), `ctx.r = run` 설정, 개발 모드에서 `diagnosticRun(..., run, true)` 호출 후 `recorded`의 각 `(target, rendered)`에 대해 `latest = target.l.get(rootValue)`를 대조하고 `collectTarget(target, latest)`로 일괄 등록한다.
     - 읽은 경로가 하나도 바뀌지 않았다면(`changed === false`) `attached = true`로 전환하되 `snapshot`을 유지하고 `onChange()`를 호출하지 않는다 → 직후 React의 `checkIfSnapshotChanged`가 `Object.is(prev, snapshot) === true`로 판단해 **마운트 1회 렌더로 완료**된다.
     - 읽은 경로 중 하나라도 바뀌었다면(`changed === true`) `bump(); onChange();`를 호출해 최신 값으로 재렌더한다.
     - `bump()`는 `let next = ++version; if (Object.is(next, snapshot)) next = ++version; snapshot = next;`로 primitive 숫자 스토어(`createStore(0)`, `createStore(1)`)에서도 스냅숏 충돌을 원천 차단한다.
   - **언마운트 & `<StrictMode>` (`F-R1`):**
     - cleanup이 `attached = false; detach();`를 호출해 `ctx.r`을 비우고 `removeRun(storeRenderList, run)`으로 종료(`CI-30`)한다.
     - `recorded`는 유지되므로 `<StrictMode>`가 렌더 없이 `subscribe`를 재호출해도 새 `run`에 기존 경로를 즉시 재부착하며 추가 포스트-구독 렌더를 일으키지 않는다.

---

## 3. 변경 파일 요약

| 파일 | 관련 요구/결정 | 변경 요약 |
|---|---|---|
| `packages/state-ref/src/lens/index.ts` | `RQ-PERF-01` | `get()`·`copyOnWrite()` 루프화(`[...x]` 유지) |
| `packages/state-ref/src/proxy/index.ts` | `RQ-PERF-01`, `02`, `03`, `06`, `DC-PERF-01`, `03` | `ProxyContext` + `ProxyTarget` + 단일 `PROXY_HANDLER`, 지연 `c`, 개발 빌드 전용 `toStringTag`, `typeof prop === 'symbol'` fast-path, `collectTarget` 공유, `x.d` 지연 기록 |
| `packages/state-ref/src/connectors/collector.ts` | `RQ-PERF-02`, `DC-PERF-04` | 최초 등록 시점 지연 클로저, `ensureSubs`, `forgetDeps(..., end)` 통합 |
| `packages/state-ref/src/connectors/runner.ts` | `RQ-PERF-02`, `DC-PERF-04` | `runableRenewList`·`errors` 지연 할당, `for..of`, `removeRun`의 `forgetDeps(..., true)` 재사용 |
| `packages/state-ref/src/path/index.ts` | `RQ-PERF-02` | 리프 `pending` 할당 제거, 숫자 키 범위 fast-path, `for..of` |
| `packages/state-ref/src/internal/ref-connection-key.ts` | `RQ-PERF-06`, `DC-PERF-03` | `DEFERRED_CONNECT` 내부 심볼 추가 |
| `packages/state-ref/src/core/ref.ts` | `RQ-PERF-03`, `06`, `DC-PERF-03` | `makeTrackRun` 추출·공유, `let root` 래퍼 제거, `ProxyContext.d: undefined` 모노모픽화 |
| `packages/state-ref/src/core/index.ts` | `RQ-PERF-06`, `DC-PERF-03` | `DEFERRED_CONNECT` 비열거 팩토리 부착, 옵션 구조분해 정리 |
| `packages/connect-react/src/index.ts` | `RQ-PERF-06`, `DC-PERF-03` | `createDeferredLink` 단일 렌더 마운트 + 미지원 `ViewWatch` 자동 폴백 |
| `packages/state-ref/bench/bundle-size.mjs`, `packages/state-ref/test/devtools-bundle.mjs` | `DC-PERF-04` (`U-PERF-05`) | 코어 minified gzip 캡 `4,100 B` (개발 빌드 `7,000 B`, 이후 `DC-DT-14`에서 `8,500 B`) 동기화 |
| `packages/state-ref/src/tests/core/perf.ts`, `packages/connect-react/src/tests/react/{perf,ssr,integration,react}.tsx` | `T-PERF-01`~`07` | 회귀·하드닝 테스트 추가 및 구 `DC-CN-03` 2회 마운트 기대값 3곳 갱신 |

---

## 4. 요구·결정·검증 연결

| 요구사항 | 설계 결정 | 자동 검증 | 수동 검증 |
|---|---|---|---|
| `RQ-PERF-01` | `DC-PERF-04` | `T-PERF-01`, `T-PERF-07` | `M-PERF-01` |
| `RQ-PERF-02` | `DC-PERF-04` | `T-PERF-02`, `T-PERF-07` | `M-PERF-01` |
| `RQ-PERF-03` | `DC-PERF-01`, `DC-PERF-04` | `T-PERF-03`, `T-PERF-07` | `M-PERF-01` |
| `RQ-PERF-04` | `DC-PERF-02` (`skipped`) | `T-PERF-04` (`skipped`) | — |
| `RQ-PERF-05` | `DC-PERF-05` | `T-PERF-05`, `T-PERF-08` | `M-PERF-03` |
| `RQ-PERF-06` | `DC-PERF-03`, `DC-PERF-04` | `T-PERF-06`, `T-PERF-07`, `T-PERF-08` | `M-PERF-02` |
