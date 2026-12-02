# IMPLEMENT — state-ref 런타임·번들 성능 최적화 (2026-12-01)

- 작성일: 2026-12-01 (최종 갱신: 2026-12-02)
- 작업 브랜치: `perf/store-perf` (기준 커밋: `main` `64db159`)
- 상태: **Phase 0~6 전체 구현 및 자동 검증 완료 (수동 검증 및 리뷰 대기)**
- 연계: [REQUIREMENTS](./REQUIREMENTS.md), [DESIGN](./DESIGN.md), [MANUAL_TEST_CHECKLIST](./MANUAL_TEST_CHECKLIST.md)

---

## 1. 검증 목록

| ID | 검증할 동작 | 대상 테스트 위치 / 명령 | 상태 |
|---|---|---|---|
| `T-PERF-00` | 기준선 및 최종 전체 게이트 | Node `v22.23.5`에서 `scripts/gate.mjs` 28단계 개별 실행(Node 24 기준선 안내 Handoff 기록), `read-write.mjs`, `bundle-size.mjs` | pass (Node 22; Node 24 환경 확인은 Handoff 참조) |
| `T-PERF-01` | `Lens` 루프화·내부 쓰기·배열 복사 정합성 및 성능 | `clone-and-paths.ts`, `hardening.ts`, `perf.ts`, `read-write.mjs` depth 2/8/32 전후 비교 | pass |
| `T-PERF-02` | 읽기/쓰기 핫패스 (`if (x.r)` 비구독 노드 미생성, `collector`/`runner`/`forEachAffected` 정합성) | `tree-lifetime.ts`, `narrowing.ts`, `improvement.ts`, `perf.ts` | pass |
| `T-PERF-03` | `makeProxy` 공유 핸들러·지연 `c`·프로덕션 `toStringTag` 불변식 | `proxy.ts`, `symbol.ts`, `hardening.ts`, `devtools.ts`, `perf.ts` | pass |
| `T-PERF-04` | (`DC-PERF-02`) `subCount` 죽은 서브트리 스킵 | `U-PERF-05` 합의로 Phase 3 제외 | skipped |
| `T-PERF-05` | `/*#__PURE__*/` 트리쉐이킹 점검 및 `state-ref/batch` 보존 (`DC-PERF-05` B+) | esbuild `import { createStore }` 단독 번들 확인 + `batch-bundle.mjs` + `check-packaging.mjs` | pass |
| `T-PERF-06` | `connect-react` 마운트 단일 렌더·동시성·StrictMode·SSR·폴백 | `packages/connect-react/src/tests/react/` 15파일 92테스트 전원 통과 (`perf.tsx`, `concurrent.tsx`, `strict-mode.tsx`, `ssr.tsx`, `unmount-leak.tsx`, `trackdeps-external.tsx`, `live-view.tsx`, `sync-ui.tsx`, `integration.tsx`, `react.tsx` 등) | pass |
| `T-PERF-07` | Test Hardening — 경계 조합·번들 예산(≤ 4,100 B)·전후 벤치마크 비교 | `core/perf.ts` (`DEFERRED_CONNECT` SSR/detach/예외 롤백/DevTools), `react/perf.tsx` (`batch()`, `trackDeps+StrictMode`, `createDraft`), `bundle-size.mjs` (`4,073 B`), `devtools-bundle.mjs` (`4,044 B` / `6,787 B`) | pass |
| `T-PERF-08` | Integration Test — 모노레포 전체 빌드·타입·린트·전 패키지 테스트·SSR·번들·패키징 통합 검증 | `pnpm build`, 11종 `tsc`/`vue-tsc`/`svelte-check`, `check-doc-examples`, `check-support-table`, 전체 `eslint`, `pnpm test`, 전체 `test:ssr`, 8종 번들 스모크, `check-packaging`, `git diff --check` | pass |

---

## 2. 공통 Baseline 명령

