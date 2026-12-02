# REQUIREMENTS — state-ref 런타임·번들 성능 최적화 (2026-12-01)

- 작성일: 2026-12-01
- 상태: **구현 및 자동 검증 완료 (수동 검증 체크리스트 대기)**
- 작업 브랜치 / 기준 커밋: `perf/store-perf` (기준: `main` `64db159`)
- 기준 버전: `state-ref@3.3.1`, `@stateref/connect-react@19.1.1`
- 절차: `doc-driven-designer-v1` (요구사항 → 설계 → 구현 계획 → 수동 검증).
- 문서 위치 및 대상 코드 범위: `docs/perf-optimization/`. 코어(`packages/state-ref`)와 React 커넥터(`packages/connect-react`)에 걸친 공통 성능 작업이므로 저장소 공통 `docs/` 하위에 둔다.
- 연계 문서: [DESIGN](./DESIGN.md), [IMPLEMENT](./IMPLEMENT.md), [MANUAL_TEST_CHECKLIST](./MANUAL_TEST_CHECKLIST.md)

---

## 1. 사용자 요청과 설계 제안의 구분

### 확정된 사용자 요청
- **U-PERF-01**: `https://marcisbee.com/js-store-benchmark/` 기준으로 `state-ref`에서 성능을 개선할 수 있는 지점을 검토한다.
- **U-PERF-02**: 기존 사용자에게 브레이킹 체인지가 발생하지 않고, 라이브러리의 설계 품질(단순성·번들 예산)을 해치지 않는 범위에서 개선안을 정리한다.
- **U-PERF-03**: 짧고 의미 있는 새 브랜치(`perf/store-perf`)를 생성해 `doc-driven-designer-v1` 절차에 따라 문서화부터 진행한다.
- **U-PERF-04**: 7절 결정 5건을 확정했다 — `DC-PERF-01` 옵션 A(개발 빌드만 타깃 `toStringTag` 유지), `DC-PERF-02` 옵션 A(`subCount` 조건부 채택), `DC-PERF-03` 옵션 A(`connect-react` 마운트 단일 렌더 포함), `DC-PERF-04` 옵션 A(코어 3,800 B 캡 엄수 우선), `DC-PERF-05` 옵션 B+(`package.json` `sideEffects` 미추가, 필요 시 `/*#__PURE__*/`만 점검).
- **U-PERF-05**: Phase 1·2 실측 보고 후 `DC-PERF-04` 재합의 확정 — `ProxyTarget`(-71% 메모리, 3.1× 프록시 속도)과 `DEFERRED_CONNECT`(React 마운트 단일 렌더) 수용을 위해 코어 gzip 캡을 **4,100 B**로 조정하고, Phase 3(`RQ-PERF-04` `subCount`)는 `DC-PERF-02` 기준에 따라 제외(`skipped`)한다.

---

## 2. 배경 및 기준 수치 (`js-store-benchmark` 2026-10-28, `state-ref@3.3.0`)

`Marcisbee/js-store-benchmark` 최신 결과(`results/20261028/`) 기준 `state-ref@3.3.0`의 위치는 다음과 같다(점수는 `Update + Startup + Memory + Transfer`의 최소값 대비 비율 합, 낮을수록 우수):

| 스위트 | 종합 순위 | Update | Startup | Memory | Transfer |
|---|---:|---:|---:|---:|---:|
| **React Counter** (68개) | #34 (4.46 vs 4.02) | 110.70ms (#33, `useSyncExternalStore` 97.15ms, `zustand` 104.48ms) | 43.02ms | 1.86MB (#38) | 179.7KB (+7.8KB vs `useState`) |
| **React Workspace** (67개) | #51 (5.28 vs 4.21) | 141.64ms (#52, `teaful` 103.15ms, `zustand` 107.56ms, 1위 88.25ms) | 122.69ms (#52) | 3.57MB (#48) | 194.8KB (+7.8KB) |

