# Changelog

## @stateref/connect-react 19.2.1

### Fixed

- A component connected to a `combineWatch` no longer prints `You cannot
  directly access the nested 'value' ...`, in any build and on the server, nor
  React's `The result of getSnapshot should be cached ...` in development. The
  connector read the combined `.value` itself. It now reads the stores behind
  it, also through a nested `combineWatch`. Reading that `.value` in your own
  code still warns.
- A component connected to a draft, a shared watch, or a `watch` wrapped in a
  function, of a store whose whole value is the number `1`, now follows the
  first change. It used to stay on `1`, because the connector's own counter
  also starts at 1 and React saw no difference. With a draft or a wrapped
  `watch`, `<StrictMode>` hid this in development.
- `connectReactView(sharedWatch(name))` no longer throws `"..." is not provided
  yet` while it renders before a bundle has provided the store. The connector
  read the ref ahead of the component's own `isProvided` or `isReady` guard. It
  now waits, and draws again when the store arrives, also inside a
  `combineWatch`.

## @stateref/connect-lithent 0.3.1

### Fixed

- With `lithent-concurrent`, a component connected to a `combineWatch` no
  longer prints `You cannot directly access the nested 'value' ...` when it
  mounts and on every write.
- With `lithent-concurrent`, `connectLithentView(sharedWatch(name))` no longer
  throws `"..." is not provided yet` when it mounts before a bundle has
  provided the store.

## state-ref 3.6.0

### Added

- Warn in development builds when a component read a ref that is not
  subscribed, such as `watch().user.name.value`, and shows an old value: `"user.name"
  changed, but the component that read it was not drawn again`, with the
  component's line and what to write instead. It covers function components in
  React 18 and 19 and Vue 3, once per path and store. It waits for a change the
  component did not follow, so connectors, drafts, `useState(() => ...)`,
  events and effects stay silent. A first value read in the body, such as
  `useState(watch().user.name.value)` or `defaultValue={watch().user.name.value}`,
  is reported too: read it in `useState(() => ...)`. Production builds are
  unchanged.

## state-ref 3.5.1

Documentation only; no code change.

- Add adoption recipes to the AI agent skill and add-on
  (`dist/skills/state-ref/examples/adoption-recipes.md`): complete files that
  move one form of an existing React, Vue or Svelte app onto `@stateref/sync`
  and `createDraft`. They cover opening the form, sending only the changed
  fields as a `PATCH`, settling same-field conflicts, binding the view, and
  keeping the app's own query library in step. The files are type-checked and
  tested in each framework.

## state-ref 3.5.0

### Added

- Add `state-ref/eslint` with the rule `no-bare-ref`. It reports a stateRef
  used as its value: in conditions (`if (ref.on)`, always true), comparisons
  (`ref.nil === null`, always false) and callbacks (`filter(x => x.done)`, which
  keeps every item), which TypeScript accepts and which do not fail at run time,
  and in text, JSX children and host element attributes. It covers core, draft,
  shared and `@stateref/sync` refs, and needs typescript-eslint's type
  information. Applications do not load it.

## state-ref 3.4.0

### Added

- Warn in development builds when React is given a stateRef instead of its
  value (`<p>{ref.user.name}</p>`), which used to draw nothing without a word:
  `Got a stateRef at "user.name" in JSX. React cannot draw it: read it with
  ".value".` It covers client and server rendering in React 18 and 19, and refs
  from drafts and `@stateref/sync`, once per path and store. Passing a ref to a
  component stays silent. Production builds are unchanged.

## @stateref/connect-lithent 0.3.0

### Fixed

- A store write inside `lithent-concurrent`'s `deferRender` now renders at low
  priority. `connectLithent` / `connectLithentView` used to call `renew` in a
  microtask, after `deferRender` had already restored the sync lane, so the
  render always ran at sync priority. The connector now calls `renew` as soon
  as a watched path changes; Lithent's queue still keeps one render per
  component.

### Changed

- Raise the `lithent` peer range from `^1.24.0` to `^1.27.1`. With
  `lithent-concurrent`, use 0.2.2 or later (tested with 0.3.1); it is chosen
  by a bundler alias, so no peer range checks it. The microtask worked around
  a Lithent flush that dropped a renew raised for a component already drawn
  in the same flush, fixed in `lithent@1.25.2` and `lithent-concurrent@0.2.2`.
  On older cores that redraw is lost: for example, a query view can keep
  showing the previous result after its options change. The matrix base cell
  is now `1.27.1` and the latest cell `1.28.0`.

## @stateref/connect-react 19.2.0

### Added

- Add `SyncClient` context injection to `@stateref/connect-react/sync`:
  - `SyncClientProvider` (`{ client, children }`) provides a `SyncClient` to a
    React subtree, supports nested overrides, and isolates per-request
    `createSyncClient({ ssr: true })` instances during concurrent SSR.
  - `useSyncClient()` reads the nearest provided `SyncClient` (or throws a
    descriptive error when called outside a `SyncClientProvider`).
  - `useSyncQuery(options)` accepts the 1-argument form using the provided
    `SyncClient`, while preserving 100% backwards compatibility with the
    2-argument `useSyncQuery(client, options)` signature (which also acts as an
    explicit override inside a provider).
  - Share the internal context instance across separately bundled copies of the
    connector via `Symbol.for` / `WeakMap`. Peer ranges are unchanged.

## @stateref/connect-preact 10.6.0

### Added

- Add `SyncClient` context injection to `@stateref/connect-preact/sync`:
  - `SyncClientProvider` (`{ client, children }`) provides a `SyncClient` to a
    Preact subtree, supports nested overrides, and isolates per-request
    `createSyncClient({ ssr: true })` instances during SSR.
  - `useSyncClient()` reads the nearest provided `SyncClient` (or throws a
    descriptive error when called outside a `SyncClientProvider`).
  - `useSyncQuery(options)` accepts the 1-argument form using the provided
    `SyncClient`, while preserving 100% backwards compatibility with the
    2-argument `useSyncQuery(client, options)` signature (which also acts as an
    explicit override inside a provider).
  - Share the internal context instance across separately bundled copies of the
    connector via `Symbol.for` / `WeakMap`. Peer ranges are unchanged.

## @stateref/connect-vue 3.6.0

### Added

