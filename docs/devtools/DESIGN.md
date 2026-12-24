# DESIGN — state-ref DevTools

- 작성일: 2026-10-24. 상태: core/recorder/Sync/앱 내 패널 구현. 자동 검증 결과는 IMPLEMENT와 VALIDATION_RESULTS.json이 기준이다.
- 기준: `412db01a63321eef3087f3bc04c46708447a29f8`. 브랜치: `feat/state-ref-devtools`.
- 연계: [REQUIREMENTS](./REQUIREMENTS.md), [IMPLEMENT](./IMPLEMENT.md), [MANUAL_TEST_CHECKLIST](./MANUAL_TEST_CHECKLIST.md).
- 체크 완료는 설계 선택을 뜻한다. 구현·검증 완료 표시가 아니다. 사용자 선택과 설계상 선택을 구분한다.

## 1. 결정 목록

- [x] **DC-DT-01 첫 UI — 앱 내 패널. 사용자 확정(U-DT-05).**
  - Zustand 방식의 Redux DevTools 어댑터는 현재 값·이력 UI를 재사용하는 장점이 있다. 대신 state-ref 구독 경로·실행 원인·Sync 메타데이터를 고유 화면으로 표현하기 어렵다.
  - 앱 내 패널은 별도 확장 설치 없이 프레임워크 공통으로 쓸 수 있고 위 정보를 함께 보여줄 수 있다. UI 유지 비용은 추가된다.
  - Vue DevTools 같은 특정 프레임워크 통합과 자체 브라우저 확장은 첫 범위에서 제외한다. Redux DevTools 어댑터는 후속 후보이며 이번 구현 계획에 포함하지 않는다.
  - 검증: T-DT-11, T-DT-13, M-DT-01, M-DT-08.
- [x] **DC-DT-02 공통 recorder와 UI 분리. 설계 선택.**
  - 후보 패키지는 `@stateref/devtools`, 브라우저 진입점은 `@stateref/devtools/panel`이다. 패키지 루트는 headless session/recorder를 제공한다.
  - core·sync·connectors가 UI 패키지를 역으로 import하지 않는다. 브리지·프로토콜 배치는 DC-DT-11을 따른다. Phase 0에서 저장소 내 이름/export 충돌이 없음을 확인했다. npm 이름의 소유권·발행 가능 여부는 확인하지 않았으며 publish는 이번 범위가 아니다.
  - 검증: T-DT-10, T-DT-12, T-DT-14.
- [x] **DC-DT-03 명시적 등록과 소유권. 설계 선택.**
  - `attachStore(watch, { name })` / `attachSync(client, { name })` 후보를 사용한다. 기존 `createStore` 호출을 감싼 새 store factory로 교체하지 않는다.
  - 같은 session에서 같은 객체를 두 번 등록하면 두 번째 호출은 명확한 중복 오류로 거절한다. 같은 이름의 다른 객체는 ID로 구분한다. 서로 다른 session은 독립적으로 연결할 수 있다.
  - attach는 detach 함수를 반환한다. detach/dispose는 멱등이고 앱의 store·query handle을 dispose하지 않는다. 전역 자동 탐색은 없다.
  - 검증: T-DT-01, T-DT-09, T-DT-13, M-DT-06.
- [x] **DC-DT-04 성공한 commit의 진단을 기존 onWrite와 분리. 설계 선택.**
  - 기존 `onWrite`는 검증을 거쳐 commit 전에 실행되며 쓰기를 거절할 수 있다. 이를 바꾸거나 DevTools callback을 그대로 여기에 붙이지 않는다.
  - 새 계측은 commit 직후, 해당 쓰기가 subscriber를 실행하기 전에 진단 레코드를 만든다. 공개 listener 전달은 microtask로 미뤄 예외를 격리한다. listener를 commit 경로에서 직접 호출하지 않는다.
  - 거절된 쓰기에는 commit 이벤트가 없다. commit 뒤 subscriber 오류가 나도 이미 반영된 쓰기는 이력에 남는다.
  - 검증: T-DT-02, T-DT-03, T-DT-08.
- [x] **DC-DT-05 쓰기·batch·구독 실행을 다른 사건으로 기록. 설계 선택.**
  - 모든 성공한 setter를 보존한다. nested batch는 바깥 batch ID로 묶고 마지막 알림과 연결한다. batch 안에서 오류가 났다고 이미 성공한 setter를 롤백한 것으로 기록하지 않는다.
  - manual-sync 쓰기는 즉시 기록하지만 callback 실행은 실제 `sync()` 때 기록한다. 여러 쓰기와 알림의 관계는 cause 목록/그룹으로 표현한다.
  - 검증: T-DT-04, M-DT-03.
- [x] **DC-DT-06 표시 전용 값 표현. 설계 선택.**
  - 경로는 string/symbol segment 배열을 기본으로 하며 `NAVI` 문자열을 파싱하지 않는다. 같은 설명의 서로 다른 symbol은 session ID를 부여해 구분한다.
  - 저장값은 제한된 Preview 표현이다. getter·`toJSON`·사용자 serializer를 호출해 값을 펼치지 않는다. primitive와 plain data tree 외 값은 타입 표식으로 표시한다. 순환·생략·마스킹을 구별한다.
  - 사용자 Proxy 같은 임의 객체의 reflection 무부작용은 보장하지 않는다. 지원하는 plain tree 범위를 문서화하고 접근 오류를 표시 오류로 격리한다.
  - 검증: T-DT-05, T-DT-08, M-DT-02, M-DT-07.
- [x] **DC-DT-07 보관량 제한과 관측 공백 표시. 설계 선택.**
  - 초안 기본값: 이력 최대 200건이면서 직렬화된 Preview 포함 이력 합계 1 MiB 이하, 전달 대기 최대 1,000건. 하나의 값 Preview는 depth 6·노드 1,000개·UTF-8 64 KiB 중 먼저 닿는 한도로 자른다. 정확한 heap 크기를 보장하는 수치는 아니다.
  - 이력은 오래된 항목부터 제거한다. queue overflow는 drop 횟수와 gap을 남기고 현재값/구독 snapshot을 다시 읽는다. 완전한 이벤트 재생을 주장하지 않는다.
  - 마스킹은 저장 전에 적용하며 상태값을 localStorage에 남기지 않는다. pause 중 이력은 수집하지 않고 resume 시 현재값과 gap을 표시한다.
  - 검증: T-DT-08, T-DT-09, M-DT-06, M-DT-07.
- [x] **DC-DT-08 구독 실행 이유만 설명. 설계 선택.**
  - core의 실제 구독 ID·현재 경로·실행 횟수·변경이 확인된 경로를 사용한다. 경로가 후보였다는 이유만으로 callback 실행을 기록하지 않는다.
  - 컴포넌트명은 자동 추정하지 않는다. 첫 버전은 `subscription #id`를 사용한다. 프레임워크 commit/render 횟수와 구별해 화면에 표시한다.
  - 검증: T-DT-06, T-DT-13, M-DT-04.
- [x] **DC-DT-09 Sync는 기존 메타데이터 경계 준수. 설계 선택.**
  - 네 공개 메서드만 이용한다: `inspectCache`, `subscribeCache`, `inspectMutations`, `subscribeMutations`. query를 새로 열어 payload를 가져오지 않는다.
  - 종료 작업 이력은 도구가 소유한다. `owners === 0`을 캐시 삭제/누수로 해석하지 않으며 관측 phase를 서버 성공·재전송 허가로 해석하지 않는다.
  - 검증: T-DT-07, M-DT-05.