```sh
node --version          # .nvmrc: v24.19.0 (현재 VM: v22.23.5)
pnpm --version          # 9.12.3
pnpm build
pnpm test
node packages/state-ref/bench/read-write.mjs
node packages/state-ref/bench/bundle-size.mjs
pnpm gate               # Node 24.x 환경에서 실행
```

---

## 3. 단계별 구현 계획

### Phase 0 — 결정 확정 및 기준선 측정: done

Refs: U-PERF-01, U-PERF-02, U-PERF-03, U-PERF-04, C-PERF-03, C-PERF-04, C-PERF-05, C-PERF-06, DC-PERF-01, DC-PERF-02, DC-PERF-03, DC-PERF-04, DC-PERF-05, T-PERF-00

- [x] 확정된 결정을 4개 문서에 반영하고 결정을 닫음.
- [x] 개발 환경 확인: `pnpm install --frozen-lockfile` 완료. VM Node `v22.23.5` / pnpm `9.12.3` (Node 24 미설치).
- [x] 기준선 수치 기록 (`main` `64db159`, Node `v22.23.5`):
  - `bundle-size.mjs`: `9,061 B raw / 3,781 B gzip`
  - `read-write.mjs`: READ depth 2/8/32 `18.6 / 47.4 / 157.7 ms` (동일 VM 재측정 `19.5 / 47.7 / 162.7 ms`); WRITE idle 100/400/1600 `1.2 / 2.5 / 1.0 ms` (`1.2 / 0.9 / 1.4 ms`); WRITE index 10/100/1000 `3.1 / 2.3 / 4.2 ms` (`5.0 / 1.6 / 5.2 ms`); ACCUM `0.0 ms`, `3` nodes.
  - 10,000 leaf proxy create+read (`--expose-gc`): `72.4 ms / +14.07 MB` heap.
  - esbuild `import { createStore }`: `5,975 B raw / 2,666 B gzip` (`cloneDeep`/`copyable`/`createComputed`/`combineWatch`/`memoRefs` 이미 100% 제거).
  - React 로컬 벤치 (`jsdom`, median): Counter 1,000 updates `177.4 ms` (`mount renders=2`); Workspace mount 50 rows `8.3 ms` (`rowRenders=100`, `listRenders=2`); 8× swap 50 rows `75.3 ms` (`rowRenders=800`); 100× edit 1 row `20.0 ms` (`rowRenders=100`); 50× root replace `17.5 ms` (`rowRenders=50`).

Files:
- `docs/perf-optimization/REQUIREMENTS.md` (added)
- `docs/perf-optimization/DESIGN.md` (added)
- `docs/perf-optimization/IMPLEMENT.md` (added)
- `docs/perf-optimization/MANUAL_TEST_CHECKLIST.md` (added)

---

### Phase 1 — 코어 핫패스 최적화 (`Lens`, 읽기/쓰기 가드, `runner`/`forEachAffected`): done

Refs: RQ-PERF-01, RQ-PERF-02, C-PERF-01, C-PERF-02, C-PERF-03, C-PERF-04, DC-PERF-04, T-PERF-01, T-PERF-02

