# MANUAL_TEST_CHECKLIST — state-ref 런타임·번들 성능 최적화 (2026-12-01)

- 작성일: 2026-12-01 (최종 동기화: 2026-12-02)
- 작업 브랜치: `perf/store-perf` (기준 커밋: `main` `64db159`)
- 상태: 구현·자동 검증 완료 — 릴리즈 전 수동 확인 대기.
- 연계: [REQUIREMENTS](./REQUIREMENTS.md), [DESIGN](./DESIGN.md), [IMPLEMENT](./IMPLEMENT.md)

---

## 실행 전 기록

- 검증 환경: Node 버전(`.nvmrc` `24.19.0` 기준), pnpm `9.12.3`, 대상 커밋 SHA, `git status` clean 여부.
- 자동 검증(`pnpm gate`) 통과 기록과 사람의 확인 결과를 구분해 기록한다.

---

## M-PERF-01 — 코어 핫패스·프록시·번들 예산 점검

관련: `RQ-PERF-01`, `RQ-PERF-02`, `RQ-PERF-03`, `DC-PERF-01`, `DC-PERF-04`, `T-PERF-01`, `T-PERF-02`, `T-PERF-03`, `T-PERF-07` (`RQ-PERF-04`는 `DC-PERF-02` 합의로 제외).

- [ ] `node packages/state-ref/bench/bundle-size.mjs` 출력에서 코어 minified gzip이 합의된 예산(`DC-PERF-04`, 기본 ≤ 4,100 B) 이내인지 확인한다.
- [ ] Node `24.19.0` 환경에서 `pnpm gate` 및 `node packages/state-ref/bench/read-write.mjs` 출력이 모두 PASS이고 기준선 대비 회귀가 없는지 확인한다.
- [ ] 개발 모드 브라우저 콘솔에서 `console.log(ref.a.b)`를 출력했을 때 `DC-PERF-01` 합의대로 경로 표시(`Proxy(root.a.b)`)와 `ref.a.b[NAVI]`가 정상 동작하는지 확인한다.
- [ ] DevTools를 켠 상태에서 쓰기·구독 목록·구독 해제 타임라인이 기존과 동일하게 동작하는지 확인한다.

통과: 번들·벤치 예산 충족, 개발 모드 콘솔/DevTools 회귀 없음.
실패: 코어 gzip 예산 초과, `read-write.mjs` 게이트 실패, 콘솔/DevTools 표시 깨짐.

---

## M-PERF-02 — React 커넥터 마운트 단일 렌더·StrictMode·데모 점검

관련: `RQ-PERF-06`, `DC-PERF-03`, `T-PERF-06`, `T-PERF-07`, `T-PERF-08`.

- [ ] React 개발 모드 데모(`StrictMode` 활성)에서 초기 마운트·필드 입력·다중 패널 동기화(`ResourceValues(a)/(b)`)가 한 박자 늦지 않고 콘솔 경고/에러 없이 동작하는지 확인한다.
- [ ] React DevTools Profiler 또는 렌더 카운터로 `createStore` 연결 컴포넌트가 마운트 시 1회만 렌더되고, 관련 없는 필드 수정 시 재렌더되지 않는지 확인한다.
- [ ] `examples/`의 React 데모(`createComputed`, `combineWatch`, `draft`, `@stateref/sync` `watchDisplay` 포함)에서 모든 카드·편집·적용·취소 시나리오가 정상 동작하는지 확인한다.

통과: StrictMode·동시성·데모 전 기능 정상, 마운트 이중 렌더 해소 확인, 콘솔 오류 0.
실패: StrictMode 첫 쓰기 유실, 마운트 직후 상태 불일치, `sync`/`draft`/`computed` 연동 깨짐.

---

## M-PERF-03 — 소비자 번들 트리쉐이킹 및 `state-ref/batch` 패키징 점검

관련: `RQ-PERF-05`, `DC-PERF-05`, `T-PERF-05`, `T-PERF-08`.

- [ ] `pnpm check:packaging`이 통과하고 `packages/state-ref/package.json`·`packages/connect-react/package.json`에 `sideEffects` 필드가 불필요하게 추가되지 않았는지 확인한다(`DC-PERF-05` 옵션 B+).
- [ ] `import { createStore } from 'state-ref'`만 포함하는 소비자 앱(esbuild/Vite 프로덕션 빌드)의 출력 번들에 `cloneDeep`·`copyable`·`createComputed`·`combineWatch`가 포함되지 않는지 확인한다.
- [ ] `import { batch } from 'state-ref/batch'`를 사용하는 소비자 프로덕션 빌드에서 다중 쓰기가 1회 알림으로 정상 병합되는지 확인한다.

통과: 미사용 헬퍼가 트리쉐이킹되어 번들 크기가 유지·감소하고, `state-ref/batch` 동작이 프로덕션 번들에서도 유지된다.
실패: top-level pure 누락으로 미사용 헬퍼가 불필요하게 포함되거나 프로덕션 번들에서 `batch()` 병합이 무력화됨.