- [x] **DC-DT-10 브라우저 패널은 명시적 mount. 설계 선택.**
  - 후보 구현은 작은 DOM renderer와 ShadowRoot다. 호스트 앱에 React/Vue 런타임을 추가하지 않는다. 스타일·이벤트·접근성을 별도 검증한다.
  - 패널 진입점도 import만으로 document/window를 읽거나 DOM을 만들지 않는다. mount는 브라우저에서만 호출하고 잘못된 host는 명확한 오류로 알린다.
  - 검증: T-DT-11, T-DT-12, M-DT-01, M-DT-08.
- [x] **DC-DT-11 코어 관측 브리지 — 별도 `state-ref/devtools` + 개발 조건부 코어. Phase 0 결정.**
  - A(별도 진입점)와 B(plugin 확장)는 모두 late attach·동일 realm의 다른 core 사본을 관측했다. A를 선택해 journal/draft와 진단의 공개 계약을 분리한다. 관측 함수만 import할 때의 tree-shaking 결과도 비교했으며, 전체 B namespace 크기를 소비자가 항상 지불한다고 해석하지 않는다.
  - 기본 코어의 gzip 3,783 B는 cap 3,800 B에 근접한다. 계측을 항상 포함하는 안은 cap을 넘었다. `development` export 조건에서만 계측 코어를 선택하고 기본 production에서는 제거한다. Vite 개발 해석·production build 및 Node `--conditions=development` 실험 통과. 실제 ESM/CJS 및 Vite consumer 조합은 후속 구현에서 검증했다. 다른 bundler는 아직 확인하지 않았다.
  - 공개 함수는 `observeStore(watch, listener, options?)`, handle은 `snapshot`, `subscriptions`, `disconnect`, `protocolVersion`이다. Phase 0의 [API 초안](./experiments/api-draft.ts)을 거쳐 Phase 1의 [실제 공개 타입](../../packages/state-ref/src/devtools/types.ts)과 [소비자 타입 검사](../../packages/state-ref/test/devtools-types.ts)를 만들었다. 현재 브랜치의 미출시 API이며 npm 3.2.2에서 제공한다는 뜻이 아니다.
  - 일반/manual-sync root watch와 동일 realm·프로토콜 1의 다른 core 사본을 지원한다. attach 전 ref도 관측한다. computed/combineWatch/shared wrapper는 거절하고 shared의 원래 watch를 등록하도록 안내한다. 구버전·기본 production 코어·다른 프로토콜도 기존 앱을 수정하지 않고 연결 오류로 거절한다.
  - 소유 코어/브리지만 내부 자료구조를 해석한다. 공개 listener·recorder·UI에는 불변 Preview/구독 DTO만 전달한다. 실험의 raw-table handshake는 공개 프로토콜이 아니며 그대로 제품에 복사하지 않는다. 최종 wire v1은 해당 타입의 읽기 전용 결과만 내보낸다.
  - 검증: T-DT-01/02/06/10/12/13의 Phase 0 부분 결과는 [실험 기록](./experiments/README.md). 실제 배포·프레임워크 결과는 IMPLEMENT의 최종 기록을 따른다.
- [x] **DC-DT-12 활성화 비용·호환 범위 — 아래 예산과 측정법을 채택. Phase 0 결정.**
  - 최소 core **3.3.0**, DevTools **0.1.0**, core peer **`^3.3.0`**, protocol **1**로 브랜치 메타데이터를 확정했다. 기존 npm core 3.2.2에는 브리지가 없다. Sync 통합은 현 메타데이터 API가 있는 **`@stateref/sync ^0.3.1`**을 optional peer로 계획하며 미설치 시 core 관측을 막지 않는다. 아직 npm에 발행하지 않았다.
  - Node 20.3.0/pnpm 9.12.3, 같은 소스·bundler·fixture로 원본/production/개발 미연결/개발 연결을 비교한다. 5회 워밍업 뒤 21회, 순서 순환, median/p95를 기록한다. 초기화·연결·강제 GC는 시간 밖, 쓰기와 microtask 전달은 시간 안이다. 벤치 외 작업을 동시에 돌리지 않는다.
  - 기본 core gzip cap **3,800 B**와 기존 bench 기준은 유지한다. 추가 gzip 목표: 개발 core 전체 의존 **6,500 B**, recorder 전체 의존 **10 KiB**, panel+recorder 전체 의존 **30 KiB**(이후 기본 core는 DC-PERF-04에서 4,100 B, 개발 core는 DC-DT-14에서 8,500 B, 개발 core+recorder는 DC-DT-14에서 11.5 KiB로 조정). 최종 UI 포함 측정은 아래 실행 기록과 VALIDATION_RESULTS.json에 보관했다. 개발 core는 Phase 1에서 아래 근거로 예산을 개정했다.
  - 개발 미연결의 500 writes는 원본 median + **1 ms** 이내, 10,000 writes는 원본 + **5 ms** 이내. 개발 연결 500 writes(1,600 idle 구독)는 median **5 ms**/p95 **16 ms** 이내, 10,000 primitive writes+전달은 median **50 ms**/p95 **100 ms** 이내. 읽기 50,000회(depth 8/32)는 각 median이 원본 × **1.15 + 1 ms** 이내다.
  - 실제 recorder에도 같은 workload를 적용한다. 패널 표시 중에는 별도 Chromium fixture에서 입력→DOM 반영 p95 **100 ms** 이내를 목표로 한다(기록 200개·한 화면 최대 100행, 21회). 기기·브라우저를 기록하고 prototype의 no-op listener 수치와 혼용하지 않는다.
  - 10,000회 쓰기에서 DC-DT-07의 queue/history/Preview 한도와 gap 복구, 20회 수명 반복 뒤 남은 source/listener/DOM 0을 검사한다. byte 한도를 heap 상한으로 오해하지 않으며 GC/heap 증거는 Phase 5/6 및 M-DT-06에 남긴다.
  - 검증: T-DT-00/08/10/13, M-DT-06. 초과하면 구현을 줄이고 재측정한다. 조용히 cap을 올리지 않는다.