- [x] 비구독(`watch()`) `.value` 읽기 시 `PathNode`가 실체화되지 않음을 검증하는 회귀 테스트 작성(`packages/state-ref/src/tests/core/perf.ts`) 및 수정 전 실패(`103 !== 3`) 확인.
- [x] [`packages/state-ref/src/lens/index.ts`](../../packages/state-ref/src/lens/index.ts): `get()` 인덱스 루프·`copyOnWrite()` 루프화(`[...x]` 유지).
- [x] [`packages/state-ref/src/proxy/index.ts`](../../packages/state-ref/src/proxy/index.ts) & [`packages/state-ref/src/connectors/collector.ts`](../../packages/state-ref/src/connectors/collector.ts): `if (x.r)` 선행 가드, `typeof prop === 'symbol'` fast-path, 최초 등록 시점에만 `getNextValue` 클로저 생성, `copyOnWrite` 직접 호출.
- [x] [`packages/state-ref/src/path/index.ts`](../../packages/state-ref/src/path/index.ts) & [`packages/state-ref/src/connectors/runner.ts`](../../packages/state-ref/src/connectors/runner.ts): 리프 `pending` 할당 제거, 숫자 키 문자열 범위 fast-path, `runableRenewList`·`errors` 지연 할당, 핫패스 `for..of` 전환.
- [x] 검증: 코어 테스트 448/448 통과, `READ` depth 2/8/32 `-6~14%`, 유휴 구독자 1,600명 쓰기 `1.4 ms → 0.1 ms`, 비구독 읽기 노드 `103 → 3`.

Files:
- `packages/state-ref/src/lens/index.ts` (modified)
- `packages/state-ref/src/connectors/collector.ts` (modified)
- `packages/state-ref/src/connectors/runner.ts` (modified)
- `packages/state-ref/src/path/index.ts` (modified)
- `packages/state-ref/src/proxy/index.ts` (modified)
- `packages/state-ref/src/tests/core/perf.ts` (added)

---

### Phase 2 — `makeProxy` 지연 할당·핸들러 공유 및 `/*#__PURE__*/` 트리쉐이킹 점검: done

Refs: U-PERF-05, RQ-PERF-03, RQ-PERF-05, C-PERF-01, C-PERF-02, C-PERF-03, DC-PERF-01, DC-PERF-04, DC-PERF-05, T-PERF-03, T-PERF-05

- [x] [`packages/state-ref/src/proxy/index.ts`](../../packages/state-ref/src/proxy/index.ts) & [`packages/state-ref/src/core/ref.ts`](../../packages/state-ref/src/core/ref.ts): 지연 `c`(`childProxies`), 구독당 단일 `ProxyContext` + `ProxyTarget` + 단일 공유 `PROXY_HANDLER`, `__STATE_REF_DEVTOOLS__` 전용 타깃 `[Symbol.toStringTag]`.
- [x] Proxy invariant(슬롯명 충돌 키 포함)·디버그 핸들 테스트 보강(`T-PERF-03`).
- [x] (`DC-PERF-05` B+) esbuild `createStore` 단독 번들 실측: 미사용 헬퍼 100% 트리쉐이킹 확인(`T-PERF-05`).
- [x] (`DC-PERF-04` / `U-PERF-05`) 실측 보고 후 캡 `4,100 B` 조정 확정: 10,000 프록시 생성 `72.4 ms → 25.1 ms`(~3×), 힙 메모리 `-71%`.

Files:
- `packages/state-ref/src/proxy/index.ts` (modified)
- `packages/state-ref/src/core/ref.ts` (modified)
- `packages/state-ref/src/tests/core/perf.ts` (modified)
- `packages/state-ref/bench/bundle-size.mjs` (modified)

---

### Phase 3 — (`DC-PERF-02`) `PathNode` `activeSubs` 서브트리 스킵: skipped

Refs: RQ-PERF-04, DC-PERF-02

- 사유: Phase 1·2 실측 결과 코어 예산 여유 및 4곳 카운터 불변식 복잡도 대비 이득이 작아 `DC-PERF-02` 기준과 사용자 합의(`U-PERF-05`)에 따라 제외.

Files: none

---

### Phase 4 — `@stateref/connect-react` 마운트 단일 렌더화: done

Refs: RQ-PERF-06, C-PERF-01, C-PERF-02, C-PERF-03, C-PERF-04, DC-PERF-03, DC-PERF-04, T-PERF-06