- Add `SyncClient` context injection to `@stateref/connect-vue/sync`:
  - `SyncClientPlugin` (`app.use(SyncClientPlugin, { client })`) provides an
    app-wide `SyncClient`, and `provideSyncClient(client)` provides or overrides
    a `SyncClient` inside `setup()` for a component subtree or per-request SSR
    app instance.
  - `useSyncClient()` reads the nearest provided `SyncClient` via Vue's
    `inject` (or throws a descriptive error when none is provided).
  - `useSyncQuery(options)` accepts the 1-argument form using the provided
    `SyncClient`, while preserving 100% backwards compatibility with the
    2-argument `useSyncQuery(client, options)` signature (which also acts as an
    explicit override).
  - Share the injection key across separately bundled copies of the connector
    via `Symbol.for`. Peer ranges are unchanged.

## @stateref/connect-solid 1.6.0

### Added

- Add `SyncClient` context injection to `@stateref/connect-solid/sync`:
  - `SyncClientProvider` (`{ client, children }`) provides a `SyncClient` to a
    Solid subtree, supports nested overrides, and isolates per-request
    `createSyncClient({ ssr: true })` instances during SSR.
  - `useSyncClient()` reads the nearest provided `SyncClient` (or throws a
    descriptive error when called outside a `SyncClientProvider`).
  - `createSyncQuery(options)` accepts the 1-argument form using the provided
    `SyncClient`, while preserving 100% backwards compatibility with the
    2-argument `createSyncQuery(client, options)` signature (which also acts as
    an explicit override inside a provider).
  - Share the internal context instance across separately bundled copies of the
    connector via `Symbol.for` / `WeakMap`. Peer ranges are unchanged.

## @stateref/connect-svelte 5.2.0

### Added

- Add `SyncClient` context injection to `@stateref/connect-svelte/sync`:
  - `setSyncClient(client)` binds a `SyncClient` in Svelte component context
    during component initialization, supporting nested overrides and per-request
    SSR isolation across Svelte 4 and Svelte 5.
  - `getSyncClient()` reads the nearest provided `SyncClient` (or throws a
    descriptive error when none is set in component context).
  - `createSyncQuery(options)` accepts the 1-argument form using the provided
    `SyncClient`, while preserving 100% backwards compatibility with the
    2-argument `createSyncQuery(client, options)` signature (which also acts as
    an explicit override).
  - Share the context key across separately bundled copies of the connector via
    `Symbol.for`. Peer ranges are unchanged.

## @stateref/connect-lithent 0.2.2

### Added

- Add `SyncClient` context injection to `@stateref/connect-lithent/sync`:
  - `SyncClientProvider` (`SyncClientProviderComponent`, `{ client }`) provides
    a `SyncClient` via Lithent context to descendant components across both
    `lithent` (`^1.24.0`, verified up to `1.27.1`) and `lithent-concurrent`,
    supporting nested overrides and SSR.
  - `withSyncClient(client, fn)` scopes a `SyncClient` synchronously around SSR
    render calls (`renderToString`) and throws immediately if `client` is
    missing.
  - `useSyncClient()` reads the nearest provided `SyncClient` (inside
    `mountCallback` / event handlers under `SyncClientProvider`, or
    synchronously inside `withSyncClient`), distinguishing pre-mount calls from
    missing providers.
  - `createSyncQuery(options)` accepts the 1-argument form using the provided
    `SyncClient`, while preserving 100% backwards compatibility with the
    2-argument `createSyncQuery(client, options)` signature (which also acts as
    an explicit override).
  - Share context keys and SSR stack state across separately bundled copies of
    the connector via `Symbol.for`. Peer ranges are unchanged; the 0.x patch
    bump keeps this additive change inside existing `^0.2.0` installs.

## state-ref 3.3.2

### Changed

- Optimize core read/write and proxy creation hot paths without changing public
  APIs or subscription semantics:
  - Replace `.reduce()` closures in `Lens.get` and `Lens.copyOnWrite` with
    indexed loops, and call `copyOnWrite` directly from proxy setters to avoid
    per-write currying closures.
  - Guard `.value` reads before `ownNode()` and `collector()` so callbackless
    reads do not materialize leaf `PathNode`s (`DC-14`), group symbol trap
    checks behind `typeof prop === 'symbol'`, defer `getNextValue` closure
    creation until first path registration, and defer `runableRenewList`,
    `errors`, and leaf `pending` allocations.
  - Share a single module-level `PROXY_HANDLER`, one `ProxyContext` per
    subscription tree, and a monomorphic `ProxyTarget` with lazily allocated
    child proxy maps (~71% lower leaf proxy heap and ~3x faster proxy
    creation). Set target `[Symbol.toStringTag]` eagerly only in development
    builds while keeping `NAVI`, `Symbol.toStringTag` trap, and `NODE_INSPECT`
    in all builds.
- Add an internal `DEFERRED_CONNECT` seam on core `watch` functions so
  render-tracked connectors can record initial-render reads locally and attach
  them in a single pass on commit without leaving SSR subscriptions or leaf
  nodes behind.

## @stateref/connect-react 19.1.2

### Changed

- Use `state-ref`'s internal `DEFERRED_CONNECT` seam for `createStore` and
  `createStoreManualSync` watches so components complete clean mounts in a
  single render instead of two (`DC-PERF-03`), without allocating an
  `AbortController` or a second proxy tree. Preserves SSR zero-subscription,
  `<StrictMode>` remounts, concurrent no-tearing, `trackDeps`, and `batch()`.
- Views without `DEFERRED_CONNECT` (`createComputed`, `combineWatch`,
  `draft.watch`, `@stateref/sync` views, custom `ViewWatch` wrappers, or older
  `state-ref` versions) automatically fall back to the existing
  `useSyncExternalStore` path. Peer ranges are unchanged (`state-ref ^3.1.0`).

## state-ref 3.3.1

### Fixed

- Track the array `length` node when iterating a subscribed proxy via
  `Symbol.iterator` (`for..of` / spread), so appending to an empty or existing
  array wakes subscribers while preserving per-element granularity and zero
  node allocation for unbound iteration. Guard non-array values with
  `Array.isArray` so iterating strings, `Set`, or `Map` no longer throws.
- Immediately unsubscribe when a subscription's first run returns an
  already-aborted `AbortSignal`, avoiding leaked subscriptions and same-turn
  notifications.