- [x] **DC-DT-13 JSX에 놓인 ref 경고 — 개발 코어가 연결 없이 직접 낸다. 이슈 [#32](https://github.com/superlucky84/state-ref/issues/32) 1절의 일부, 2026-12-23 결정.**
  - `<p>{ref.user.name}</p>`는 React에서 오류 없이 빈 화면이 된다. 개발 코어가 경로를 담은 `console.warn`을 스토어·경로마다 한 번 낸다. DevTools 연결이나 recorder와 무관하고 이벤트를 만들지 않는다. 구현은 `internal/devtools-render.ts`.
  - **stack 수집 금지의 예외다.** React가 ref를 그리려는 것인지 넘겨받기만 한 것인지는 누가 읽었는지로만 구분된다. 그래서 `Symbol.iterator`를 읽을 때 stack을 만들어 React 내부 함수 이름과 비교하고 버린다. 저장하거나 이벤트에 싣지 않는다. 쓰기와 `.value` 읽기에서는 만들지 않는다.
  - React가 함수 이름을 바꾸면 경고가 사라질 뿐 앱 동작은 바뀌지 않는다. 이름은 React 18.0~19.3에서 확인했고, 버전별 stack은 `tests/core/render-warning.ts`에 고정했다.
  - 경고하지 않는 경우: `React.Children.map`/`toArray`를 거친 ref, React 19의 `<title>`, Preact 서버 렌더링. Preact 클라이언트, Vue의 `h()`, Solid 클라이언트, Lithent는 이미 예외를 던진다.
  - 비용(Node 24.19.0, jsdom, 1,000행 재렌더, 11회 median의 3라운드 최솟값, 변경 전 → 후):

    | 경우 | React 19.3.1 | React 18.3.1 |
    |---|---|---|
    | ref를 `children`으로 전달 | 6.6 → 6.4 ms | 5.2 → 19.6 ms |
    | ref를 prop으로 전달 | 5.6 → 6.1 ms | 3.9 → 3.8 ms |
    | `.value` 누락 | 6.3 → 7.7 ms | 8.0 → 8.5 ms |
    | `[...ref.list]` 순회 | 4.8 → 4.9 ms | 4.1 → 4.3 ms |

    React 18은 엘리먼트를 만들 때도 iterator를 읽어 `children` 전달에만 비용이 남는다.
  - 크기: production core 4,044 B로 산출물이 바이트까지 같다. 개발 core 6,981 B, cap 7,000 B(DC-PERF-04) 유지. 남은 여유가 19 B이므로 다음 개발 전용 진단은 cap을 먼저 결정해야 한다(DC-DT-14에서 결정).
- [x] **DC-DT-14 구독하지 않은 ref를 읽어 화면이 멈춘 컴포넌트 경고 — 값이 바뀌었는데 다시 그려지지 않았을 때만 낸다. 이슈 [#32](https://github.com/superlucky84/state-ref/issues/32) 1절의 "subscription misuse diagnostics", 2026-12-24 결정.**
  - `watch().user.name.value`를 컴포넌트 본문에서 읽으면 첫 값만 그려지고 이후 변경을 따라가지 않는다. 개발 코어가 경로와 컴포넌트의 stack 한 줄을 담은 `console.warn`을 스토어·경로마다 한 번 낸다. 구현은 `internal/devtools-read.ts`.
  - **읽는 순간에는 경고하지 않는다.** 커넥터도 draft, computed, sync 뷰를 처음 그릴 때는 구독 전의 ref로 읽고 곧바로 구독한다. 읽기만 보면 올바른 코드와 구분되지 않는다. 그래서 그리는 중의 읽기를 적어 두고, 값이 바뀐 뒤 100 ms 안에 같은 컴포넌트가 다시 읽지 않을 때만 보고한다.
  - **draft와 query가 내주는 ref도 구독하지 않은 것으로 본다.** `draft.ref`, `draft.watch()`, `query.ref`, 각 상태 ref는 내부에서 `watch(() => signal)`로 만든 것이라 겉으로는 구독돼 있지만, 그 구독은 끝내는 일만 하고 아무에게도 변경을 알리지 않는다. 매개변수가 없는 콜백의 구독을 이 부류로 판정한다. 커넥터의 콜백은 매개변수를 받는다. 매개변수 없는 콜백으로 직접 만든 훅도 이 부류에 들지만, 변경을 따라오므로 보고되지 않는다.
  - **stack 수집 금지의 두 번째 예외다.** 누가 읽었는지는 stack으로만 알 수 있다. `renderWithHooks`(React 18~19)와 `renderComponentRoot`(Vue 3) 바로 위의 프레임을 컴포넌트로 본다. 함수 이름이 바뀌면 경고가 사라질 뿐 앱 동작은 바뀌지 않는다. 쓰기에서는 만들지 않는다.
  - 보고하지 않는 경우: `useState`·`useReducer`·`useMemo`의 콜백과 `useSyncExternalStore`의 snapshot, `createDraft`처럼 `create…` 함수 안의 읽기, 한 번이라도 변경을 따라온 컴포넌트, 값이 `undefined`가 된 경로, 읽은 뒤에 구독이 끝난 ref(컴포넌트가 화면을 떠났거나 draft가 닫힘), 서버 렌더링. React 클래스 컴포넌트와 Preact·Solid·Svelte·Lithent는 감지하지 않는다.
  - 알고 받아들인 한계. stack만으로는 멈춘 화면과 구분할 수 없어 보고된다.
    - 첫 값만 필요해 본문에서 읽는 코드: `useState(watch().name.value)`, `defaultValue={watch().name.value}`, `ref.current ??= watch().name.value`. 메시지가 `useState(() => ...)`로 옮기라고 안내한다.
    - `watch()`의 ref를 본문에서 읽는 컴포넌트가 첫 변경 전에 화면을 떠난 경우.
    - 변경 뒤 100 ms가 지나서야 다시 그려지는 컴포넌트(오래 걸리는 transition, debounce, `act`가 붙잡은 렌더).
  - 비용 상한: 경로마다 컴포넌트를 찾지 못한 stack 5회, 따라오는 것을 확인한 컴포넌트의 stack 약 100회, 스토어마다 stack 2,000회. 다 쓰면 그 스토어의 보고를 멈춘다. 측정(Chromium, React 19.3.1, 9회 median의 3라운드 최솟값, 변경 전 → 후):

    | 경우 | 시간 |
    |---|---|
    | 컴포넌트 밖에서 구독하지 않은 ref 읽기 50,000회 | 4.0 → 4.6 ms |
    | 컴포넌트 밖에서 서로 다른 경로 1,000개를 10번씩 읽기 | 3.0 → 20.9 ms |
    | 구독한 ref 읽기 50,000회 | 4.9 → 5.9 ms |
    | 연결된 1,000행 첫 렌더 | 9.7 → 9.5 ms |
    | draft에 연결된 1,000행 첫 렌더 | 32.4 → 60.5 ms |
    | 연결된 행에 쓰기 500회 | 1.7 → 2.0 ms |
    | 잘못 읽는 1,000행 첫 렌더 | 7.5 → 31.8 ms |
    | 잘못 읽는 1,000행이 있을 때 쓰기 500회 | 1.4 → 28.5 ms |

    같은 ref를 되풀이해 읽는 비용은 DC-DT-12의 예산(× 1.15 + 1 ms) 안이다. 올바른 코드에서 예산을 넘는 경우는 둘이고, 둘 다 stack 상한 때문에 스토어마다 한 번으로 끝난다. 컴포넌트 밖에서 서로 다른 경로를 많이 읽을 때(최대 stack 2,000회, 약 18 ms)와 draft에 연결된 컴포넌트를 처음 그릴 때(필드마다 stack 한 번, 1,000행에 약 28 ms)다. 나머지 비용은 잘못 읽는 코드에 남는다.
  - **크기와 cap:** production core는 산출물이 바이트까지 같다(4,044 B, cap 4,100 B 유지). 개발 core는 7,863 B가 되어 개발 cap만 **7,000 B → 8,500 B**로 올린다. 개발 코어는 배포 번들에 들어가지 않으므로 상한의 목적은 무심코 커지는 것을 막는 데 있다. 여유 637 B는 비슷한 크기의 진단 하나를 더 담을 정도다. 개발 core를 포함해 재는 core+recorder 합산도 9,857 B에서 10,768 B가 되어(core가 늘어난 만큼), 합산 cap도 개발 cap과 같은 폭인 약 1,500 B를 올려 **10 KiB → 11.5 KiB**로 한다. recorder 단독(3,381 B, 10 KiB)과 panel 포함(30 KiB) cap은 그대로다.
  - 이슈 1절의 나머지: 문자열·숫자 변환은 모든 빌드에서 이미 경로를 담은 예외를 던진다. `===` 비교와 조건식은 Proxy가 가로챌 수 없어 `state-ref/eslint`가 맡는다.
  - 검증: `connect-react`의 `stale-read.tsx`, `connect-vue`의 `stale-read.test.ts`(실제 프레임워크), 코어의 `stale-read-warning.ts`(버전별 stack과 비용 상한). Chromium에서 React 18.0·18.2·19.0·19.1·19.2·19.3을 확인했다.

## 2. 구조와 책임

```mermaid
flowchart LR
  Core[core의 선택적 진단 producer] --> Bridge[버전 있는 읽기 전용 관측 경계]
  Bridge --> Recorder[DevTools session / recorder]
  Sync[Sync 공개 메타데이터 API] --> Adapter[Sync adapter]
  Adapter --> Recorder
  Recorder --> Panel[앱 내 패널]
  Recorder -. 후속 후보 .-> Redux[Redux DevTools adapter]
```

| 계층 | 책임 | 하지 않는 일 |
|---|---|---|
| 코어 producer/bridge | commit·구독 실행·해제 시점 계측, 현재 snapshot, 미연결 fast path | 이력 UI, 값 편집, stack 수집(DC-DT-13·14의 경고 판정만 예외), 원격 전송 |
| recorder | session ID, bounded history, Preview·마스킹·필터, 진단 상태, 수명 | 새 앱 구독 생성, store/query 소유권 획득 |
| Sync adapter | client별 초기 snapshot과 두 이벤트 스트림 연결 | cache warm-up, refetch, mutation 재실행 |
| panel | 현재 상태·이력·구독·Sync 탭과 검색·pause·clear | 앱 상태 수정, 스토어 복원, 서버 작업 실행 |

코어 브리지 이외의 대부분 구현은 신규 `packages/devtools/` 후보에 둔다. 코어 계측은 `core`, `proxy`, `connectors/collector`, `connectors/runner`, `batch`에 최소한으로 들어갈 수 있다. 기존 draft/plugin journal은 그대로 두며 Sync 내부 계측을 추가하지 않는 것이 첫 안이다. 관련 예제와 소비자 번들 검증은 `examples/`와 `scripts/`의 기존 장치를 확장한다.

## 3. 이벤트와 snapshot 계약

브리지의 실제 공개 타입은 DC-DT-11의 소스가 기준이며 session/Sync 이벤트는 Phase 2/3에서 구체화한다. Phase 2부터 write/subscription-run/subscription-changed/subscription-ended/gap을 발행한다. dependency 추가·재수집·오류 복구는 microtask에서 합쳐 최종 snapshot으로 전달한다. `observedRuns`는 attach 이후 관측한 initial+update 호출 수이며 렌더 횟수가 아니다.

| 레코드 | 필수 정보 | 의미 |
|---|---|---|
| store-attached | source ID, name, capability, 관측 시작 시점 | attach 전 기록은 없다. 기존 구독은 현재 snapshot으로만 보인다. |
| write | source sequence, event ID, path, before/after Preview, optional batch ID | 성공한 직접 대입. action 이름 대신 경로를 기본 표시한다. |
| subscription snapshot | subscription ID, 현재 dependencies | attach 시점과 queue gap 뒤의 현재 상태. 과거 subscribe 시점은 추정하지 않는다. |
| subscription-run | subscription ID, changed paths, cause IDs/group 또는 unknown | 실제 callback 호출. 초기 실행은 update와 구분한다. |
| subscription-ended | subscription ID | 이후 읽기로 구독이 되살아나지 않는 기존 계약을 보존한다. |
| sync-cache / sync-mutation | client ID, 기존 public event의 메타데이터 | source별 이벤트 순서는 보존하되 코어와 Sync의 인과관계를 시각만으로 만들지 않는다. |
| diagnostic / gap | 종류, 누락 건수 또는 범위, 복구 상태 | capture 실패·queue overflow·pause·미지원 protocol을 숨기지 않는다. |

- 현재값 snapshot과 이력은 별개다. 선택한 store의 현재값은 요청 시 읽고, 이력은 해당 쓰기의 before/after를 보관한다. 매 쓰기마다 모든 store의 전체 트리를 복제하지 않는다.
- Preview는 JSON 문자열화에 의존하지 않는 tagged value다. `undefined`, `NaN`, bigint, symbol, 누락, 잘림을 서로 구분한다. symbol ID와 경로 표식은 보존하되 원본 객체를 외부 listener에 넘기지 않는다.
- commit 직후 before/after의 제한된 표현을 확정해야 재진입 쓰기가 과거 값을 바꾸지 않는다. 사용자 callback 없는 캡처를 기본으로 하며 실패하면 진단만 남긴다. 임의 raw object 직접 변경은 setter 이벤트로 추적되지 않는다.
- source별 sequence와 session 수신 sequence를 구분한다. Sync 이벤트는 이미 microtask에서 전달되므로 다른 source와의 정확한 발생 순서를 wall clock으로 보장하지 않는다.
- runner의 기존 비교에서 바뀐 것으로 확인한 경로를 사용한다. DevTools 때문에 getter를 추가 실행하거나 판정 순서를 바꾸지 않는다. 알 수 없는 원인은 `unknown`으로 표시한다.
- read dependency는 collector가 실제 관리하는 집합이다. `trackDeps: false`에서는 경로가 누적될 수 있고, `true`에서는 재수집 및 예외 시 복구 결과를 그대로 표시한다.
- `subscription-run.cause`의 `flush-group`은 같은 runner flush에 모인 write IDs다. 특정 구독에 대한 정확한 쓰기별 인과관계로 표시하지 않는다. 실제 변경 경로는 별도 `changedPaths`이며, 관측 공백/중간 attach로 그룹을 알 수 없으면 `unknown`이다.
- `disconnect` 후 handle의 snapshot/구독 조회는 명확한 오류로 거절하고 source를 붙드는 참조를 해제한다. Phase 1은 queued delivery 취소·반복 해제·보관된 handle의 source GC를 검증했다. 실제 앱 HMR/reload와 panel teardown을 추가 검증했으며 사람의 heap 검토는 미수행이다.
- `redact`는 정적 경로 목록이며 캡처 전에 적용한다. 앱 callback을 commit 경로에서 실행하지 않는다. 서로 다른 연결의 마스킹 정책이 섞이지 않는지 core/session 테스트로 검증했다.

## 4. 수명과 사용 예시

Phase 1의 low-level API는 이 브랜치를 빌드한 **개발 조건의 core**에서 실행할 수 있다. Vite 개발 모드는 조건을 선택하며 Node는 `--conditions=development`가 필요하다. adapter는 ESM이며 기존 core/batch의 ESM·CJS API는 유지한다.

```ts
import { createStore } from 'state-ref';
import { observeStore } from 'state-ref/devtools';

const watch = createStore({ count: 0, token: 'fixture' });
const observation = observeStore(watch, event => console.log(event), {
  redact: [['token']],
});
const current = observation.snapshot(); // 불변 tagged Preview
watch().count.value += 1; // commit은 동기, listener 전달은 microtask
observation.disconnect(); // 멱등; 이후 snapshot/subscriptions는 오류
```

앱 배포 코드에서는 `import.meta.env.DEV` 같은 빌드 조건 안에서 adapter를 동적으로 import한다. production core에 연결하면 개발 조건을 안내하는 오류를 낸다. `gap` 수신자는 현재 snapshot/구독을 다시 조회할 수 있다. snapshot 자체의 접근 실패는 Preview의 `capture-error`로만 표시하므로 gap→snapshot 재조회가 무한 이벤트 루프를 만들지 않는다. 첫 flush는 attach 전에 누적된 쓰기를 알 수 없어 원인을 보수적으로 `unknown`으로 표시한다.

아래 session/panel API는 브랜치 구현을 기준으로 한다. watch/client는 호출자가 소유한다. 완전한 실행 예제는 packages/devtools/README.md에서 추출해 실제 배포 선언과 컴파일 검증한다.

```ts
// 후보 형태: 앱의 개발용 bootstrap에서만 실행
const tools = createDevtools({ maxEvents: 200, maxHistoryBytes: 1_048_576 });
const detachStore = tools.attachStore(watch, { name: 'cart' });
const detachSync = tools.attachSync(client, { name: 'api' });
const unmount = mountPanel(tools, { target: document.body });

// 개발 앱/HMR 수명이 끝날 때
unmount();
detachSync();
detachStore();
tools.dispose();
```

| 동작 | 기록 | 앱 | 도구 자원 |
|---|---|---|---|
| 패널 접기 | 계속 | 그대로 | DOM 갱신을 멈추고 명시적인 기록 중 표시를 남긴다. |
| pause / resume | pause 구간 생략, resume snapshot | 그대로 | pending queue를 비우고 gap 기록. |
| clear | 과거 이력만 삭제 | 그대로 | 현재 snapshot과 등록은 유지. |
| unmount | session이 살아 있으면 계속 | 그대로 | panel listener·DOM·예약 렌더 제거. |
| detach | 해당 source의 수집 종료 | dispose하지 않음 | bridge listener·pending source 참조 제거. 기존 Preview 이력은 한도 내 유지. |
| tools.dispose | 모두 종료 | dispose하지 않음 | 모든 listener·queue·ID registry·snapshot·이력·연결된 panel 제거. |

모든 view는 recorder를 관측하며 앱의 `watch`를 재사용해 자신을 그리지 않는다. source teardown과 UI repaint를 섞어 화면이 멈춘 상태를 정상 결과로 오인하지 않게 한다. disposed session에 새 attach는 오류로 거절하고, 이미 해제된 callback은 무시한다.

## 5. 패널 정보 구조

1. 대상 목록: 등록 이름 + ID + 종류(core/sync), 연결 상태. 이름이 같아도 합치지 않는다.
2. 상태 탭: 선택한 core store의 현재 Preview와 경로 검색. 새 값 읽기와 pause 중인 이력을 구분한다.
3. 이력 탭: write 목록, 경로·전후 차이, batch 그룹, 관측 공백. 선택은 표시만 바꾸고 앱 상태를 복원하지 않는다.
4. 구독 탭: subscription ID, 경로 집합, update 실행 횟수, 마지막 cause. '컴포넌트 렌더 횟수'라는 이름을 사용하지 않는다.
5. Sync 탭: query key, kind, owners, status/fetchStatus, dirty/conflicts/unconfirmed, mutation phase/attempt/linkedKeys와 관측한 종료 이력. payload·오류 원문은 미지원으로 설명한다.

키보드로 열기/닫기/탭/검색/이력 선택이 가능해야 한다. focus를 패널 안에 가두지 않으며 닫으면 실행한 버튼으로 돌려준다. 긴 값·좁은 화면·앱의 강한 전역 CSS를 M-DT-08에서 확인한다.

## 6. 남은 검증과 진행 조건

### 공통 편의 API와 Sync — U-DT-13~15, 구현 계약

**U-DT-15의 구현 계약이다.** 과거 배포 준비 결과는 이 기능 이전의 증거이며, 새 실행 결과는 IMPLEMENT 12절과 AUTO_VALIDATION.json에 기록한다. `@stateref/devtools/auto`의 `devtools(target, options?)`와 `stopDevtools(target?)`를 추가한다. `devtools`는 입력의 정확한 타입과 참조를 반환한다.

```ts
import { devtools } from '@stateref/devtools/auto';

const cartWatch = devtools(createStore({ count: 0 }), {
  name: 'cart', enabled: import.meta.env.DEV,
});
const client = devtools(createSyncClient(), {
  name: 'API', enabled: import.meta.env.DEV,
});
// 기존 connector 코드 유지: useSyncQuery(client, options) 등.
```

- [x] **등록 단위:** 일반 root watch와 Sync client를 같은 사용자 동작으로 등록한다. Sync는 query/handle/display ref/각 hook을 다시 감싸지 않고 client를 한 번 등록한다. 공개 메타데이터 범위의 query·infinite cache·mutation 사건을 기존 어댑터로 모은다.
- [x] **동일 참조/타입:** 입력한 watch/client 자체를 반환한다. 새로운 proxy나 client를 만들지 않고 제네릭·overload·메서드/선택 타입을 유지한다. 실제 React connector는 client 참조 동일성을 검사하므로 이것이 호환성 조건이다.
- [x] **기존 connector 사용법:** React/Preact의 `useSyncQuery`, Vue의 getter options, Solid/Lithent의 `createSyncQuery`, Svelte의 고정/Readable options를 유지한다. connector마다 DevTools 전용 설정·Provider·별도 entry를 요구하지 않는다. 각 화면의 구독과 해제는 기존 connector가 소유한다.
- [x] **관측의 의미:** 같은 client를 두 화면에서 써도 도구 등록은 하나다. 패널은 일반 store와 여러 client를 구분해 한 곳에 모은다. 관측이 query를 만들거나 owners·READ/WRITE 호출·retry/캐시 수명을 바꾸지 않는다. query data·mutation input/response·오류 원문을 새로 수집한다고 약속하지 않는다.
- [x] **선택 의존:** 공통 편의 계층은 DevTools 패키지에 둔다. core·Sync·connector의 필수 runtime dependency로 DevTools를 추가하지 않는다. core만 쓰는 앱에는 Sync 설치를 요구하지 않는다. 현재 구조적 `InspectableSyncClient` 계약을 활용한다.
- [x] **비활성/서버:** disabled 및 production 기본 경로는 입력 참조를 그대로 반환하며 관측 메서드·DOM·listener를 호출하지 않는다. production 번들에서 recorder/panel 제외를 실제 산출물로 검증한다. SSR의 request별 client를 전역 session에 등록하지 않는다.
- [x] **IC-AUTO-01 수명:** 브라우저 document별 protocol 1의 공유 manager를 개발 전용 symbol slot으로 관리한다. 동일 realm의 SDK 사본도 등록/패널 하나를 공유한다. 실제 객체 참조로 중복을 구분하며 이름만 같은 대상은 별개다. 동일 target/같은 설정은 idempotent하며, 충돌하는 명시적 name/redact 설정은 거절해 마스킹 설정을 조용히 무시하지 않는다. 첫 설정은 복사해 고정한다. 한도는 기본 recorder의 100 sources다.
  - 선택적 `hot: import.meta.hot`은 해당 모듈의 자동 해제 lease를 등록한다. 같은 hot context의 중복 호출은 lease 하나다. 여러 모듈의 lease는 각각 종료하며, 마지막 lease가 끝나면 해당 source를 해제한다. hot 없는 등록은 명시적 `stopDevtools(target)` 또는 페이지 종료까지 유지한다. 일반 full reload는 새 document에서 시작한다. 서로 다른 hot context의 callback이 이미 종료된 새 등록을 제거하지 않게 한다.
  - `stopDevtools(target)`은 해당 대상의 모든 lease를 해제하고, 인자 없는 호출은 모든 auto 등록을 종료한다. 마지막 source 종료 시 recorder/history/panel·DOM 대기 listener를 모두 해제한다. 보관한 hot callback도 종료된 target을 붙들지 않는다. 고급 headless SDK의 독립 session은 건드리지 않는다.
- [x] **IC-AUTO-02 환경/부트스트랩:** `./auto`는 development 조건에서만 활성 entry를 선택하고 기본 export는 runtime import가 없는 no-op이다. 기본 entry는 `enabled: true`로도 활성화되지 않는다. 개발 entry의 enabled 기본값은 true이며 false/SSR에서는 대상/관측 메서드를 읽지 않고 원본을 반환한다. 처음 성공한 등록의 `panel` 옵션으로 target/layout을 정하고, 나중에 명시한 충돌 옵션은 거절한다. panel은 동적으로 import하며 DOM 준비 후 mount한다. 종료/교체 후 늦게 완료한 import는 mount하지 않는다. UI import/mount 오류는 고정된 진단만 남기고 앱에 전파하지 않는다.
  - 기본 helper의 gzip 증분 cap은 같은 core 소비자 대비 **128 B**다. 개발 core+auto+panel 전체는 기존 **30 KiB** cap을 적용하며 기존 core/recorder 한도를 완화하지 않는다. `auto-bundle.mjs`가 실제 패키지 export로 빌드하고 production 코드의 recorder·DOM 의존 제외와 원본 쓰기 동작까지 확인한다.
  - Vite와 Node 조건 해석을 실제 fixture로 검증한다. Node/SSR의 auto entry는 비활성이며 headless 기록은 기존 SDK를 사용한다. Vite 외 bundler의 자동 조건 선택을 검증 없이 지원한다고 주장하지 않는다. `enabled: false`만으로 임의의 bundler에서 tree-shaking을 보장하지 않는다.

검증 계획: 원본/반환 객체의 `===`와 정확한 공개 타입, 같은 client/서로 다른 client/동일 이름 분리, 동일 query 두 화면의 owners·요청 수 불변, mutation 종료/실패 이력, 선택적 Sync 미설치, server import/request 격리, production 미포함, 여섯 connector의 key 전환·unmount·StrictMode 및 Svelte Readable options. 기존 off/on trace·byte 한도·수명 기준을 유지한다.

### 배포 준비 — U-DT-12

- [x] 2026-10-26 npm registry 조회: core latest 3.2.2, DevTools 미등록(404). 브랜치의 core 3.3.0/DevTools 0.1.0은 미발행이며 이번 출시 대상이다. 이미 준비한 버전을 다시 올리지 않는다. source/API가 그대로인 Sync 0.3.1과 여섯 connector는 이번 발행에서 제외한다.
- [x] 두 대상에 public registry/access를 명시하고 신규 DevTools에 MIT license·repository·author 메타데이터와 LICENSE를 포함한다. DevTools core peer `^3.3.0`, 선택적 Sync peer `^0.3.1`을 유지한다. root와 docs/examples는 private다.
- [x] 사용자가 검증된 feature 브랜치에서 core→DevTools 순서로 npm에 발행한 뒤 main에 병합해 Pages를 갱신하는 절차를 `docs/RELEASING.md`에 둔다. 실제 발행에는 git 검사와 명시적 publish branch를 사용한다. 이미 성공한 버전은 재발행하지 않는다.
- [x] 공개 가이드는 특정 버전의 사용법으로 정리해 출시 뒤 남을 미출시 표기를 제거한다. 실제 발행 완료 여부는 IMPLEMENT와 registry로 구분한다. 데모 명령은 현재 checkout을 사용해 브랜치 삭제에 의존하지 않는다.
- 검증: Node24 전체 gate, 실제 pack 두 개의 export/declaration/LICENSE/peer/workspace 치환 확인과 tarball 소비자 smoke, publish dry-run, docs build 및 변경 문서 예제. 실제 registry mutation은 하지 않는다.

### 토글 버튼 위치 — U-DT-18

- [x] **IC-POS-01 API/배치:** `PanelOptions.buttonPosition?: ButtonPosition`과 공개 타입 `ButtonPosition`을 추가한다. 값은 `top-left`, `top-right`, `bottom-left`, `bottom-right`다. floating 패널을 접은 launcher에만 적용하며 펼친 패널은 기존 오른쪽 아래 배치를 유지한다. inline은 기존 컨테이너 안에서 접고 펼치며 위치 설정 UI를 표시하지 않고 위치 옵션을 배치에 적용하지 않는다. auto의 panel 복사·검증·초기 설정 충돌 검사에도 같은 옵션을 포함한다.
- [x] **IC-POS-02 UI/수명:** floating 패널 header의 Settings disclosure에서 Toggle button position을 선택한다. 키보드로 조작할 수 있고 Escape는 열린 설정을 먼저 닫아 Settings로 focus를 돌린다. Hide/접기 시 설정도 닫고 이동한 launcher에 focus를 둔다. 위치 변경은 recorder/선택 source/이력을 재생성하지 않는다. listener는 기존 panel abort 수명에 포함한다.
- [x] **IC-POS-03 기억/환경:** mount 때 유효한 localStorage 선택 → 초기 buttonPosition 옵션 → bottom-right 순서로 선택한다. 같은 origin에서 `@stateref/devtools/button-position/v1`에 네 enum 중 하나만 저장하고 앱 값·이력은 저장하지 않는다. 초기 mount는 저장하지 않으며 UI 변경 때만 기록한다. 저장소 getter/read/write 오류나 잘못된 기존 값은 무시하고 패널은 계속 동작한다. import·production·disabled·SSR에서 저장소에 접근하지 않는다. inline도 저장소에 접근하지 않는다.
- 검증: 실제 브라우저에서 네 모서리의 launcher 좌표·375px 화면·펼친 패널 좌표 불변, UI/키보드·reload 후 기억·저장값/초기 옵션 우선순위·차단된 저장소·inline 및 unmount를 검사한다. auto 옵션 타입/검증/충돌·중복, production no-op/bundle 제외, 선택적 Sync와 기존 여섯 앱을 회귀 검증한다. 기존 core/SDK/UI gzip cap은 유지한다.

### 배포 인계 검증 — U-DT-16

- [x] **IC-REL-01:** Git의 remote fetch 설정이 main/feature만 포함해도 문서 배포 스크립트가 동작해야 한다. `gh-pages`를 명시적인 원격 branch→local remote-tracking refspec으로 fetch한 뒤 기존 detached worktree 흐름을 유지한다. 앱 runtime과 발행 버전은 바꾸지 않는다.
- 검증: 기존 제한된 checkout에서 `deploy:docs --dry-run`의 `origin/gh-pages` 실패를 baseline으로 기록한다. 수정 뒤 실제 사이트 build→임시 worktree→배포 commit→정리까지 완료하고, 실행 전후 원격 `gh-pages` SHA가 같음을 확인한다. npm dry-run은 깨끗한 source에서 git 검사를 켜서 실행한다.
- 운영 상태: npm `whoami`의 ENEEDAUTH는 실제 발행의 인증 blocker다. 로컬 코드 검사나 GitHub 연결을 npm 발행 권한으로 해석하지 않는다. PR을 draft로 준비하고, core/SDK 발행 확인 뒤 main·Pages 순서를 유지한다.

### 사이트 문서 보완 — U-DT-11

- [x] 기존 사이트의 한·영 페이지 구조와 hash routing을 따른다. `/guide/devtools`, `/ko/guide/devtools`를 시작하기 메뉴에 연결하고 Sync 관측 문서에서도 찾을 수 있게 한다.
- [x] 기능 요약 → 6단계 로컬 체험 → 개발용 연결/해제 → headless/Sync → 한도·미지원 범위 순서다. 미출시 core 3.3.0/DevTools 0.1.0과 npm 3.2.2의 차이, production 제외, Vite/Node 개발 조건, inline/floating, 마스킹과 구독 횟수 의미를 설명한다.
- [x] 한·영 페이지는 같은 코드 예제를 import한다. 사이트에 보이는 실제 TypeScript 예제를 기존 문서 예제 검사에 포함해 공개 dist 타입과 Vite의 실제 ImportMeta 선언으로 검사한다.
- 검증: README/사이트/패키지 안내의 일치, 문서 타입/build/lint, 브라우저의 두 언어 직접 주소·메뉴·언어 전환·Sync 관련 링크. 문서 사이트나 npm을 이 작업에서 배포하지 않는다.

### 첫 체험 안내 — U-DT-10

- [x] 기존 별빛 정비소의 `mission.html?devtools=1`에만 공통 개발용 walkthrough를 붙인다. 여섯 프레임워크의 실제 앱 동작은 유지한다. 기본 검증용 화면은 바꾸지 않는다.
- [x] 여섯 단계: 우주선 선택 → 별 모으기로 상태/이력 → 보조 화면과 구독 → 이름 저장과 Sync → 장비 편집/batch → pause/clear와 마무리. 각 단계는 할 행동과 기대 관측을 한 장으로 보여준다. 이전/다음만 주요 이동 수단으로 둔다. 단계 이동은 앱 동작이나 성공 판정을 대신하지 않는다.
- [x] 패널의 선택적 `layout: 'inline'`을 추가해 데모의 안내 옆에 넣는다. 기본 floating 동작은 유지한다. 넓은 화면은 앱과 안내/관측창을 나란히 두고, 좁은 화면에서는 세로로 배치하고 관측창을 접을 수 있게 한다.
- [x] 실제 counter 원본과 loadout 원본을 추가 등록한다. wrapper를 억지로 관측하지 않는다. Sync 화면에는 우주선 이름 payload가 없다는 점을 명시한다. 안내는 등록 이름과 실제 보이는 경로/작업만 사용한다.
- 검증: 여섯 mission의 실제 상태 변경/저장/구독/batch와 안내 이동, 모바일 가로 넘침·키보드·접기, query 없는 화면과 production에서 안내 제외, HMR 뒤 한 개 수명. 설치/실행 명령을 실제 실행해 주소를 확인한다.

### Node 24 개발 기준 — U-DT-09

개발·검증용 Node는 24.19.0, pnpm은 기존 9.12.3으로 고정한다. `.nvmrc`, root/private package의 engine 및 모든 기존 Volta pin을 맞춘다. docs CI는 이미 `.nvmrc`를 읽으므로 같은 버전을 사용한다. gate는 다른 Node major에서 build 전에 안내하고 중단한다. 공개 패키지 전체에 Node 24 runtime engine을 추가하지 않는다. Svelte 5의 CommonJS 경로는 `require(ESM)`을 지원하는 사용자 Node도 필요하며, 이 저장소의 검증 버전은 24.19.0이다. ESM SSR에는 CommonJS가 필요하지 않다.

기존 Node20 결과는 과거 증거이며 삭제하지 않는다. Node24에서 frozen install, 전체 gate와 문서 사이트 build를 실행하고 현재 기준의 결과를 별도 기록한다. packaging에는 Svelte 5 공개 CommonJS connector를 ESM 서버 컴포넌트에서 불러오는 fixture를 추가한다. 실제 값 렌더링, 반복 SSR 뒤 구독 해제, 이후 쓰기의 callback 0회를 확인해 단순 import 성공과 구분한다. 기존 gzip cap과 성능 목표는 그대로 둔다.

### Phase 2 session 계약 — 2026-10-25

신규 `@stateref/devtools`는 ESM headless 패키지다. `createDevtools({ maxEvents, maxHistoryBytes, maxSources })`가 `attachStore`, `getSnapshot`, `inspectStore`, `subscribe`, `pause`, `resume`, `clear`, `dispose`를 제공한다. UI/Sync는 아직 추가하지 않는다. core peer는 계획대로 `^3.3.0`, 작업 중 개발 의존은 `workspace:*`이며 아직 발행하지 않는다.

- 기본 이력 200건/1 MiB, source 100개. 옵션 범위는 events 1~10,000, bytes 256~16 MiB, sources 1~1,000의 유한 정수다. byte는 각 레코드의 UTF-8 JSON 크기의 합이며 메타데이터와 Preview를 포함한다. 배열 래퍼나 실제 heap 수치가 아니다. 오래된 레코드를 먼저 제거하고 한 레코드가 byte 한도를 넘으면 보관하지 않는다. `evicted`/`oversized` 통계로 차이를 표시한다.
- source ID는 session 안에서 유일하다. 같은 watch 중복 attach는 거절하고 같은 이름의 다른 watch는 허용한다. pause/resume으로 bridge 연결이 바뀌면 generation을 올려 과거 구독 ID와 혼동하지 않는다. `observedRuns`는 해당 generation 이후의 관측 호출 수다.
- `getSnapshot`은 불변 metadata/이력이며 앱 값을 읽지 않는다. `subscribe`는 coalesced microtask 알림만 보낸다. `inspectStore(id)`는 요청한 source의 최신 값을 직접 읽어 setter 직후에도 오래된 cache를 반환하지 않는다. 구독 목록은 1,000개 및 직렬화 64 KiB까지 보이고 생략을 명시한다. 현재값 Preview는 기존 64 KiB 제한을 따른다.
- core gap을 받으면 해당 source의 값/구독을 다시 읽어 복구 경계를 확인하고 알린다. 전체 store를 매 쓰기마다 복사하지 않는다. 복구 정보는 계수/마지막 사유이며 현재 UI 값은 `inspectStore`로 읽는다. 이력을 완전한 재생 로그로 주장하지 않는다.
- pause는 모든 bridge를 disconnect해 producer 캡처도 멈춘다. pause 중 최신 값 조회는 짧은 임시 관측을 열고 즉시 닫는다. 이때 구독 ID는 해당 조회에만 유효하므로 inspection generation은 null이다. resume은 새 generation으로 연결하고 누락 건수를 알 수 없는 pause gap을 남긴다.
- clear는 **이미 session이 받은 이력**과 그 보관 통계만 비운다. 아직 core microtask에서 전달하지 않은 이벤트는 이후 수신할 수 있다. source/generation과 앱 상태는 유지한다. 실제 브라우저 버튼 이벤트 전에 기존 microtask는 먼저 끝난다.
- detach는 해당 source만 해제하고 남은 표시용 이력은 한도 안에서 유지한다. 반환한 해제 함수를 보관해도 호출 후 watch를 붙들지 않는다. dispose는 source·이력·대기 알림을 제거하고 최종 빈 상태를 기존 listener에 한 번 알린 뒤 listener도 제거한다. 새 attach/subscribe는 거절한다.
- core의 `subscription-changed`는 collector의 추가/재수집/복구를 microtask에서 합쳐 최종 dependency snapshot으로 보낸다. pending run 참조는 1,000개까지만 보관하고 넘치면 gap으로 알린다. 끝난 구독은 변경 stream으로 부활하지 않는다.

검증: T-DT-01/03/05/06/08/09/10/12. 기본 core 3,800 B·개발 core 6,500 B cap을 유지하고 recorder를 포함한 소비자 gzip은 10 KiB 이하로 검사한다(현재 한도는 DC-DT-14). 실제 개발 산출물의 package consumer, pause/clear 전달 경계, overflow/큰 값, 여러 session, 반복 해제·GC를 확인한다.

### Phase 3/4 연결 계약 — 2026-10-25

`attachSync(client, { name })`와 `inspectSync(id)`를 session에 추가했다. Sync는 optional peer이며 runtime import 없이 네 공개 관측 메서드만 호출한다. 초기 snapshot과 이후 stream을 구분하고 구독 이전에 발생한 사건을 새 이력으로 복제하지 않는다. key는 JSON 표시 문자열로 512자, scope는 256자, linkedKeys는 32개까지 보이며 잘림을 명시한다. payload/input/response/error 필드는 복사하지 않는다. 조회 결과는 목록별 1,000행/64 KiB로 제한하고 mutation 종료 이력은 기존 session 한도에 보관한다.

`@stateref/devtools/panel`의 `mountPanel(tools, { target })`가 ShadowRoot 안에 DOM 패널을 만든다. 구현은 packages/devtools/src/panel.ts가 기준이다. import는 DOM을 읽지 않는다. 상태/이력/구독/Sync 탭, 대상 선택, 경로·이벤트 검색, pause/resume/clear, 접기/펼치기를 제공한다. 한 목록은 100행, 표시 문자열은 한도 안에서 잘라 렌더하며 textContent를 사용한다. 패널은 현재값을 `inspectStore`/`inspectSync`로 읽고 앱의 watch/query를 호출하지 않는다. 갱신은 animation frame으로 합치고 unmount/dispose 때 예약·listener·DOM을 제거한다. 키보드 탭 이동·Escape 접기·focus 복귀와 host CSS 격리를 실제 Chromium에서 확인한다.

별도 fixture에서 headless API와 DOM 패널을 함께 실행하고 Sync 요청/owners·앱 구독 수 불변, overflow·pause gap·마스킹·반복 mount/unmount를 확인한다. React/Preact/Vue/Svelte/Solid/Lithent 앱에서는 같은 panel bootstrap을 연결해 실제 브라우저에서 각각 검증한다. 이 결과를 사람이 확인할 가독성/heap 항목 전체 통과로 대신 표시하지 않는다.

Phase 1(기준 `528b6e998b68104cf5f5722d8ed7eac379838ae2`): `state-ref/devtools`는 ESM의 좁은 adapter로 만들고 개발 코어가 protocol 1의 `observe`를 소유한다. wire 경계에는 읽기 전용 DTO와 handle만 오간다. 실제 개발 core는 Preview/정적 마스킹/queue/gap/해제까지 포함해 의존 chunk를 합친 최종 gzip **6,176 B**다. 실험의 producer shim에만 맞춘 4,500 B 목표를 넘었다. adapter에는 중복 구현을 넣지 않아 308 B이며, production에 남던 TextEncoder 초기화를 연결 시점으로 옮겼다. 읽기 전용 경계를 약화하거나 일부 chunk를 측정에서 빼지 않고 **개발 전용 예산을 6,500 B로 명시적으로 개정**한다. 기본 production 3,800 B cap은 그대로다. 이 결정은 실제 배포 consumer 크기 검사로 고정한다.

Phase 1에서 `snapshot`은 tagged Preview이며 depth 6/노드 1,000개/직렬화 64 KiB를 제한한다. 객체/배열의 생략은 `truncated: true`, 개별 값의 생략은 marker로 표시한다. key 1,024자·경로 64 segments·symbol registry 1,000개 한도를 넘으면 명시적인 `truncated` segment를 쓴다. symbol description은 256자까지다. 원본 객체나 callback을 반환하지 않는다. 정적 redact 경로는 연결마다 독립적으로 적용한다. overflow는 누락된 sequence 뒤에 gap을 전달하며 현재 snapshot 재조회는 소비자가 수행한다. 이력 자동 복구와 subscription-changed 스트림은 Phase 2 책임이다.

Phase 0의 두 결정은 [실험과 측정](./experiments/README.md)으로 닫았다. 생산 소스를 임시 디렉터리에 복제해 계측했으며 앱 런타임이나 package exports를 아직 변경하지 않았다. 표기된 활성화·UI 목표는 제품 통과 결과가 아니다.

Phase 1은 실제 개발/기본 export, 불변 wire protocol, 타입·consumer packaging, capture 실패/gap, 해제 후 참조 제거를 구현했다. core와 `state-ref/batch`가 동일한 개발 런타임을 쓰는지 ESM/CJS 산출물로 확인했고, Vite 개발 해석·production 조건부 import 제외도 통과했다. 실제 6종 앱의 패널/HMR 검증은 이 결과로 대체하지 않는다.

기존 Node 20.3 Svelte CommonJS packaging 실패는 IMPLEMENT의 당시 실행 기록에 보존한다. 이후 U-DT-09에 따라 개발 기준을 Node24.19.0으로 옮겨 전체 gate와 CJS/SSR 렌더·해제를 통과했다. 현재 개발 기준의 결과는 NODE24_VALIDATION.json에 보관한다. 구버전 소비자 런타임의 호환성까지 해결됐다는 의미는 아니다.

Phase 2~7의 Node20 검증: 기본 core 3,785 B/3,800 B, 개발 core 6,428 B/6,500 B, 개발 core+recorder 9,302 B/10 KiB, panel까지 13,119 B/30 KiB. Node 20.3의 recorder 500 writes median 3.917 ms/p95 8.049 ms, 10,000 writes median 42.516 ms/p95 61.386 ms로 기존 목표를 유지했다. 예산을 올리지 않고 metadata byte 계산과 대기 queue를 개선했다. 정확한 결과/코드 해시는 VALIDATION_RESULTS.json에 보관한다. Node24 수치는 IMPLEMENT 8절과 NODE24_VALIDATION.json을 따른다.