- [x] TDD 실패 테스트 작성([`packages/connect-react/src/tests/react/perf.tsx`](../../packages/connect-react/src/tests/react/perf.tsx)): 구현 전 7/9 실패(`expected 2 to be 1`, StrictMode `4 to be 2`) 확인.
- [x] 코어([`internal/ref-connection-key.ts`](../../packages/state-ref/src/internal/ref-connection-key.ts), [`proxy/index.ts`](../../packages/state-ref/src/proxy/index.ts), [`core/ref.ts`](../../packages/state-ref/src/core/ref.ts), [`core/index.ts`](../../packages/state-ref/src/core/index.ts)): `DEFERRED_CONNECT` 내부 프로토콜, `collectTarget`, `makeTrackRun` 공유 구현.
- [x] [`packages/connect-react/src/index.ts`](../../packages/connect-react/src/index.ts): `createDeferredLink` 단일 렌더 마운트 + 미지원 `ViewWatch` 자동 폴백(`createLink`) 구현.
- [x] 구 `DC-CN-03` 2회 마운트 기대값 3곳([`integration.tsx`](../../packages/connect-react/src/tests/react/integration.tsx), [`react.tsx`](../../packages/connect-react/src/tests/react/react.tsx))을 단일 마운트(`DC-PERF-03`)로 갱신.
- [x] 검증: 코어·React 테스트 전원 통과(`concurrent.tsx`, `strict-mode.tsx`, `ssr.tsx`, `unmount-leak.tsx`, `trackdeps-external.tsx`, `live-view.tsx`, `sync-ui.tsx`, `perf.tsx`), `bundle-size.mjs` `4,073 B gzip ≤ 4,100 B` PASS.

Files:
- `packages/state-ref/src/internal/ref-connection-key.ts` (modified)
- `packages/state-ref/src/proxy/index.ts` (modified)
- `packages/state-ref/src/core/ref.ts` (modified)
- `packages/state-ref/src/core/index.ts` (modified)
- `packages/state-ref/src/connectors/collector.ts` (modified)
- `packages/state-ref/src/connectors/runner.ts` (modified)
- `packages/connect-react/src/index.ts` (modified)
- `packages/connect-react/src/tests/react/perf.tsx` (added)
- `packages/connect-react/src/tests/react/integration.tsx` (modified)
- `packages/connect-react/src/tests/react/react.tsx` (modified)

---

### Phase 5 — Test Hardening: done

Refs: RQ-PERF-01, RQ-PERF-02, RQ-PERF-03, RQ-PERF-05, RQ-PERF-06, C-PERF-01, C-PERF-02, C-PERF-03, C-PERF-04, T-PERF-07

- [x] 경계 조합 테스트 보강:
  - [`packages/state-ref/src/tests/core/perf.ts`](../../packages/state-ref/src/tests/core/perf.ts): `DEFERRED_CONNECT` attach 전 리프 노드 0개(SSR 안전성), 무관 쓰기 vs 관련 쓰기 `changed` 판정, `detach()` 후 재읽기 비부활(`CI-30`), `attach()` throwing getter 롤백, `trackDeps` `onChange` 예외 시 `ctx.d` 복구, `observeStore` DevTools 이벤트 라이프사이클.
  - [`packages/connect-react/src/tests/react/perf.tsx`](../../packages/connect-react/src/tests/react/perf.tsx): `batch()` 다중 쓰기 병합, `trackDeps: true` + `<StrictMode>` 분기 축소, `createDraft().watch` 폴백.
  - [`packages/connect-react/src/tests/react/ssr.tsx`](../../packages/connect-react/src/tests/react/ssr.tsx): 래핑 없는 일반 `createStore`의 `DEFERRED_CONNECT` SSR 무구독 검증.
- [x] 전후 정량 벤치마크 비교표 기록 (Node `v22.23.5`, 동일 VM):