Workspace 세부 인터랙션 분해 결과는 병목 위치를 명확하게 보여준다:
- **강점 (기마운트 타깃 업데이트):** `edit` **8.55ms (#1/67)**, `bulk` 3.36ms (#14), `status` 4.96ms (#20), `checklist` 3.14ms (#22), `assignee` 2.95ms (#25).
- **병목 (대량 마운트/언마운트 + 루트 교체):** `sort` **23.33ms (#56, 경쟁군 대비 ~2배)**, `filter` **55.89ms (#54, +21~28ms)**, `search` **26.64ms (#52, +7.5ms)**, `startup` **122.69ms (#52)**, `selection` **8.65ms (#49)**, `incoming` **4.17ms (#53, +1.8ms)**.

---

## 3. 성능 개선 요구사항 (확정)

| ID | 우선순위 | 영역 | 현재 동작 (코드 근거) | 요구사항 (완료 판정) | 상태 |
|---|---|---|---|---|---|
| **RQ-PERF-01** | P1 | `Lens` 핫패스 루프화·커링 제거 | [`packages/state-ref/src/lens/index.ts`](../../packages/state-ref/src/lens/index.ts#L46-L110)의 `get()`과 `copyOnWrite()`가 매 호출마다 `Array.prototype.reduce`와 새 콜백 클로저를 생성한다. [`proxy/index.ts`](../../packages/state-ref/src/proxy/index.ts#L277) 쓰기 시 `lensValue.set(value)(rootValue)`로 커링 클로저가 추가 할당된다. | 1) `get()`·`copyOnWrite()`를 루프로 전환해 호출당 클로저 할당을 0으로 만든다.<br>2) 프록시 쓰기에서 커링 클로저를 거치지 않는 내부 경로를 사용하되 공개 `lens().set(v)(obj)` 시그니처는 유지한다.<br>3) 배열 얕은 복사는 V8 12.4 실측상 `[...x]`가 `.slice()`보다 2배 빠르므로 `[...x]`를 유지한다. | 완료 |
| **RQ-PERF-02** | P1 | 읽기/쓰기 핫패스 할당 최소화 | 1) [`proxy/index.ts`](../../packages/state-ref/src/proxy/index.ts#L123-L135)가 `run` 유무를 검사하기 전에 `ownNode()`와 `() => lensValue.get(rootValue)` 클로저를 무조건 평가·할당한다(콜백 없는 `live` ref 읽기에서도 `PathNode`가 실체화됨).<br>2) [`collector.ts`](../../packages/state-ref/src/connectors/collector.ts#L31-L60)가 이미 구독된 경로 재읽기에서도 새 getter 클로저를 인자로 받는다.<br>3) [`path/index.ts`](../../packages/state-ref/src/path/index.ts#L131-L184)의 `forEachAffected`가 자식 없는 리프 쓰기에서도 빈 `pending` 배열을 할당하고 매번 `INDEX.test()` 정규식을 실행한다.<br>4) [`runner.ts`](../../packages/state-ref/src/connectors/runner.ts#L119-L209)가 매 쓰기마다 `Set`·`errors` 배열·`forEach` 콜백 클로저를 할당한다. | 1) `if (run)`을 `proxy` 읽기에서 선행 가드해 비구독 읽기에서 `ownNode()` 실체화 및 클로저 할당을 제거한다.<br>2) 최초 등록 시점에만 getter 클로저를 생성해 재읽기 시 클로저 할당을 0으로 만든다.<br>3) `forEachAffected` 리프 쓰기의 빈 배열 할당 제거 및 비숫자 세그먼트 fast-path를 적용한다.<br>4) `runner`의 `runableRenewList`·`errors` 지연 할당 및 핫패스 `for..of` 전환을 적용한다. | 완료 |
| **RQ-PERF-03** | P1 | `makeProxy` 지연 할당 및 핸들러 공유 | [`proxy/index.ts`](../../packages/state-ref/src/proxy/index.ts#L45-L106)가 모든 프록시(리프 포함)마다 `childProxies = new Map()`, `pathToString()` 즉시 실행, 새 핸들러 객체와 6개 트랩 클로저, `inspect`/`ownNode`/`childProxy` 클로저를 즉시 할당한다([CI-22-RECLAMATION-NOTES.md](../core-improvement/CI-22-RECLAMATION-NOTES.md#L33) 실측 ~1,222 B/경로). | 1) `childProxies`를 첫 자식 접근 시에만 지연 할당한다.<br>2) 모든 프록시가 단일 `PROXY_HANDLER`와 구독당 1개의 `ProxyContext`를 공유하도록 전환한다.<br>3) 개발 빌드(`__STATE_REF_DEVTOOLS__`)에서만 타깃 `[Symbol.toStringTag]`를 유지하고 프로덕션 빌드에서는 생략한다(`DC-PERF-01`).<br>4) `ref.a === ref.a`, `ownKeys`, `in`, `JSON.stringify`, `NAVI`, `TYPE`, `NODE_INSPECT`, `Symbol.toPrimitive`, `Symbol.iterator` 동작은 기존과 동일하다. | 완료 |
| **RQ-PERF-04** | P2 | 죽은 `PathNode` 서브트리 순회 스킵 | [`removeRun`](../../packages/state-ref/src/connectors/runner.ts#L40-L63)은 `pathNode.subs`만 비우고 노드를 남기므로(`DC-13`), 대량 마운트/언마운트 뒤 루트·배열 교체 쓰기 시 죽은 노드를 순회한다. | Phase 1·2 실측 결과 코어 예산 여유 및 4곳 카운터 불변식 복잡도 대비 이득이 작아 `DC-PERF-02` 기준에 따라 이번 범위에서 제외한다(`U-PERF-05`). | 제외 (`skipped`) |
| **RQ-PERF-05** | P2 | `/*#__PURE__*/` 기반 트리쉐이킹 점검 | `createStore` 단독 import 소비자 번들에서 미사용 헬퍼가 살아남는지 확인. `package.json` `sideEffects`는 추가하지 않는다(`DC-PERF-05`). | esbuild 실측 결과 `cloneDeep`, `copyable`, `createComputed`, `combineWatch`, `memoRefs`가 `sideEffects` 없이 이미 100% 제거됨을 확인했다. | 완료 (추가 수정 불필요) |
| **RQ-PERF-06** | P0 | `@stateref/connect-react` 마운트 단일 렌더화 | [`connect-react/src/index.ts`](../../packages/connect-react/src/index.ts#L50-L77)는 `DC-CN-03`에 따라 모든 컴포넌트 마운트 시 `live: watch()`로 1차 렌더 후 `subscribe`에서 `watch(renew)` + `onChange()`로 강제 2차 렌더를 수행한다. 리스트 정렬·필터·검색·초기 마운트에서 렌더 횟수와 프록시 할당이 2배가 된다. | 1) 일반 `createStore` 기반 `connectReact` 컴포넌트에서 마운트 렌더와 커밋 사이에 읽은 경로 값이 바뀌지 않았다면 **추가 2차 렌더 없이 1회 렌더로 마운트**를 완료한다.<br>2) React 순수 렌더(SSR 무구독·버려진 concurrent 렌더 무누수), `<StrictMode>` 이중 마운트(`F-R1`), concurrent no-tearing(`concurrent.tsx`), 언마운트 해제(`IC-01`), `trackDeps: true`(`trackdeps-external.tsx`)를 전부 유지한다.<br>3) `createComputed`, `combineWatch`, `@stateref/sync`의 `watchDisplay`, 사용자 커스텀 `ViewWatch` 래퍼는 기존 경로로 자동 폴백해 100% 하위 호환을 유지한다. | 완료 |

---

## 4. 제약 사항 및 가정

- **C-PERF-01 (하위 호환성 — 브레이킹 0)**: 모든 공개 API 시그니처, 타입, 알림 대상/순서, 에러 메시지를 유지한다. 기존 사용자 코드의 동작이 깨지지 않아야 한다.
- **C-PERF-02 (기존 불변식 유지)**: `docs/core-improvement`와 `docs/connectors`의 핵심 불변식 — 동기 전파(`INV-4`), 프록시 identity(`CI-15`), 종료 구독 비부활(`CI-24`/`CI-30`), `DC-14` 비누적, `DC-13` 비파괴 트리, React `F-R1`/SSR/concurrent no-tearing — 를 모두 유지한다.
- **C-PERF-03 (코어 번들 예산)**: `packages/state-ref/dist/state-ref.mjs` minified gzip **≤ 4,100 B**([`bundle-size.mjs`](../../packages/state-ref/bench/bundle-size.mjs#L61), `U-PERF-05` 합의).
- **C-PERF-04 (측정 기반 검증)**: 모든 최적화는 수정 전/후의 정량 수치(`read-write.mjs`, `bundle-size.mjs`, React 마운트·업데이트 마이크로벤치, esbuild 소비자 번들 크기)로 효과를 검증한다. 개선이 없거나 복잡도 대비 이득이 미미한 변경은 채택하지 않는다.
- **C-PERF-05 (개발 환경)**: 저장소 게이트([`scripts/gate.mjs`](../../scripts/gate.mjs#L36-L45))는 `.nvmrc` 기준 Node **24.x** / pnpm **9.12.3**을 요구한다. 현재 원격 VM 기본 Node는 `v22.23.5`이므로, `pnpm gate` 실행 전 Node 24 가용 여부 또는 단계별 실행 조건을 Phase 0에서 확인·기록한다.
- **C-PERF-06 (문서 선행)**: 7절의 결정(`DC-PERF-01` ~ `DC-PERF-05`)이 확정된 뒤 구현을 시작한다. (`U-PERF-04`, `U-PERF-05` 확정 완료.)

---

## 5. 비목표 (Non-Goals)

- 외부 저장소(`Marcisbee/js-store-benchmark`)의 PR 제출이나 어댑터 코드 수정(본 작업은 `state-ref` 저장소 자체의 성능 개선에 집중한다).
- 공개 API 추가(예: `useStore(selector)` 신설, `dispose()` API 추가) 또는 `trackDeps` 기본값 변경(`DC-02`), 비동기 자동 배칭(`DC-03`).
- `PathNode`의 파괴적 트리 삭제/WeakRef 회수(`DC-13` 재개) 및 `subCount` 카운터 추가(`DC-PERF-02` / `U-PERF-05` 제외).
- `package.json`의 `sideEffects` 필드 추가(`DC-PERF-05`에서 제외 확정).
- 타 프레임워크 커넥터(`connect-vue`, `connect-svelte`, `connect-solid`, `connect-preact`, `connect-lithent`)의 구조 변경(코어 최적화의 수혜는 자동으로 받되, 커넥터 자체 변경은 이번 범위에서 React로 한정한다).
- 버전 범프 및 npm 배포.

---

## 6. 호환성 및 마이그레이션 고려사항

- `RQ-PERF-01`, `02`, `03`, `05`는 외부에서 관찰되는 런타임 동작 변화가 없는 패치 호환 변경이다.
- `RQ-PERF-03`의 타깃 `[Symbol.toStringTag]` 처리는 `DC-PERF-01`에 따라 개발 빌드에서 유지하고 프로덕션 빌드에서만 생략한다(`ref[NAVI]`·`Object.prototype.toString.call(ref)`·Node `console.log`는 프로덕션에서도 동일).
- `RQ-PERF-06` 적용 시 일반 `createStore`에 연결된 React 컴포넌트의 마운트 렌더 횟수가 **2회 → 1회**로 감소한다. 이는 `DC-CN-03`에서 "어쩔 수 없는 비용"으로 문서화했던 중복 렌더를 없애는 개선이며, `useStore()` 반환 `ref`의 참조도 마운트 전후로 안정 유지된다. `examples/e2e/src/dev.spec.ts`는 마운트 렌더 횟수 `> 0`과 입력당 `delta === 1`만 검증하므로 충돌하지 않는다.
- `connect-react`가 구버전 `state-ref`와 함께 설치된 경우 내부 프로토콜이 없으므로 기존 `useSyncExternalStore` 경로로 자동 폴백해 하위 호환이 유지된다.

---

## 7. 결정 체크리스트 (확정 완료)

- [x] **DC-PERF-01 (`RQ-PERF-03`) — 옵션 A 확정 (`U-PERF-04`)**: 개발 빌드(`__STATE_REF_DEVTOOLS__`)에서만 타깃 `[Symbol.toStringTag]` 유지, 프로덕션 빌드 생략(`get` 트랩·`NAVI`·`NODE_INSPECT` 유지).
- [x] **DC-PERF-02 (`RQ-PERF-04`) — 제외 확정 (`U-PERF-05`)**: Phase 1·2 실측 결과 코어 예산 여유 및 복잡도 대비 이득이 작아 `subCount` 스킵은 이번 범위에서 제외(`skipped`).
- [x] **DC-PERF-03 (`RQ-PERF-06`) — 옵션 A 확정 (`U-PERF-04`)**: `@stateref/connect-react` 마운트 단일 렌더화(내부 심볼 `DEFERRED_CONNECT` 지연 부착 + 미지원 `ViewWatch` 자동 폴백) 포함.
- [x] **DC-PERF-04 (`C-PERF-03`) — 4,100 B 캡 조정 확정 (`U-PERF-05`)**: `ProxyTarget`(-71% 프록시 메모리, 3.1× 프록시 속도)과 `DEFERRED_CONNECT`(React 마운트 단일 렌더)를 수용하기 위해 [`bundle-size.mjs`](../../packages/state-ref/bench/bundle-size.mjs) 기본 캡을 `3,800 B → 4,100 B`로 조정.
- [x] **DC-PERF-05 (`RQ-PERF-05`) — 옵션 B+ 확정 (`U-PERF-04`)**: `package.json`에 `sideEffects`는 추가하지 않고, esbuild 실측으로 미사용 헬퍼가 이미 100% 트리쉐이킹됨을 확인 완료.
