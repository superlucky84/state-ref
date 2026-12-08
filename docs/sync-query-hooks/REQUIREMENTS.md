# REQUIREMENTS — 컴포넌트 안에서 쓰는 sync query (관찰자 훅)

- 후속 상태(2026-12-08): [issue #30](https://github.com/superlucky84/state-ref/issues/30)의 Lithent `deferRender` 수정과 `lithent` peer 하한 상향(`^1.27.1`)을 8절·IMPLEMENT 단계 15에 기록했다. 현재 인계는 IMPLEMENT의 마지막 블록을 따른다.
- 후속 상태(2026-11-08): `keepPreviousData` 단계 9~14 구현·자동 검증 완료. PR #21 리뷰 반영 결과는 IMPLEMENT 단계 12~14를 따른다. 현재 인계는 IMPLEMENT의 마지막 블록을 따른다. 이전 날짜의 결과는 당시 범위를 기록한 이력이다.
- 작성일: 2026-10-08
- 상태: 단계 0~7 완료(2026-10-09), PR #17이 main에 병합됨(`8535fb7`). main에서 분기한 `fix/issue-18-shared-sync`의 후속 단계 8도 구현·자동 검증 완료(2026-10-10~11, U-QH-15~17, Draft PR #19). 코드 커밋은 `364d1a3`·`b71b1b6`·`8558e87`이며 최신 결과는 IMPLEMENT의 단계 8 및 진행 기록을 따른다. 사람의 전반적인 사용성 평가는 미수행이고 실제 릴리스·병합은 이번 범위 밖이다.
- 최초 설계 기준 commit: `6e462ed` (`main`), `@stateref/sync@0.2.0`, `@stateref/connect-react@19.0.0`. 작업 브랜치 `claude/sync-query-hooks`.
- 연계: [DESIGN](./DESIGN.md), [IMPLEMENT](./IMPLEMENT.md), [MANUAL_TEST_CHECKLIST](./MANUAL_TEST_CHECKLIST.md).
- 문서 위치: `docs/sync-query-hooks/`. 관련 코드는 `packages/sync/src/`(`index.ts`의 `openQuery`·`QueryEntry`, `display.ts`, `live-key.ts`, `ref-guard.ts`)와 각 커넥터 패키지의 새 진입점이다. sync 전체 설계는 [server-sync](../server-sync/README.md)에 있다.

## 0. 이 문서 세트가 나온 경위 (다음 에이전트용)

같은 날 "구독이 이끄는 query 수명"(모듈 최상위 핸들 하나를 여러 컴포넌트가 나눠 쓰고, 구독자가 없으면 자동 재조회를 재우는 방식)을 구현했다가 **폐기했다**(브랜치 미push, 삭제). 폐기 이유:

- sync는 TanStack Query를 모델로 한다([server-sync REQUIREMENTS](../server-sync/REQUIREMENTS.md) 1절, U2-11).
- `client.query()` 핸들은 **관찰자별 핸들**로 설계됐다([server-sync DESIGN](../server-sync/DESIGN.md) 5.4절: "캐시만 공유하는 관찰자별 핸들"). TanStack의 `useQuery` 하나가 observer 하나인 것과 같다.
- 따라서 맞는 방향은 "모듈 핸들 하나 + 자동 재우기"가 아니라 **"컴포넌트마다 관찰자 하나, 수명은 컴포넌트를 따른다"**이다.

이 문서 세트는 그 방향의 설계다. 사용자 요청대로 구현 전에 설계를 재검증했다(IMPLEMENT 단계 0, 2026-10-08 완료). 재검증에서 1절의 주장을 코드와 실험으로 모두 다시 확인했고, 문서에 없던 위험 셋을 실험으로 재현해 설계에 반영했다([DESIGN](./DESIGN.md) DC-QH-28·29, 6절).

## 1. 배경: 지금 컴포넌트 안에서 query를 쓰면 생기는 일

- 고정 key query는 `load()`를 직접 불러야 한다(sync README). 커넥터는 구독만 하고 `load()`를 부르지 않는다. 자동 재조회도 `load()`/`refetch()` 뒤에야 시작한다(`packages/sync/src/index.ts:1127-1136`).
- 컴포넌트마다 핸들을 만들어 `useEffect`에서 `load()`, 정리에서 `dispose()`하면 수명은 맞지만, **렌더에서 값을 쓸 수 없다**(핸들이 effect 안에만 있다).
- 렌더에서 쓰려고 `useState(() => client.query(...))` + `useEffect(() => () => q.dispose())`로 만들면 **React StrictMode에서 깨진다.** 2026-10-08 실험(React 19.3, jsdom):
  - 일반 모드: `success:Lee`, 요청 1회.
  - StrictMode: `Error: This query handle has been disposed.`, 핸들 2개 생성, 소유자 1개가 남음(`owners: [1]`).
  - 원인: sync 핸들은 **만들어지는 순간 캐시 소유자로 등록**된다(`QueryEntry.attach`, `index.ts:1043-1044`). StrictMode는 `useState` 초기화를 두 번 부르고, effect를 실행 → 정리 → 재실행한다.
- 반응형 key 핸들(`client.query({ source, resolve })`)도 같다. 만들자마자 source를 구독해 첫 key를 열고 `load()`한다(`live-key.ts:154-161`, `:147-150`).
- TanStack의 observer는 렌더 중에 만들어져도 구독되기 전에는 아무것도 붙잡지 않아서 이 문제가 없다.
- [server-sync PHASE0](../server-sync/PHASE0.md)의 엔진 계약은 "stale 상태의 **mount**/focus/reconnect 재조회"를 목표로 적었지만(`PHASE0.md:68`), 지원 표([server-sync DESIGN](../server-sync/DESIGN.md) 6절, [PHASE8_6](../server-sync/PHASE8_6.md))의 F2-02는 mount를 빼고 "지원"으로 표시돼 있다. mount 재조회의 공식 경로가 없다.

## 2. 사용자와 확정한 방향 (2026-10-08 대화)

- **U-QH-01** 컴포넌트마다 관찰자 하나. 수명은 컴포넌트를 따른다: 마운트 시 붙고 stale이면 불러오고, 언마운트 시 그 관찰자만 떨어진다. 캐시는 key로 공유된다.
- **U-QH-02** TanStack의 `useQuery`처럼 effect가 아니라 **컴포넌트 함수 안에서 바로** 쓴다.
- **U-QH-03** 기존 커넥터를 그대로 활용한다. 커넥터마다 새 형태의 구독 구현을 만들지 않는다.
- **U-QH-04** 동적 key(props에서 오는 key)를 지원한다.
- **U-QH-05** key가 바뀌면 **렌더에서 바로** 새 key의 상태를 보여 준다(새 key의 캐시가 있으면 그 값, 없으면 `pending`). 기본 동작은 이전 key 데이터를 표시하지 않는다. 2026-11-08의 R-KP-01은 명시적 placeholder를 선택한 경우에만 이전 데이터 표시를 허용하며, 새 key의 상태는 그대로 유지한다. 커밋 뒤에야 key가 바뀌는 방식은 채택하지 않는다. (대화의 "B안")
- **U-QH-06** 값은 state-ref 방식대로 **끝 경로에 `.value`를 붙여** 읽고, 그 경로만 구독한다(`display.data.name.value`). `display.data.value.name`처럼 상위에서 `.value`를 꺼내는 사용을 기본 예시로 쓰지 않는다.
- **U-QH-07** doc-driven-designer-v1 규칙으로 문서를 먼저 쓴다. 구현 전에 깊은 추론으로 재검증한다.

### 단계 0 재검증 뒤 확정 (2026-10-08 대화)

- **U-QH-08** 명령·편집 접근은 **반환을 둘로 나눈다**: `const [account, q] = useSyncQuery(...)`. 표시는 `account.data.name.value` 그대로 읽고, 명령은 `q.refetch()`·`q.invalidate()`·`q.handle()`로 한다(DC-QH-23. 단계 0 보고의 1번 질문에서 사용자가 고른 "반환을 둘로 나눈다"이며, `7a08107`의 DC-QH-23 후보 번호와는 다르다).
- **U-QH-09** 첫 렌더(구독 전)의 `fetchStatus`는 캐시 그대로 보여 준다. 곧 불러올 예정이어도 미리 `fetching`으로 표시하지 않는다(DC-QH-32).
- **U-QH-10** Svelte runes 진입점은 이번 범위에서 뺀다. Svelte는 store API(`$store`) 진입점만 제공한다(DC-QH-34).
- **U-QH-11** 나머지 결정은 재검증 보고의 추천대로 한다: 진입점 위치(DC-QH-20), 이름(DC-QH-21), peek 비공개(DC-QH-24), client 첫 인자(DC-QH-25), 옵션 동일성(DC-QH-26. 승인 당시의 "필드별 identity 비교"는 교차 검토에서 함수 칸·재투영·원시값만 비교로 고쳤다), key 전환 해제도 미룸(DC-QH-31. 승인 당시 일정은 한 매크로태스크였고, 교차 검토에서 Preact만 DC-QH-11의 Preact 일정으로 늘렸다), key 변경마다 렌더 +1 수용(DC-QH-28), `initialData` peek 합성(DC-QH-33), PR [superlucky84/state-ref#16](https://github.com/superlucky84/state-ref/pull/16) 선병합(DC-QH-35). DC-QH-22·27은 사용자 결정 목록에 없던 기술 항목으로, 저자가 설계에서 닫았다.

## 3. 요구사항

추가 요청 U-QH-12(2026-10-09): Lithent도 이번 sync 기능의 자연스러운 사용 경로와 문서에 포함한다. 새 `@stateref/connect-lithent/sync` 진입점을 구현하고 기본·concurrent 빌드를 검증한다. 기존 `watch(renew)` 일반 상태 사용은 유지한다.

추가 요청 **U-QH-13**(2026-10-09): 다른 커넥터와 이름·타입 계약을 맞추도록 일반 watch용 `connectLithent`도 제공한다. `connectLithentView`와 구독 구현을 공유한다.

추가 요청 **U-QH-14**(2026-10-09): 데모 수동 검증 중 Playwright로 확인할 수 있는 항목을 자동화하고, 사람이 전체 기능을 재미있게 체험할 데모와 실행 안내를 제공한다. 단계 6의 여섯 프레임워크 상세 화면·React SSR을 포함한다.

추가 요청 **U-QH-15**(2026-10-10, [issue #18](https://github.com/superlucky84/state-ref/issues/18)): main에서 새 브랜치를 만들어 공유 sync의 버전 경계·독립 번들 관찰자/훅 검증·ref query key의 식별 누락·관련 문서를 보완한다. 이후 더 깊은 재검증 요청에 따라 예약 키 누락과 구버전 core의 호환 한계도 확인한다.

추가 요청 **U-QH-16**(2026-10-11): Lithent의 `account()` accessor를 없애고 표시 ref를 직접 읽도록 개선한다. Solid 등 다른 프레임워크의 관례는 유지하고, 기존 PR #19 위에 코드·예제·문서를 함께 반영한다.

추가 요청 **U-QH-17**(2026-10-11): doc-driven-designer-v1 관련 문서까지 반영됐는지 확인한다. 요구·결정·테스트 연결, 현재 상태와 최신 검증 기록을 네 문서에 맞추며 날짜가 붙은 과거 완료 기록은 보존한다.

### 기능

- **R-QH-01** 각 프레임워크에서 컴포넌트 함수 안에서 query 옵션을 넘겨 반응형 표시 상태를 얻는다. React·Preact는 렌더마다 호출하는 훅, Vue·Solid·Svelte(store API)는 setup에서 한 번 호출하는 함수다.
- **R-QH-02** 관찰자 생성·peek·렌더만으로는 캐시 소유권을 만들지 않고, 구독자가 있는 관찰자 store(옵션 store·커서·display)에도 쓰지 않는다. React·Preact에서는 렌더가 몇 번 실행되거나 버려져도 캐시 상태(항목 수, `owners`, gc 타이머, 진행 중 READ)가 바뀌지 않고, React가 렌더 중 갱신 경고(`Cannot update a component while rendering ...`)를 내지 않는다. Vue·Solid·Svelte는 setup 안의 커넥터 구독이 첫 구독이며 그때 붙는다(R-QH-03).
- **R-QH-03** 첫 구독 시점(React·Preact는 커밋 뒤, Vue·Solid·Svelte는 setup의 구독)에 그 관찰자가 캐시에 붙고 `load()`와 같은 규칙으로 불러온다: 신선하면 READ 없음, 진행 중이면 공유.
- **R-QH-04** 마지막 구독이 끊기면 그 관찰자만 떨어진다. 같은 key의 다른 관찰자와 캐시는 영향받지 않는다. 마지막 소유자가 떨어지면 기존 규칙대로 `gcTime` 뒤 정리된다.
- **R-QH-05** 구독이 끊긴 직후 다시 구독되면 캐시 소유자 수가 0을 거치지 않고, 요청이 취소·재발행되지 않는다. 대상: React StrictMode, React의 같은 커밋 안 라우트 교체, Vue·Solid·Svelte의 같은 patch 안 교체, Preact의 라우트 교체(새 구독이 다음 프레임 뒤라서 해제를 그보다 늦춘다, DESIGN DC-QH-11). key 전환으로 이전 key에서 떨어질 때도 같은 규칙이다.
- **R-QH-06** key가 바뀌면 렌더에서 새 key의 상태를 보여 주고(U-QH-05), 커밋 뒤(Vue·Solid·Svelte는 렌더 전 반응에서) 새 key에 붙어 불러오며, 이전 key에서는 미룬 해제 뒤 떨어진다(DC-QH-11). 이전 key의 캐시는 남는다.
- **R-QH-07** `enabled: false`면 붙지 않고 불러오지 않는다. 표시 상태는 대기(idle)다.
- **R-QH-08** focus·reconnect·polling 자동 재조회는 관찰자가 붙어 있는 동안 기존 정책(DC5-06)대로 동작한다.
- **R-QH-09** 관찰자별 `select`·`placeholderData`·`equals`가 기존 display와 같게 적용된다. 렌더 중 미리 읽기(DC-QH-12, 첫 렌더와 key 전환 렌더)에도 같게 적용된다. 예외: key가 같고 `select`·`placeholderData`만 바뀐 렌더는 이전 투영을 보이고, 커밋 뒤 다시 투영된다(DC-QH-26).
- **R-QH-10** 표시 상태의 `data` 아래 경로를 타입 오류 없이 `.value`로 읽을 수 있다(U-QH-06). 로드 전에는 `undefined`를 읽는다. 지금은 `QueryDisplayRef<S | undefined>`가 유니언으로 갈라져 `display.data.name`이 TS2339 오류다(2026-10-08 두 번 확인). 런타임은 이미 `undefined`를 돌려주고 읽은 경로만 구독한다(확인).
- **R-QH-11** 편집·명령 수단에 컴포넌트에서 접근할 수 있다. 반환의 두 번째 값 `q`가 `refetch()`·`invalidate()`·`handle()`(지금 key의 원래 핸들 또는 `null`. 표시·해제 멤버는 타입에서만 뺀다)을 제공한다(U-QH-08, DC-QH-23). 편집용 `ref`·`changes`·`capture` 등은 그 핸들의 기존 계약을 따르고, 그 핸들은 mutation `links`에 그대로 쓸 수 있다.
- **R-QH-12** 서버 렌더에서는 붙지 않고 불러오지 않는다. 캐시(사전 `await` 또는 hydrate)의 값만 보여 준다.
- **R-QH-13** key가 바뀐 뒤에도 컴포넌트가 읽는 모든 경로의 변경이 화면에 반영된다. 새 key 화면에서 처음 읽은 경로도 포함한다(2026-10-08 실험 E3의 반례).
- **R-QH-14** 구독 전 렌더 값은 React `useSyncExternalStore`의 스냅샷 계약(바뀐 게 없으면 같은 값)과 Vue 서버 렌더의 지연 읽기(`onServerPrefetch` 뒤의 캐시)를 모두 만족한다(2026-10-08 실험 E4, DC-QH-29).
- **R-QH-15** 옵션 오류(잘못된 `queryKey` — `.value`를 빠뜨린 state-ref ref 포함 —, boolean이 아닌 `enabled`, 쿼리를 열 때 거절될 옵션)는 렌더에서 던지지 않고 `status: 'error'`, `errorSource: 'source'` 표시로 보인다(기존 반응형 key 커서와 같음, DC-QH-13).
- **R-QH-16** `state-ref/shared`로 공유한 sync client를 `observe`가 없는 sync 사본이 만들었으면, 진입점은 버전을 맞추라는 명확한 오류로 실패한다(DC-QH-37).
- **R-QH-17** Lithent mounter에서 `createSyncQuery(client, options | getter)`를 한 번 호출해 `[표시 ref, q]`를 얻는다. 렌더는 `account.data.name.value`로 읽고 getter는 현재 props를 읽는다. 저장한 하위 ref도 현재 key를 따라가며 `.value`를 읽은 경로만 구독한다. 기본 옵션에서는 새 key를 처음 표시하는 렌더에 이전 key 값이 섞이지 않는다. 명시적 placeholder는 R-KP-01~05를 따른다.
- **R-QH-18** Lithent의 첫 실제 마운트 뒤 구독·load하고 언마운트에서 `AbortSignal`로 끊는다. 같은 key의 다른 명시 핸들과 관찰자는 유지된다. 같은 작업의 라우트 교체는 READ를 취소·재발행하지 않는다. 서버는 콜백 없이 읽고 owners·READ를 만들지 않는다.
- **R-QH-19** Lithent concurrent의 버전 알림에 연결해 외부 표시 상태 변경을 렌더러가 감지하게 한다. broad 버전 구독은 렌더 알림의 경로 수집과 분리한다. 렌더러 자체의 재시도 제한(마운트·update effect가 실행된 빌드, 재시도 상한)은 유지하며 무조건적인 tearing 방지를 약속하지 않는다.
- **R-QH-20** Lithent 설치·고정 옵션·props getter·새로고침·무효화·로컬 편집·mutation links·SSR·concurrent 선택을 README와 영어·한국어 사이트에 안내한다. 문서 예제는 실제 공개 진입점으로 타입·실행 검증한다.
- **R-QH-21** 기본 진입점의 `connectLithent<T>(watch: Watch<T>): () => StateRefStore<T>`는 일반 ref의 `.value` 읽기·쓰기를 보존한다. `connectLithentView<R>`는 전달된 ref 타입을 보존한다(수정 가능한 watch도 허용). 두 함수는 마운트 구독·즉시 abort 해제·경로별 갱신·SSR·concurrent 알림 구현을 공유한다. API별 문서 예제를 공개 진입점으로 검증한다(T-QH-56).
- **R-QH-22** 공통 별빛 정비소 데모에서 항목 전환·쌍둥이 화면·로컬 편집·links 저장·저장 중 추가 편집·캐시·조회 실패/복구·통신 복구·polling·장비 draft·batch를 체험한다. 각 프레임워크의 공개 sync 진입점을 사용한다. Lithent base/concurrent는 Vite가 표시하는 기본 `/`에서도 열리며 개발 서버와 빌드 미리보기 모두 기존 `/mission.html`을 유지한다. 외부 API 없이 로컬 HTTP 서버에 실제 READ/WRITE가 나가고 Playwright가 네트워크·취소·DOM·SSR hydration을 관찰한다. 자동 결과와 사람이 평가할 사용성 항목을 구분하고 재현 명령·브라우저·commit을 남긴다.

- **R-QH-23** 공유 client는 만든 번들의 sync 구현을 사용한다. 가이드·영/한 Shared 페이지에 모든 번들의 sync 버전 일치와 실제 0.2/0.3의 두 생성 순서를 설명한다. 새로운 helper-ref key 검사는 core와 sync 및 모든 core 사본을 함께 갱신해야 한다는 한계를 명시한다(U-QH-15).
- **R-QH-24** 독립 빌드한 client·observer·Preact sync-hook 번들로 렌더 전 캐시 무변경, UI의 두 마운트 순서, 진행 READ 공유, 예약 해제, 다른 번들의 `q.handle()`을 통한 mutation links, key 전환을 확인한다. 실제 sync 0.2.0을 고정해 두 버전의 생성 순서도 실행한다(U-QH-15).
- **R-QH-25** pending `sharedWatch`, `combineWatch`, `createComputed` 및 다른 사본의 ref를 query key에서 `.value` 힌트로 거절한다. 식별은 제공 전 store나 computed 값을 읽지 않고 core 연결을 꾸미지 않는다. `state-ref.ref` 심볼은 editable query와 draft payload의 예약 키다. 구버전 core의 연결 심볼 fallback과 helper-ref 식별 한계를 문서에 구분한다(U-QH-15).
- **R-QH-26** Lithent sync의 루트·저장한 하위 ref는 미리보기/구독 표시와 새 key를 따라가며 `.value`를 읽은 경로를 구독한다. 배열 경로·저장한 iterator·직렬화 함수·현재 모양 검사·readonly snapshot을 보존하고 구조 변경은 거절한다. 공개 반환형은 호출 가능한 accessor가 아니며 `q`와 기본 커넥터의 계약은 유지한다(U-QH-16).
- **R-QH-27** 후속 변경의 요청·결정·테스트 ID와 구현 commit·실제 실행 결과를 네 문서에서 추적할 수 있다. 자동 결과와 사람의 체험을 구분하고, 과거 기록을 현재 결과로 덮어쓰지 않는다(U-QH-17).

### 제약

- **C-QH-01** 기존 커넥터(`connectReact(View)`, `connectPreact(View)`, `connectVue(View)`, `connectSolid(View)`, `connectSvelte(View)`, `connectSvelteRunes`)의 소스와 공개 동작을 바꾸지 않는다(U-QH-03). 새 진입점은 기존 커넥터를 호출해 만든다. 단, PR [superlucky84/state-ref#16](https://github.com/superlucky84/state-ref/pull/16)의 React 커넥터 수정은 이 작업과 별개로 `main`에 들어간 변경이며(`41798cf`), 이 제약의 기준선은 그 병합 뒤의 `main`이다(DC-QH-35).
- **C-QH-02** 기존 sync 공개 API(`client.query` 등)의 명시적 `load()`/`dispose()`와 반응형 key 핸들 동작을 유지한다. U-QH-15의 후속 범위에서는 helper ref query key 및 예약 심볼 payload의 거절 보강(R-QH-25)을 허용한다. 정상 값 key·payload의 계약은 그대로다.
- **C-QH-03** 초기 단계 0~7은 state-ref 코어(`packages/state-ref`)를 수정하지 않는다. U-QH-15/issue #18의 단계 8은 ref 식별 심볼과 core/shared/helper ref의 식별 응답, draft 예약 키 등록만 예외로 허용한다(DC-QH-47). 구독·편집 계약과 core의 UI/sync 의존성 분리, 기존 성능·3,800 B gzip 상한을 유지한다.
- **C-QH-04** sync 패키지는 UI 프레임워크를 import하지 않는다.
- **C-QH-05** 기존 테스트, 커넥터 매트릭스(`scripts/connector-matrix.mjs`), `pnpm gate`가 통과한다.

### 전제

- **A-QH-01** 모든 커넥터는 컴포넌트 수명 안에서만 콜백과 함께 구독하고, 언마운트(스코프 해제) 때 그 구독을 끊는다([server-sync PHASE5_5](../server-sync/PHASE5_5.md) DC5-05-03, 5종 검증). 구독 시점은 다르다: React는 `useSyncExternalStore`의 `subscribe`(커밋 뒤)에서 구독하고 첫 렌더는 콜백 없는 `watch()`로 읽는다. Preact는 `useEffect`(커밋 뒤)에서 구독한다. Vue·Solid는 setup 중에 구독하고, 서버에서는 콜백 없이 읽는다(`typeof window`, `isServer`). Svelte store API는 초기화 중에 구독하며 **서버에서도 구독**하고 `onDestroy`(서버에서도 실행)로 끊는다([connectors DESIGN](../connectors/DESIGN.md) DC-CN-07).
- **A-QH-02** 서버 렌더용 sync client는 요청마다 `createSyncClient({ ssr: true })`로 만든다(sync README).
- **A-QH-03** state-ref 코어의 구독은 두 경로로 끝난다: 첫 실행이 돌려준 `AbortSignal`의 abort(`packages/state-ref/src/connectors/runner.ts:206-219`)와 이후 실행의 `false` 반환(`runner.ts:175`). 같은 콜백 함수로 다시 `watch`하면 새 구독 없이 캐시된 ref를 돌려준다(`packages/state-ref/src/core/index.ts:92`).

## 4. 범위 밖

- **N-QH-01** 모듈 최상위 핸들의 자동 load·자동 재우기(폐기한 방식).
- **N-QH-02** React Suspense 연동, `useSuspenseQuery`류.
- **N-QH-03** 무한 query(`infiniteQuery`)의 훅. 고정 key query로 계약을 확정한 뒤 별도로 다룬다.
- **N-QH-04** mutation 훅.
- **N-QH-05** TanStack의 `QueryClientProvider` 같은 context 주입. 필요하면 나중에 더한다. (2026-12-03 후속 확장 설계: [client-context REQUIREMENTS](./client-context/REQUIREMENTS.md))
- **N-QH-06** viewport 기준 활성화. 마운트·언마운트가 기준이다.
- **N-QH-07** Svelte runes(`@stateref/connect-svelte/runes`) 진입점(U-QH-10). runes 커넥터에는 읽기 전용 View 변형이 없고(`runes.ts:46-75`의 `select`는 쓰기 가능한 ref를 돌려줘야 한다), C-QH-01 때문에 고칠 수 없다. store API의 `$store`는 Svelte 5에서도 동작한다.
- **N-QH-08** 첫 렌더에서 `fetchStatus: 'fetching'`을 미리 표시하는 것(TanStack의 optimistic result, U-QH-09).

## 5. 수용 기준

- R-QH-01~16은 [IMPLEMENT](./IMPLEMENT.md)의 테스트 ID에 연결되고 통과한다. C-QH-01·03은 IMPLEMENT의 공통 완료 조건, C-QH-02는 T-QH-14, C-QH-04는 T-QH-27, C-QH-05는 단계 6의 명령으로 확인한다.
- React StrictMode에서 마운트 → 요청 1회, 언마운트 → 소유자 0이 실제 컴포넌트로 확인된다.
- 다섯 프레임워크(Svelte는 store API)에서 같은 시나리오(마운트 load, key 변경, 언마운트 해제)가 통과한다.
- 추가 범위 Lithent는 T-QH-50~56와 base/concurrent 매트릭스에서 마운트·key 변경·해제·SSR·외부 변경 버전 알림을 확인한다. 다른 다섯 커넥터의 보호 조건은 그대로다.
- React에서 key 변경 시 렌더 중 갱신 경고가 없고, 새 key 화면에서 처음 읽은 경로의 이후 변경이 화면에 반영된다.
- PR #16이 병합된 React 커넥터에서 concurrent 마운트·갱신 tearing 테스트가 관찰자 훅으로도 통과한다.
- [server-sync DESIGN](../server-sync/DESIGN.md) 6절과 [PHASE8_6](../server-sync/PHASE8_6.md)의 F2-02 행·절에 mount 재조회의 경로(관찰자 훅 구독 시 `load()`)가 기록되고, PHASE8_6 행이 `packages/sync/src/tests/observe.test.ts`를 인용한다(`pnpm gate`의 support-table 단계로 확인).

- 후속 공유 sync/ref 경계는 T-QH-60~62, Lithent 직접 ref는 T-QH-51·53·55·63, 문서 추적은 T-QH-64로 확인한다. 정확한 파일·명령·실행 범위는 IMPLEMENT 단계 8과 MANUAL_TEST_CHECKLIST의 2026-10-11 기록에 있다.


## 6. 이전 페이지 데이터 유지 (2026-11-08)

사용자 요청: 앞선 대화의 `placeholderData: keepPreviousData` 제안을 doc-driven-designer-v1 문서 기반으로 구현한다. 문서 위치는 기존 `docs/sync-query-hooks/`를 유지한다. 공통 observer가 모든 커넥터를 담당하며 코어와 커넥터 런타임은 변경하지 않는다. 구현 및 검증의 전체 진행은 이번 요청으로 승인됐고 선택적인 별도 reviewer 실행은 요청받지 않았다.

- **R-KP-01** `@stateref/sync`가 `keepPreviousData`를 내보낸다. `ObserveOptions.placeholderData`는 기존 값 또는 `(previousData, { previousQueryKey, queryKey }) => T | undefined` 콜백이다. `previousData`는 `select` 전의 마지막 확정 관찰 데이터다.
- **R-KP-02** 새 key의 실제 캐시/initialData가 우선한다. 데이터가 없을 때만 placeholder를 사용한다. 기본 동작은 변경하지 않으며, placeholder 중 `status: pending`, `loaded: false`, `isPlaceholder: true`이고 key/명령/편집은 새 query에 속한다.
- **R-KP-03** 이력은 observer별로 보관한다. 확정 옵션의 실제 로드된 데이터(로컬 편집 포함)의 읽기 전용 스냅샷만 기록한다. speculative peek, placeholder, 이전 key의 늦은 응답은 이력이 되지 않는다. 빠른 A→B→C 전환에서 B가 미로드면 A를 유지한다. disabled/invalid 확정 옵션은 이력을 비운다. SSR과 새 observer는 다른 observer의 이력을 빌리지 않는다.
- **R-KP-04** 첫 전환 렌더의 peek와 커밋 뒤 표시가 같은 규칙을 따른다. 동일 입력의 스냅샷은 안정적이고 캐시/요청/소유권을 변경하지 않는다. 콜백 오류는 observer의 `errorSource: placeholder`로 격리하고 query READ는 계속된다. 최초 READ 오류에서는 placeholder를 제거한다.
- **R-KP-05** 기존 값 placeholder와 명시적 query/infiniteQuery API를 유지한다. 콜백 확장은 component observer에 한정한다. observer에서 함수 자체를 데이터로 표시하려면 `placeholderData: () => functionValue`로 감싼다. 공개 타입, 사용 문서와 실제 React 전환/중단 렌더 테스트로 확인한다.
- 범위 밖: 새 infinite hook, 캐시/SSR에 placeholder 저장, React Query식 placeholder success 상태, 배포/게시, 별도 reviewer 실행.


## 7. PR #21 검토 반영 (2026-11-08)

사용자가 리뷰 타당성 확인 뒤 수정을 진행하도록 요청했다. [리뷰 댓글](https://github.com/superlucky84/state-ref/pull/21#issuecomment-6722024736)의 필수 호환성/로딩 안내, 추가로 재현한 invalid timing option의 이력 초기화 누락, 불필요한 이력 읽기를 보완한다.

- **R-KP-07** 유효하지 않은 key/enabled뿐 아니라 timing/retry/호환성 등 query 열기 검증에 실패한 확정 옵션도 이력을 비운다. 확정 뒤 실제 attach에서야 검증이 실패한 경우도 같다. speculative peek의 오류는 확정 이력을 비우지 않으며, 복구한 실제 데이터는 이후 전환에서 다시 유지할 수 있다.
- **R-KP-08** loaded/initialData/query error 표시에 placeholder 이력이 필요하지 않으면 display/peek 투영에서 이력을 읽지 않는다. pending 전환에서는 확정 핸들의 최신 스냅샷을 확인해 같은 입력의 identity와 concurrent 일관성을 유지한다. setOptions/detach의 확정 스냅샷 저장은 유지한다.
- **R-KP-09** CHANGELOG에 두 비호환 변경(함수 값 해석, errorSource union 확장)을 Breaking으로 표시하고 이관법을 안내한다. 여섯 커넥터 README에 각 프레임워크의 pending && !isPlaceholder 사용법을 직접 적는다. README의 구현 세부는 API 문서로 옮기고 disabled 이력 초기화 차이를 강조한다.
- 유지: DC-KP-03의 콜백 오류 표시 정책, 명시적 핸들의 값 placeholder 정책. 함수 payload를 오인하는 일괄 경고를 추가하지 않는다. 명시적 반응형 핸들의 callback 지원은 별도 후속 범위로 기록한다.
- 릴리스 경계: 이 변경은 sync 0.4.0 대상이다. 실제 릴리스 준비 시 여섯 커넥터의 ^0.3.0 peer 범위를 ^0.3.0 || ^0.4.0 등으로 확장하고 소비자/선택적 peer 전체를 함께 확인해야 한다. 현재 PR은 Unreleased 기능/수정이며 패키지 버전 올림·게시를 포함하지 않는다.


## 8. Lithent `deferRender` 우선순위와 peer 하한 (2026-12-08, issue #30)

사용자 요청 **U-QH-18**(2026-12-08, [issue #30](https://github.com/superlucky84/state-ref/issues/30)): 브랜치 `fix/connect-lithent-defer-render`의 `deferRender` 수정(`c791adf`)을 마무리하고 이슈를 닫는다. 이슈에 남은 작업을 이 문서 세트(doc-driven-designer-v1)대로 처리한다: 새 lockfile로 설치, Lithent 테스트·concurrent·매트릭스·packaging·gate 실행, 하한 `1.24.0`을 적은 설계 기록의 갱신, `./sync`의 두 `queueMicrotask(renew)` 검토, PR과 `@stateref/connect-lithent@0.3.0` 릴리스 준비.

- **R-QH-28** `lithent-concurrent`에서 `deferRender` 안의 store 쓰기는 `connectLithent`·`connectLithentView`를 거쳐도 직접 `store(renew)` 구독과 같이 low lane으로 렌더된다. 커넥터는 렌더가 읽은 경로가 바뀌면 바로 `renew()`하고, 같은 컴포넌트의 여러 쓰기는 Lithent 큐가 한 렌더로 합친다.
- **R-QH-29** `lithent` peer 하한은 즉시 renew가 안전한 버전 이상이다. 하한은 `^1.27.1`이고 커넥터 매트릭스의 base 셀도 같은 버전이다. `lithent-concurrent`는 bundler alias로 고르므로 peer가 막지 못한다. 그래서 최소 버전(0.2.2, 검증 셀 0.3.1)을 CHANGELOG·README·사이트에 적는다(2026-12-08 리뷰 W1 반영). 워크스페이스의 Lithent 예제도 하한 이상을 쓴다. 하한 아래(1.24.0·1.25.1)에서 T-QH-51/52가 실패하는 근거를 기록으로 남긴다.
- 범위 밖: `./sync`의 옵션 전환 뒤 `queueMicrotask(renew)` 두 곳의 변경(DC-QH-50에서 유지로 결정), CommonJS 진입점 추가(DC-QH-38의 ESM 전용 유지), 실제 npm 게시와 PR 병합(병합 뒤 [RELEASING](../RELEASING.md)의 수동 Release workflow로 한다).