- Evict `cacheMap` entries on every subscription termination path (`return false`,
  `AbortSignal`, already-aborted signal, or first-run throw) so the same
  callback can re-subscribe cleanly without stale-signal or uncached
  interference. Registering the cache slot before the first run also returns
  the in-progress ref on re-entrant `watch(fn)` calls instead of recursing.
- Roll back subscriptions registered before a first-run exception in core
  `watch`, `createComputed`, and `combineWatch`.
- Evict `sharedWatch`'s callback cache on teardown (`AbortSignal` /
  `return false`) and first-run exceptions (`state-ref/shared`).
- Honor `{ cache: false }` and synchronous abort for already-aborted signals in
  `draft.watch` (`state-ref/draft`).
- Use `Object.is` in core setter and runner equality checks so `NaN` writes do
  not cause spurious notifications.
- Isolate exceptions across `batch()` finalizers so remaining finalizers still
  run without masking the primary callback or flush error (`state-ref/batch`).
- Add missing `draft` and `plugin` entries to `typesVersions` for
  `moduleResolution: node` consumers.

## @stateref/connect-svelte 5.1.2

### Fixed

- Extend `sameData` in `connectSvelte` to compare `Date` (including Invalid
  Date), `RegExp`, `Map`, `Set`, enumerable symbol keys, array `length`, and
  circular references. Built-in values and symbol-keyed objects now propagate
  writes instead of being silently treated as unchanged, while preserving
  `sameData(x, cloneDeep(x)) === true` to prevent write-back loops.

## @stateref/sync 0.4.0

### Added

- Add `placeholderData: keepPreviousData` to component query observers in every
  connector. A callback can inspect the previous raw data and previous/current
  query keys. The preview stays observer-local, keeps the new query pending and
  never seeds its cache or editable resource.
- Report placeholder callback failures as `errorSource: 'placeholder'` without
  changing the shared query's READ status.

### Fixed

- Clear retained observer previews after confirmed timing/retry/compatibility
  validation failures, including failures first discovered on attachment.
  Speculative render errors leave confirmed history intact.
- Skip placeholder history reads when display/peek already have actual data
  or a query error, while retaining stable pending transition snapshots.

### Breaking

- Function-valued observer `placeholderData` is now invoked as a callback.
  Wrap a function payload in a factory:
  `placeholderData: () => functionValue`. Explicit query/infiniteQuery handles
  keep treating functions as values.
- `QueryDisplayState.errorSource` adds `'placeholder'`. Update exhaustive
  switches and narrower annotations to handle the new display error source.

## @stateref/connect-react 19.1.1, @stateref/connect-preact 10.5.1, @stateref/connect-vue 3.5.1, @stateref/connect-solid 1.5.1, @stateref/connect-svelte 5.1.1, @stateref/connect-lithent 0.2.1, @stateref/devtools 0.1.1

### Changed

- The optional `@stateref/sync` peer also accepts 0.4
  (`^0.3.0 || ^0.4.0`; DevTools `^0.3.1 || ^0.4.0`). Connector and DevTools
  runtime code is unchanged. Connector READMEs show the
  `pending && !isPlaceholder` loading check for `keepPreviousData`.

## Release automation

- Add the manual **Release** workflow (`.github/workflows/release.yml`). Run
  it from the Actions tab on `main`: after `pnpm gate` it publishes, through
  npm Trusted Publishing, every public package whose `package.json` version
  is not on npm yet, then pushes the `name@version` tags. Setup and usage:
  [RELEASING](docs/RELEASING.md).

## state-ref 3.3.0

### Added

- Optional read-only observation through `state-ref/devtools`, using a
  development-only core build and diagnostics protocol 1. Existing root and
  batch ESM/CommonJS entries retain their production defaults; the
  `development` condition enables bounded previews, successful write events,
  batch/notification causes and subscription diagnostics.
- Immutable preview records, per-connection redaction, bounded queues with
  explicit gaps, and teardown that releases observed sources. Tool listener
  errors do not change application writes or subscription outcomes.

### Development and packaging

- Contributor builds and verification now use Node 24.19.0 LTS and pnpm
  9.12.3. Public packages do not gain a blanket Node 24 engine requirement.
- Declaration generation remains correct across repeated builds for ESM and
  CommonJS consumers. Svelte 5's CommonJS path needs a consumer runtime with
  `require(ESM)` support; Node 24.19.0 is the validated version.

## @stateref/devtools 0.1.0

### Added

- Framework-independent `@stateref/devtools/auto`: `devtools(watch | client)`
  preserves the original reference and type, deduplicates registrations and
  lazily opens one shared panel. Optional HMR leases, explicit
  `stopDevtools(target?)`, SSR/disabled no-ops and an import-free production
  default cover cleanup and deployment. Sync connector calls remain unchanged.
- Floating toggle placement in four corners through panel Settings, with a
  remembered browser preference and optional initial `buttonPosition`.
  Toggle placement is independent of the open panel; inline panels stay in
  their container. Storage failures leave inspection usable.
- First release of the optional ESM recorder, requiring state-ref `^3.3.0`.
  State, Timeline, Subscriptions and Sync views are available through the
  separate `@stateref/devtools/panel` entry, with floating and inline layouts.
- Bounded in-memory history, source generations, pause/resume/clear,
  redaction, explicit recording gaps and disposal. Sync `^0.3.1` is an
  optional peer; only public cache/mutation metadata is collected.
- A six-step Starlight Garage walkthrough shared by six framework demos,
  plus English/Korean documentation and development-only integration.
- No state editing, time travel, persistent history, automatic remote
  transport or Redux DevTools adapter is included.

Release record: [2026-10-26](docs/release/2026-10-26.md).

## state-ref 3.2.2

### Fixed

- Core, pending `sharedWatch`, `combineWatch` and `createComputed` refs carry
  an identity marker that `@stateref/sync 0.3.1` can check without resolving a
  pending store or reading a computed value. Identity is separate from a core
  connection and does not make helper refs usable with `connectRef`.
- `Symbol.for('state-ref.ref')` is reserved in draft payloads, so accepted
  fields cannot be shadowed by ref metadata.
- The bundled AI skill and agent add-on describe Lithent 0.2's direct readonly
  display ref (`account.data.name.value`) and saved child refs. The sharing
  guide explains matching sync versions and the helper-ref checks below.

## @stateref/sync 0.3.1

### Fixed