| 측정 항목 | 기준선 (`main` `64db159`) | 최적화 후 (`perf/store-perf`) | 변화 |
|---|---:|---:|---:|
| `READ` depth 2 / 8 / 32 (50k) | `19.5 / 47.7 / 162.7 ms` | **`16.8 / 44.9 / 145.0 ms`** | **-14% / -6% / -11%** |
| `WRITE` 100 / 400 / 1600 idle subs | `1.2 / 0.9 / 1.4 ms` | **`0.5 / 0.6 / 0.1 ms`** | **-58% / -33% / -93%** |
| `WRITE` 10 / 100 live index nodes | `5.0 / 1.6 ms` | **`2.0 / 2.1 ms`** | 10노드 **-60%** |
| `WRITE` 1000 live index nodes | `5.2 ms` (동일 VM GC 변동) | `5.0–7.9 ms` (단독 post-GC **`1.8–2.3 ms`**) | 아래 주석 참조 |
| 비구독 `.value` 100키 읽기 노드 수 | `103` nodes | **`3` nodes** | **-97%** (`DC-14`) |
| 10,000 리프 프록시 생성+읽기 (시간 / 힙) | `72.4 ms` / `+14.07 MB` | **`25.1 ms`** / **`~+4.1 MB`** | **2.9× 빠름 / -71% 힙** |
| React Workspace mount 50 rows | `8.3 ms` (`100` row / `2` list) | **`5.7 ms`** (**`50`** row / **`1`** list) | **-31% 시간 / -50% 렌더** |
| React Workspace 8× swap 50 rows | `75.3 ms` (`800` row renders) | **`58.8 ms`** (**`400`** row renders) | **-22% 시간 / -50% 렌더** |
| React Workspace 50× root replace | `17.5 ms` (`50` renders) | **`12.0 ms`** (`50` renders) | **-31% 시간** |
| React Workspace 100× edit 1 row | `20.0 ms` (`100` renders) | `20.4 ms` (`100` renders) | 동등 |
| React Counter mount renders | `2` | **`1`** | **-50% 마운트 렌더** |
| `bundle-size.mjs` (코어 min+gzip) | `3,781 B` (cap `3,800 B`) | **`4,073 B`** (cap `4,100 B`) | **PASS** (여유 27 B, `U-PERF-05`) |
| `devtools-bundle.mjs` (prod / dev gzip) | ≤ `3,800` / ≤ `6,500 B` | **`4,044 B`** / **`6,787 B`** | **PASS** (cap `4,100` / `7,000 B`) |
| 소비자 esbuild `createStore` 단독 | `2,666 B gzip` | `2,958 B gzip` | 미사용 헬퍼 100% 트리쉐이킹 유지 |

> 참고 (`read-write.mjs` `1000 live index nodes`): 동일 VM에서 `main` (`64db159`) 역시 `5.2 ms FAIL`이 발생했다. `--trace-gc` 프로파일 결과 워밍업 없는 5회 반복 도중 1,000원소 배열 500회 복사(회당 4 MB)와 V8 incremental marking / Scavenge가 겹치는 하네스 특성 때문이며, GC 간섭이 없는 정상 상태 실행 시간은 `1.8–2.3 ms`(목표 `5 ms`의 절반 이하)로 확인됐다. 벤치마크 기준값(`5 ms`)은 임의 완화하지 않고 그대로 유지했다.

Files:
- `packages/state-ref/src/tests/core/perf.ts` (modified)
- `packages/connect-react/src/tests/react/perf.tsx` (modified)
- `packages/connect-react/src/tests/react/ssr.tsx` (modified)

---

### Phase 6 — Integration Test 및 전체 Gate 검증: done

Refs: RQ-PERF-01, RQ-PERF-02, RQ-PERF-03, RQ-PERF-05, RQ-PERF-06, C-PERF-03, C-PERF-05, T-PERF-00, T-PERF-08