- Query keys also reject pending `sharedWatch`, `combineWatch` and
  `createComputed` refs with the `.value` hint when they come from
  `state-ref 3.2.2` or later. Previously pending shared and combined refs could
  hash as `{}` and collide; computed refs received only the generic
  JSON-compatible-tree error. Read the ref's value when forming a key; a
  pending shared ref must be provided before its value can be read.
- `Symbol.for('state-ref.ref')` is reserved in editable resource payloads,
  including initial data, server responses and local edits.
- The sharing guide and English/Korean Shared pages explain matching sync
  versions and both 0.2/0.3 client creation orders. Separately built bundle
  E2E scenarios cover query observers and connector hooks on a shared client,
  plus both creation orders with the real, pinned sync 0.2.0 package. The
  bundle server answers favicon requests without a spurious console error.

The full helper-ref fix needs `state-ref 3.2.2` and `@stateref/sync 0.3.1`,
including the state-ref copies in every bundle. Older core refs retain the
connection-symbol fallback; older pending shared and combined refs can still
hash as `{}`, and older computed refs get the generic JSON-compatible-tree
error. Peer ranges are unchanged.

## @stateref/connect-lithent 0.2.0

### Changed

- **Lithent sync queries return a display ref directly.**
  `createSyncQuery(client, options)` now returns `[account, q]` with a stable
  readonly `account` ref. Read `account.data.name.value` in render. Saved child
  refs also follow the current key and collect subscriptions when their
  `.value` is read. Mount, unmount, SSR and query controls retain their
  lifecycle. *Migration from 0.1:* replace `account().data.name.value` with
  `account.data.name.value`. The base `connectLithent` and
  `connectLithentView` accessors keep their existing signatures. The 0.x minor
  bump keeps this change outside existing `^0.1.0` installs.

## @stateref/sync 0.3.0

Adds `client.observe`, the query observer behind the connectors' new
`./sync` entries. Requires `state-ref ^3.1.0` (unchanged). The three Changed
entries can break code that worked on 0.2.0; each names its migration.

### Added

- **`client.observe(options, settings?)`** - one observer of a query that
  attaches only while something subscribes to it. Creating it and reading it
  (`watch()` without a callback, `peek(options)`, `matches(options)`) leave
  the cache as it was. The first subscription opens the query and loads it
  if stale, sharing a READ in flight; the last one ending releases the handle
  on `settings.scheduleRelease` (one macrotask by default). `setOptions`
  confirms new options. It is a building block for framework hooks:
  component code uses a connector's `./sync` entry.
- **`QueryObserverControls`** (`observer.controls`, the `q` of every hook).
  `refetch()` rejects with "This query observer is not attached." while the
  observer is not attached, is disabled or runs on the server.
  `invalidate()` invalidates the key and, while attached and enabled, reads
  it again; `client.invalidate(key)` does not read. `handle()` lends the
  query's own handle, or `null`, for local edits and mutation `links`; the
  observer owns it, so never dispose it.
- Types `ObserveOptions` (query options, display options and `enabled`),
  `ObserverSettings`, `QueryObserver`, `QueryObserverControls` and
  `QueryHandleCore` (a query handle without `dispose`, `display` and
  `watchDisplay`).

### Changed

- **A query key holding a core state-ref ref throws.** `['user', idRef]` - a
  forgotten `.value` - used to hash as `{}`, so every id silently shared one
  cache entry. Every API that hashes a key (`query`, `fetch`, `prefetch`,
  `ensure`, `invalidate`, `remove`, `hashQueryKey`, ...) now fails with
  ``TypeError: Query key must be an acyclic JSON-compatible tree; read a ref with `.value`.``
  It is thrown, or for `fetch`, `prefetch` and `ensure` it rejects the
  returned promise. *Migration:* put the value in the key:
  `['user', idRef.value]`.
- **Mutation links take `QueryHandleCore<any>`.** `MutationLink.query`,
  `StageLinkedMutationLink.query` and the `queries` of
  `PersistedLinkedMutation.send` accept a handle without `dispose`, `display`
  and `watchDisplay`, so the handle a hook lends (`q.handle()`) can be
  linked; `client.query()` handles fit as before. Code that reads those
  members from a link (`link.query.dispose()`), or implements these types
  with explicit parameter types, no longer compiles. *Migration:* read them
  from the handle you own, and type such parameters `QueryHandleCore<any>`.
- **`QueryDisplayRef` keeps paths open below a missing value.**
  `display.data.name.value` now types as `string | undefined`, what it reads
  before the first load, where it was a type error; a leaf below a nullable
  or optional field gains `| undefined` too. A check on `.value` still
  narrows; nothing changes at run time. *Migration:* where a leaf now types
  as `| undefined`, narrow on `.value` or give a fallback
  (`display.data.name.value ?? ''`).

## @stateref/connect-lithent 0.1.0

First release: Lithent connectors for `state-ref` state, sync query views
and component-owned sync queries. Peers: `lithent ^1.24.0`,
`state-ref ^3.1.0`, and `@stateref/sync ^0.3.0` (optional, for `./sync`).