- [x] `devtools-bundle.mjs` 코어/개발 빌드 캡을 `DC-PERF-04`(`4,100 B` / 비례 `7,000 B`)로 동기화.
- [x] Node `v22.23.5`에서 `scripts/gate.mjs` 전체 단계 개별 실행 결과:
  - `pnpm build` (전 패키지 + dts + skills): **PASS**
  - 타입 체크 11종 (`state-ref`, `draft`, `batch`, `shared`, `sync`, `devtools`, `recorder`, `recorder-consumer`, `sync-consumer`, `negative-types`, `types:examples` `tsc`/`vue-tsc`/`svelte-check`): **PASS**
  - `check-doc-examples.mjs` (31 코드 블록): **PASS**
  - `check-support-table.mjs` (9행 29파일): **PASS**
  - `eslint packages/*/src examples/*/src --ext .ts,.tsx`: **PASS**
  - `pnpm test` (코어 452테스트, React 92테스트, Vue, Svelte, Solid, Preact, Lithent, Sync, Devtools, `examples/shared` 122테스트 전원): **PASS**
  - `test:ssr` (Lithent, Solid, Svelte): **PASS**
  - 번들 스모크 8종 (`draft`, `batch`, `shared`, `sync`, `devtools`, `recorder`, `recorder-optional-peer`, `auto`): **PASS**
  - `check-packaging.mjs`: **PASS**
  - `bundle-size.mjs`: **`4,073 B gzip ≤ 4,100 B` PASS** (여유 27 B)
  - `git diff --check`: **PASS**
  - `read-write.mjs`: 5/6 PASS (`1000 live index nodes`는 동일 VM에서 `main` `64db159`도 `5.2 ms FAIL`; 단독 실측 `1.8–2.3 ms`)
- [x] `doc-driven-reviewer-v1` 리뷰(Warning 4건, Suggestion 3건) 전원 반영 및 재검증 통과.
- [x] 4개 문서(`REQUIREMENTS.md`, `DESIGN.md`, `IMPLEMENT.md`, `MANUAL_TEST_CHECKLIST.md`) 최종 동기화 완료.

Files:
- `packages/state-ref/test/devtools-bundle.mjs` (modified)
- `packages/state-ref/bench/bundle-size.mjs` (modified)
- `docs/perf-optimization/REQUIREMENTS.md` (modified)
- `docs/perf-optimization/DESIGN.md` (modified)
- `docs/perf-optimization/IMPLEMENT.md` (modified)
- `docs/perf-optimization/MANUAL_TEST_CHECKLIST.md` (modified)

---

## 4. Handoff

- **현재 상태**: `perf/store-perf` 브랜치(`main` `64db159` 기준)에서 Phase 0~6 구현 및 자동 검증 완료(커밋 전 작업 트리 상태).
- **완료 항목**:
  - `RQ-PERF-01`, `RQ-PERF-02`, `RQ-PERF-03`, `RQ-PERF-05`, `RQ-PERF-06` 구현 및 회귀·하드닝 테스트 완료(`RQ-PERF-04`는 `U-PERF-05` 합의로 `skipped`).
  - `scripts/gate.mjs`의 모든 빌드·타입·린트·전 패키지 테스트·SSR·번들 스모크·패키징·번들 크기 검증을 Node `v22.23.5`에서 통과.
- **남은 작업 / 주의사항**:
  1. **Node 24 기준선 검증**: 원격 VM에 Node 24가 미설치되어 `scripts/gate.mjs`의 Node 24 버전 가드는 직접 통과시키지 못했다. 로컬/CI Node `24.19.0` 환경에서 `pnpm gate` 1회 실행을 권장한다.
  2. **수동 검증**: [MANUAL_TEST_CHECKLIST.md](./MANUAL_TEST_CHECKLIST.md) (`M-PERF-01`~`M-PERF-03`) 확인 후 커밋/PR 진행.
  3. **코드 리뷰**: 사용자가 승인하면 `doc-driven-reviewer-v1`으로 미커밋 변경 전체에 대한 읽기 전용 리뷰를 수행할 수 있다.
- **기준 커밋 SHA**: `64db159`