**ESM only.** Both entries refuse `require` with
`ERR_PACKAGE_PATH_NOT_EXPORTED`: Lithent 1.24.0's `require` resolves to an
empty namespace under Node (superlucky84/lithent#92), so a CommonJS entry
would not work.

- **`connectLithent(watch)`** returns `() => StateRefStore<T>`. Call it once
  in a mounter, read the accessor in render and write through its ref. It
  subscribes after mount to the paths render read and aborts on unmount; a
  server render reads without subscribing.
- **`connectLithentView(watch)`** returns `() => R` with the watch's ref
  type, so a sync display stays readonly. `connectLithentView(query.watchDisplay)`
  shows an explicit query; the owner that called `client.query()` still loads
  and disposes it.
- **`@stateref/connect-lithent/sync`: `createSyncQuery(client, options)`**
  returns `[account, q]`, with the same observer lifecycle and `q` as the
  other connectors' `./sync` entries. Create it once in a `mount` or
  `lmount` mounter, pass a getter to follow props, and read
  `account().data.name.value` in render.
- **`lithent-concurrent`** (tested with 0.1.3): alias only the exact core
  import in the application bundler, on server and client alike
  (`{ find: /^lithent$/, replacement: 'lithent-concurrent' }`). The
  connector forwards display changes to the concurrent renderer's version
  signal and inherits Lithent's own retry limits; it is not React's
  concurrent snapshot guarantee.

## @stateref/connect-react 19.1.0, @stateref/connect-preact 10.5.0, @stateref/connect-vue 3.5.0, @stateref/connect-solid 1.5.0, @stateref/connect-svelte 5.1.0

Additive. Each connector gains an ESM-only `./sync` entry for queries a
component owns. `@stateref/sync ^0.3.0` is an optional peer: install it only
for that entry; the base entry never imports it. Framework and
`state-ref ^3.1.0` peers are unchanged. The Preact, Vue, Solid and Svelte
base entries are unchanged; React's carries the fix below.

### Added

- **`./sync`** - one query observer per component, from mount to unmount.
  Rendering creates nothing; mount opens the query and loads it if stale,
  sharing a READ in flight; unmount releases it after a short schedule, so
  StrictMode and a route swap in one commit neither cancel nor repeat a
  READ. A key change shows the new key's cached value or pending state from
  its first render, never the previous key's value. Every entry returns
  `[account, q]`: read leaves with `.value` (only the paths read are
  subscribed), and use `q.refetch()`, `q.invalidate()` and `q.handle()`
  (local edits, mutation `links`).
  - React and Preact: `useSyncQuery(client, options)` with a plain options
    object every render; `account.data.name.value`.
  - Vue: `useSyncQuery(client, options | getter)`; a getter follows
    reactive values, a plain object is fixed and refs inside it are not
    unwrapped. `account(ref => ref.data.name.value)` returns a
    `Readonly<Ref>`.
  - Solid: `createSyncQuery(client, options | accessor)`;
    `account(ref => ...)` returns an `Accessor`.
  - Svelte: `createSyncQuery(client, options | readable)` for the store API
    on Svelte 4 and 5 (no runes form); `account(ref => ...)` returns a
    `Readable`. Call it during component initialization.
- **SSR.** With a `createSyncClient({ ssr: true })` client, one per request,
  the entries never attach or READ: fill it before rendering (`prefetch`,
  `ensure`), `dehydrate()` it, and `hydrate()` the browser client before
  rendering. Svelte's store API subscribes on the server too, so it needs
  the `ssr: true` client most.
- **The client is fixed for the component's lifetime.** React and Preact
  throw "This query observer is bound to another client."; the others keep
  the first one. Bundles sharing one client through `state-ref/shared` need
  the same `@stateref/sync` 0.3 or later; an older client makes the entries
  throw "This sync client has no observe(); align the @stateref/sync
  versions of the bundles on this page."

Explicit handles - `client.query()` with `load()` and `dispose()`, shown
through `connectReactView(query.watchDisplay)` and its siblings - keep
working, for a query a store or service owns beyond one component.

### Fixed (connect-react 19.1.0)

- **No torn frame when a store write lands during a concurrent mount**
  (PR #16). Before the subscription existed, the snapshot React compares
  before commit could not move, so a write between a concurrent mount render
  (`useTransition`, `useDeferredValue`) and its commit went unnoticed and
  React committed one frame mixing old and new values. Until the
  subscription is made, the snapshot is now the live ref's root value, which
  changes on every write.

## state-ref 3.2.1

Documentation only; no code change. Published so the bundled AI skill and the
agent add-on describe the sync 0.3 component queries.

- The bundled AI skill (`dist/skills/state-ref/reference/framework-connectors.md`,
  `server-sync.md` and `SKILL.md`) documents each connector's `./sync` entry
  (`useSyncQuery` / `createSyncQuery`), the Lithent connector
  (`connectLithent`, `connectLithentView`) and the rules an agent must keep:
  options forms per framework, loading is `status === 'pending'`, dependent
  keys with `id ?? null` and `enabled`, `q.handle()` is never disposed, one
  `ssr: true` client per request.
- The agent add-on (`dist/ai-addons/state-ref-agent-addon.md`) gains the same
  component query rules, the `./sync` import paths and `client.observe` as the
  low-level API.

## state-ref 3.2.0

Additive: nothing that worked on 3.1.x changes. The new entry point is not
loaded by importing `state-ref`, and the core bundle is byte-for-byte the same
size.

### Added

- **`state-ref/shared`** - one store, or one `@stateref/sync` client, for
  separately built bundles on a page. It works when each bundle carries its own
  copy of state-ref, and in any load order. The entry imports nothing from the
  core at runtime.
  - **`ensureShared(name, create)`** - for a value no bundle owns. Every
    bundle calls it with the same arguments; the first call creates the value
    and the rest receive it. With a sync client, every bundle keeps the
    ordinary sync API on one cache.
  - **`provideShared(name, watch, { ready })`** - for a store one bundle
    fills. `ready` states when its data can be used.
  - **`sharedWatch(name)`** - a watch over a provided store, usable before the
    provider has loaded. Its ref has no paths until a guard has run: skipping
    the guard is a compile error in TypeScript and a thrown error in
    JavaScript.
  - **`isProvided(ref)` / `isReady(ref)`** - the guards. The first tells that
    the store exists, the second that the provider's `ready` condition holds
    too. `sharedWatch<T, R>` narrows to `R` after `isReady`.
  - **`whenReady(source, callback)`** - runs a callback once when a store is
    ready, then unsubscribes.
  - **`getShared`, `onShared`, `pendingShared`** - look up a registered value,
    wait for one, and list names nobody has provided.
- The bundled AI skill gains `reference/shared-across-bundles.md`, and the
  agent add-on a section on sharing across bundles.

### Known limits

- `batch` from `state-ref/batch` coalesces writes only for stores made by the
  same copy of state-ref.
- A shared watch goes through a connector's view form
  (`connectPreactView`); only the Preact connector is covered by tests.
- Bundles carrying different versions of state-ref have not been exercised.
  Two separately built bundles of the same version are covered by the
  browser tests (`pnpm test:e2e`), including a sync client created by one
  bundle's copy and used from the other's.

## @stateref/sync 0.2.0

Additive: code written for 0.1.0 keeps working. Requires `state-ref ^3.1.0`
(unchanged).

### Added

- **`streamQuery(query, options)`** - stream server pushes (WebSocket, NDJSON,
  any async iterable) into a query. Each message is folded by `reduce` and
  accepted as the server baseline, so intermediate states render; local edits
  are rebased and messages wait out a pending linked WRITE. `refetch()`
  reopens the source; `refetch({ mode })` picks `reset`, `append` or
  `replace` per call. `throttle` (milliseconds or `'frame'`) coalesces
  screen updates without dropping messages.
- **`ndjsonMessages(input)` and `webSocketMessages(socket)`** - ready-made
  stream sources.
- **`query.serverValue()`** - the confirmed server baseline without local
  edits, or `undefined` before a load.

## state-ref 3.1.1

Documentation only; no code change.

- The bundled AI skill (`dist/skills/state-ref/reference/server-sync.md`) and
  the agent add-on describe `@stateref/sync` 0.2 streaming: `streamQuery`,
  `refetch({ mode })`, `throttle`, and when held messages are kept or
  discarded.

## state-ref 3.1.0

Additive: nothing that worked on 3.0.x changes meaning. The new entry points
are what `@stateref/sync` and the draft helpers build on.

### Added

- **`state-ref/draft`** - `createDraft(ref)` opens a local edit session over
  any ref, including a child ref: edit through `draft.ref`, inspect
  `changes()`, then `apply()`, `reset()` or `discard()`. Each edit remembers
  the source value it started from, so a source changed underneath is
  reported as a conflict (settled with `resolve()`) rather than overwritten.
- **`state-ref/batch`** - `batch(fn)` coalesces notifications inside a
  synchronous scope. Values and write observers still update at each setter;
  subscribers run once when the outer scope returns.
- **`state-ref/plugin`** (ESM only) - the integration surface `@stateref/sync`
  and draft use: `connectRef`, `observeRef`, `createWriteJournal` and
  `guardWriteObserver`.
- **An unbound computed ref memoizes.** Reading a computed with no subscriber
  reuses the result until a value the calculation read changes, without
  subscribing to its sources.

### Fixed

- **An ended subscription stays ended when its ref is read again** (`CI-30`).
  Reading through a ref whose subscription had been aborted re-registered it,
  so the next write woke a callback the caller had ended - once more for every
  read/write pair, with no way to end it again.
- **`watch()` with no callback no longer registers a no-op subscription.** The
  reference it returns still reads and writes the live store.
- **`require('state-ref')` works again, and `node16`/`nodenext` types resolve.**
  `exports.require` pointed at the UMD file, which Node parses as ESM in a
  `"type": "module"` package, so CommonJS got an empty namespace. It now points
  at `dist/*.cjs` with its own `.d.cts` declarations, and the published
  declarations import with `.js` extensions. The UMD file stays for
  `<script>` use. `state-ref/draft` and `state-ref/batch` work under `require`
  too, and the five connectors below ship the same fix. `state-ref/plugin`,
  `@stateref/connect-svelte/runes` and `@stateref/sync` are ESM only and refuse
  `require` with `ERR_PACKAGE_PATH_NOT_EXPORTED` rather than an empty object.

## @stateref/sync 0.1.0

First release. An optional query cache, editable resource and mutation
package for `state-ref`; importing `state-ref` alone does not load it.
ESM only. Requires `state-ref ^3.1.0`.

- `createSyncClient()` - one client per app or SSR request.
- Queries: `client.query({ queryKey, queryFn })` with `load()`, a live `ref`
  you can edit, `isDirty()` and `changes()` against the server baseline;
  cache observation (`subscribeCache`), automatic refetch on focus,
  reconnect and interval, pagination and infinite queries.
- Mutations: `query.capture()` fixes what a save submits;
  `client.mutation().run(..., { links })` declares which queries it affects
  and how the response is accepted (`none`, `submitted`, `response`,
  `refetch`). Edits made while saving are kept. `MutationRejectedError` marks a
  server refusal; retries need an `idempotencyKey`.
- SSR hydration, persistence of linked mutations, and a browser environment
  adapter (`createBrowserSyncEnvironment`).

See the docs site's Server Sync chapters for the full contract.

## @stateref/connect-solid 1.4.0

The major follows Solid, so the breaking change below lands in a minor here.
Peer range unchanged (`solid-js ^1.9.1`); measured on 1.9.1 and 1.9.15.

Requires `state-ref ^3.1.0` (was `^3.0.0`): tested only against 3.1.0, whose
`CI-30` fix keeps a subscription the connector ended from coming back.

### Breaking

- **The accessor returns a frozen copy of an object or array** (DC-CN-04).
  `value().city = 'x'`, or a functional update that mutates `prev` and returns
  it, now throws a TypeError instead of changing the store. Write through the
  setter with a new value: `setAddress(prev => ({ ...prev, city: 'x' }))`.

### Fixed

- **A nested mutation no longer changes the store behind its back** (F-SO3).
  The accessor handed out the store's internal object, so both forms above
  changed the store in place and no write was recorded.

### Changed

- **The setter writes the store directly and synchronously** (DC-CN-06). The
  signal used to be copied back into the store from a `createEffect`, which
  Solid advises against for syncing state and whose model Solid 2 changes.
- **Server rendering is detected with `isServer`** from `solid-js/web`
  instead of `typeof window` (DC-CN-07).

## @stateref/connect-svelte 5.0.0

The major follows the newest Svelte it supports; it still supports Svelte 4
(`peerDependencies`: `svelte ^4.0.0 || ^5.0.0`). Measured on 4.2.19 and 5.57.1.

Requires `state-ref ^3.1.0` (was `^3.0.0`): tested only against 3.1.0, whose
`CI-30` fix keeps a subscription the connector ended from coming back.

### Added

- **`@stateref/connect-svelte/runes`** - `connectSvelteRunes(watch)(select)`
  returns `{ value }` for Svelte 5 runes components (DC-CN-05). It subscribes
  through `createSubscriber` while a template, `$effect` or `$derived` reads
  `.value`, and releases when the last reader goes. Assigning `.value` writes
  the store synchronously; a selected object or array is a frozen copy, so a
  nested mutation throws instead of changing the store behind its back. A
  separate, ESM-only entry: `svelte/reactivity` does not exist in Svelte 4.

### Fixed

- **`$store.field = value` is a real store write** (F-S5). The connector
  handed Svelte the store's internal object, so Svelte's own nested
  assignment syntax mutated the store in place - no write, no subscriber
  notified. Svelte now gets a copy, and the `set` Svelte compiles the
  assignment into writes the store with a correct `before`.

### Changed

- The store API is unchanged in shape and works on Svelte 4 and 5 (on 5,
  components written with `$store` compile in legacy mode).
- The write-back compares by value instead of an echo flag: Svelte queues a
  `set` made while it is notifying, so the flag was already down when the
  connector's own delivery came back.

## @stateref/connect-vue 3.4.0

The major follows Vue, so the breaking change below lands in a minor here.
Peer range is now `vue ^3.2.0` (was `^3.0.0`): the connector uses
`onScopeDispose`, which arrived in 3.2. Measured on 3.2.47, 3.5.10 and 3.5.43.

Requires `state-ref ^3.1.0` (was `^3.0.0`): tested only against 3.1.0, whose
`CI-30` fix keeps a subscription the connector ended from coming back.

### Breaking

- **A selected object or array is readonly** (DC-CN-04). `addr.value.city = 'x'`
  or `list.value.push(x)` is refused with Vue's readonly warning in
  development and the store is untouched - the rule the core and the other
  connectors already had. Write through `.value` of a selection instead: pick
  the leaf (`use(s => s.address.city).value = 'x'`) or replace the whole value
  (`addr.value = { ...addr.value, city: 'x' }`).

### Fixed

- **A nested write no longer changes the store behind its back** (F-V4). The
  connector wrapped the store's own object in `reactive`, so a nested write
  mutated the store in place with no subscriber notified, and the write the
  store saw a tick later had `before` equal to `after` - invisible to draft
  and sync change tracking.
- **Writes reach the store synchronously.** `city.value = 'x'` used to land on
  the next tick through a deep `watch`; reading the store in the same handler
  saw the old value.
- **Teardown follows the scope** (F-V2). `onScopeDispose` replaces
  `onUnmounted`, so a connector used inside an `effectScope` or a composable
  releases its subscription when that scope stops.

### Changed

- **No copy, no deep watch, no echo guard.** Reads go through the subscribed
  state-ref reference inside a `customRef`; writes go straight to the store.
  The guard that produced `CI-25`, `CI-26` and `CI-29` is gone; their
  regression tests still pass.

## @stateref/connect-preact 10.4.0

The major follows Preact, so a behavior change that would otherwise be a
major lands in a minor here - read the Changed entry before upgrading.

Requires `state-ref ^3.1.0` (was `^3.0.0`): tested only against 3.1.0, whose
`CI-30` fix keeps a subscription the connector ended from coming back.

### Fixed

- **A render that suspends no longer leaks its subscription** (F-P3,
  docs/connectors/DESIGN.md). The connector subscribed during render and
  released in an effect cleanup; a suspended render never commits, so nothing
  released it, and the next store write after unmount reached a dead setState
  and threw `TypeError: Cannot read properties of undefined (reading '__c')`.

### Changed

- **The subscription is made in an effect, after commit** - the same design
  as `@stateref/connect-react` 19.0.0, written with `preact/hooks` (no
  `preact/compat` dependency). A server render runs no effects and subscribes
  to nothing, without a `typeof window` check.
- **A mount renders twice**, for the same reason as the React connector: the
  second render collects the paths the component reads. Tests that counted
  renders exactly now count one more on mount.

## @stateref/connect-react 19.0.0

The major follows the newest React it supports; it still supports React 18
(`peerDependencies`: `react ^18.0.0 || ^19.0.0`).

Requires `state-ref ^3.1.0` (was `^3.0.0`): tested only against 3.1.0, whose
`CI-30` fix keeps a subscription the connector ended from coming back.

### Fixed

- **Components update under `<StrictMode>` again** (F-R1,
  docs/connectors/DESIGN.md). The connector subscribed during render and
  aborted in an effect cleanup. StrictMode's simulated unmount ended that
  subscription and the remount never made a new one: React 18.3 dropped the
  first write, React 19.3 never updated at all. A subscription also survived
  a StrictMode unmount.

### Changed

- **Built on `useSyncExternalStore`**, React's contract for external stores.
  The subscription is made after commit and ended by React, and the server
  render uses `getServerSnapshot` instead of a `typeof window` check.
- **A mount renders twice.** state-ref collects what a component reads while
  it renders through a subscribed reference, and there is none before the
  first commit - so the first render paints through a reference that
  subscribes to nothing, and the connector renders once more through the
  subscribed one. What is shown is correct from the first render; the second
  only collects paths (DC-CN-03). Tests that counted renders exactly now count
  one more on mount.

## 3.0.2

### Fixed

- **A browser console shows a reference's path again** (`CI-28`). Logging a
  reference in devtools printed `Object {…}` with the path nowhere in sight.

  2.x displayed it for free because the proxy's *target* was the display
  object `{ _navi, _type, _value }` and there was no `ownKeys` trap, so a
  browser rendered those three properties. That is the same lie that made
  `Object.keys(ref)` return `['_navi', '_type', '_value']` and spread copy
  debug junk, which 3.0.0 fixed (`CI-02`, `CI-03`) - and fixing it left the
  browser's default rendering with only real state to show.

  The fix is a `Symbol.toStringTag` **on the proxy's target**, so Chrome names
  the reference after its path: `Proxy(root.john.age)`. Neither runtime renders
  a proxy through its traps - Node swaps a proxy for its target, Chrome names
  it after the target and previews the target's properties - so a display
  affordance has to live there or it does not exist.

  Nothing is added to the object's shape. With the `ownKeys` and
  `getOwnPropertyDescriptor` traps in place, the target is invisible to every
  shape question, which is what 2.x could not manage: `Object.keys`, spread,
  `in` and `JSON.stringify` are unchanged, verified in both runtimes. Node
  console output already worked through its own inspect hook and is unchanged.

## 3.0.1

### Fixed

- **`createComputed` notified only the first subscriber** (`CI-27`). `result`
  and the proxy reading it lived in `createComputed`'s own closure, so every
  subscription to the same computed shared them. The first subscription to run
  wrote `result`; every later one then compared the same new value against it,
  found no change, and returned without notifying. A computed shared by nine
  components woke one of them.

  The shared closure is as old as the helper, but it was invisible until
  3.0.0 added the `equals` comparison that made a stale `result` mean "nothing
  changed" — so this is a 3.0.0 regression, not a 2.x defect. Each
  subscription now keeps its own `result` and its own proxy, which is what the
  comparison needs: what *that* subscriber last saw.

  Reported against 3.0.0 in application code where several components shared
  one computed.

## 3.0.0

The first release off the core improvement work. Twenty-six issues were filed
against the released 2.1.0 and its branch (`docs/core-improvement`); this
release closes them. Four changes can break code that worked on 2.x, which is
why this is a major (`DC-08`).

### Breaking

- **Debug handles are symbols.** `_value`, `_navi` and `_type` were string keys
  on every reference, so state that owned a property of one of those names was
  shadowed and the keys showed up in `ownKeys`. They are now registered symbols
  exported as `NAVI` and `TYPE` (`CI-02`, `DC-05`).
  *Migration:* `ref.a[NAVI]` instead of `ref.a._navi`.
- **`StateRefStore<T[]>` describes what the runtime actually provides.** The
  type used to promise array methods the proxy never had, so `ref.items.map()`
  type-checked and failed at runtime. Reads go through `.value` -
  `ref.items.value.map(...)` - which is what the documentation already taught,
  and `length` stays a reactive path (`CI-10`, `DC-04`).
  *Migration:* TypeScript will point at every site; the fix is `.value`.
- **A subscriber that throws no longer throws at the assignment.** The store is
  already updated by the time subscribers run, so raising there reported the
  failure at a place that had nothing to do with it and skipped every
  subscriber queued behind. Errors from a pass are now collected and reported
  together through `console.error` (`CI-05`, `CI-18`).
  *Migration:* if you relied on `ref.a.value = x` throwing, handle the error in
  the subscriber.
- **`watch(cb, { cache: false })` on a manual-sync store no longer allows
  direct writes.** Passing any option used to drop the store's mode, which
  silently made a manual-sync reference writable (`CI-01`).
  *Migration:* write through `updateRef`, or ask for `{ editable: true }`.

### Added

- **`createStore` and `createStoreManualSync` take a second argument,
  `{ trackDeps }`** (`CI-14`, `DC-02`). With it on, a subscriber's
  dependencies are re-collected on every run, so a path the callback has
  stopped reading stops waking it - a component with a conditional read stops
  re-rendering for the branch it did not take. 2.x had no such option and no
  way to get this behaviour; a subscription there only ever grew.

  **Off by default**, because the trade is narrow: re-collection costs about
  1.4x per notification delivered and saves whole notifications, so it only
  pays once it removes roughly 40% of them, and a subscriber with no
  conditional reads removes none. Through a framework connector it is
  narrower still - re-collection is driven by a store change, so a component
  branching on its own state never sheds a path. Turn it on where it pays:
  a subscriber whose branch condition lives in the store.

### Fixed

- **`combineWatch` and `createComputed` leaked subscriptions** - both dropped
  the `AbortSignal` the caller returned, so a component connected through
  either kept its subscription and its `setState` closure after unmount, on
  every framework (`CI-06`, `CI-07`).
- **`createComputed` fired when its derived value had not changed** and offered
  no way to unsubscribe (`CI-07`).
- **`cloneDeep` lost data**: symbol keys, `Date`, `Map`, `Set` and `RegExp` all
  came back as plain objects, and a circular reference overflowed the stack
  (`CI-08`, `DC-07`).
- **Writing through a missing intermediate path** threw
  `TypeError: Cannot set properties of undefined`. It now names the path and
  the segment that is not an object. Missing paths are still not created
  (`CI-04`, `DC-01`).
- **The proxy answers the rest of the protocol**: `JSON.stringify` no longer
  recurses forever, and `Object.keys`, `in`, spread and `delete` behave
  (`CI-02`, `CI-03`).
- **A subscriber that writes the path it reads** recursed until the stack
  broke, and the `RangeError` was swallowed by the error reporter - whose own
  `console.error` then overflowed too, leaving the store stopped mid-way with
  nothing to read. Propagation deeper than 100 levels now throws an error
  naming the path (`CI-23`, `DC-16`).
- **An `AbortSignal` that fired while a change was propagating was undone.**
  The subscription was removed and then re-registered by its own callback's
  reads, and could never be torn down again because the signal had already
  fired (`CI-24`, `DC-17`).
- **`cache: false` polluted the cache** it was asking to bypass, handing the
  next caller a reference belonging to one of the extra subscriptions
  (`CI-16`).

### Performance

- Reading a leaf 8 deep, 50,000 times: **325.6 ms → 12.1 ms** (`CI-11`,
  `CI-19`).
- Writing with 1,600 idle subscribers: **35.6 ms → 0.2 ms** (`CI-12`).
  Subscriptions are identified by path-tree node identity instead of a string
  built per access, and a write examines only the subscriptions it could have
  touched (`DC-10`, `DC-12`).
- **References are stable**: `ref.a === ref.a` (`CI-15`).
- **The path tree no longer grows without bound.** A node is created where a
  subscription reaches, not wherever a proxy lands, so a store over an open key
  space - array indices, uuids - stops accumulating: 10,000 write-only keys
  went from 10,003 nodes to 3, and a parent write after 64,000 of them from
  22.85 ms to 0.00 ms (`CI-22`, `DC-14`).
- Bundle: 1,945 B → 3,318 B minified+gzip. The budget was reset twice as the
  measurement was corrected and once to pay for `CI-23`/`CI-24` (`DC-09`).

### Not changed, on purpose

- **Writes are not batched.** One assignment notifies once, synchronously.
  Deferring propagation was measured and rejected: it buys less than it costs
  in predictability, and the re-entrancy guarantees depend on a pass finishing
  before the next begins (`CI-13`, `DC-03`, `INV-4`).
- **No `dispose()`.** Teardown stays the two paths that exist: return an
  `AbortSignal`, or return `false` (`CI-17`, `DC-06`).

---

## @stateref/connect-vue 3.3.0

- **A store change arriving in the same turn as a component's mount was
  dropped.** The connector's echo guard was armed by its own first run, which
  has nothing to echo - it only creates the reactive - and only cleared on a
  microtask (`CI-25`).
- **A value passing through `0`, `''`, `false` or `null` broke the component
  permanently.** Whether to update the reactive or create it was decided on the
  truthiness of its current value, so a falsy value replaced the object the
  template was bound to and left the component wired to an orphan (`CI-26`).

## @stateref/connect-react 18.3.0, @stateref/connect-preact 10.3.0, @stateref/connect-svelte 4.3.0, @stateref/connect-solid 1.3.0

- `peerDependencies` now accepts `state-ref@^3.0.0`.
