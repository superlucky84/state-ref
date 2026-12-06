# @stateref/sync

Optional query cache, editable resource, and mutation package for `state-ref`. Importing `state-ref` alone does not load this package. The package is an ESM entry point and has no draft or TanStack runtime dependency.

## Component queries

In component code, use your connector's `./sync` entry. It gives the component its own observer of a query: mounting loads it, a key change switches to the new key, and unmounting releases it. Install `@stateref/sync@^0.3.0` next to the connector (an optional peer); every `./sync` entry is ESM-only.

```tsx
import { createSyncClient } from '@stateref/sync';
import {
  SyncClientProvider,
  useSyncQuery,
} from '@stateref/connect-react/sync';

type Account = { name: string; city: string };
const client = createSyncClient(); // one per browser app

export function App() {
  return (
    <SyncClientProvider client={client}>
      <AccountCard id={1} />
    </SyncClientProvider>
  );
}

export function AccountCard({ id }: { id?: number }) {
  const [account, q] = useSyncQuery({
    queryKey: ['account', id ?? null],
    enabled: id != null,
    staleTime: 30_000,
    queryFn: async ({ signal }): Promise<Account> => {
      const response = await fetch(`/api/accounts/${id}`, { signal });
      if (!response.ok) throw new Error('Could not read the account');
      return response.json();
    },
  });

  if (!account.enabled.value) return <p>Pick an account</p>;
  if (account.status.value === 'pending') return <p>Loading...</p>;
  if (account.status.value === 'error') return <p>Could not load</p>;
  return (
    <section>
      <input
        value={account.data.name.value ?? ''}
        onChange={event => {
          const handle = q.handle();
          if (handle?.status.value.loaded)
            handle.ref.name.value = event.target.value; // local edit
        }}
      />
      <p>{account.data.city.value}</p>
      <button onClick={() => void q.refetch().catch(() => {})}>Refresh</button>
      <button onClick={() => q.invalidate()}>Invalidate</button>
    </section>
  );
}
```

`account` is the readonly display state, the same shape as an explicit handle's `display` described below: the query status (`status`, `fetchStatus`, `loaded`, `error`, ...) plus `data`, `isPlaceholder`, `errorSource`, `queryKey` and `enabled`. Read leaves with `.value`; only the paths a render reads are subscribed. Pass a plain options object on every render (props in it are fine). The options are the query options plus `select`, `placeholderData`, `equals` and `enabled`. Each entry provides a framework-idiomatic context injector and reader (and also accepts an explicit `client` as the first argument to override or skip context):

| Entry                                                                                                                      | Function          | Context API                                                                           | Options                                                                                                  | First value                                                                |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [`@stateref/connect-react/sync`](https://github.com/superlucky84/state-ref/blob/main/packages/connect-react/README.md)     | `useSyncQuery`    | `<SyncClientProvider client>`, `useSyncClient()`                                      | object, every render                                                                                     | display ref: `account.data.name.value`                                     |
| [`@stateref/connect-preact/sync`](https://github.com/superlucky84/state-ref/blob/main/packages/connect-preact/README.md)   | `useSyncQuery`    | `<SyncClientProvider client>`, `useSyncClient()`                                      | object, every render                                                                                     | display ref: `account.data.name.value`                                     |
| [`@stateref/connect-vue/sync`](https://github.com/superlucky84/state-ref/blob/main/packages/connect-vue/README.md)         | `useSyncQuery`    | `app.use(SyncClientPlugin, { client })`, `provideSyncClient(client)`, `useSyncClient()` | getter `() => ({ ... })` that reads refs with `.value`; a plain object is fixed and does not unwrap refs | selector: `account(ref => ref.data.name.value)` returns `Readonly<Ref<V>>` |
| [`@stateref/connect-solid/sync`](https://github.com/superlucky84/state-ref/blob/main/packages/connect-solid/README.md)     | `createSyncQuery` | `<SyncClientProvider client>`, `useSyncClient()`                                      | object or accessor `() => ({ ... })`                                                                     | selector returning `Accessor<V>`                                           |
| [`@stateref/connect-svelte/sync`](https://github.com/superlucky84/state-ref/blob/main/packages/connect-svelte/README.md)   | `createSyncQuery` | `setSyncClient(client)`, `getSyncClient()`                                            | object or `Readable` options store, during component initialization (store API only)                     | selector returning `Readable<V>`                                           |
| [`@stateref/connect-lithent/sync`](https://github.com/superlucky84/state-ref/blob/main/packages/connect-lithent/README.md) | `createSyncQuery` | `<SyncClientProvider client>`, `withSyncClient(client, fn)`, `useSyncClient()`        | object or props getter, created once in the mounter                                                      | `display ref`: `account.data.name.value`                                   |

The second value, `q`, is the same object for the observer's life in every entry. What holds for all of them:

- **Lifecycle.** Rendering creates nothing. The first subscription (mount or commit) attaches: it opens the query, loads it if stale, and shares an in-flight READ with other observers of the key. When the last one ends, the handle is released after a short release schedule (one macrotask by default; Preact waits until after paint), so StrictMode and same-commit route swaps never cancel or repeat a READ. In tests with fake timers, advance them past the schedule (`await vi.advanceTimersByTimeAsync(0)` for the default) before asserting the handle is gone.
- **Keys.** A key change shows the new key from the first render (its cached value, or pending). Previous data is only displayed when explicitly requested with `placeholderData`, as below; a late result of the previous key never replaces the new key. A key cannot contain `undefined`, so a dependent query writes `queryKey: ['user', id ?? null], enabled: id != null`. `enabled: false` shows idle with the key and owns nothing. An invalid key (such as one holding a state-ref ref instead of its `.value`) or a non-boolean `enabled` does not throw in render; it shows `status: 'error'` with `errorSource: 'source'`.
- **Loading UI.** The first render's `fetchStatus` is the cache as it is: `'idle'` before mount even though a READ is about to start. Use `status === 'pending'` for loading UI; the server and the first client render then match.
- **`q`.** `q.refetch()` returns `Promise<T>` and rejects with `This query observer is not attached.` before attach, while disabled and on the server. `q.invalidate()` invalidates the key and, while attached and enabled, reads it again; `client.invalidate(key)` only marks it stale. `q.handle()` returns the query's own handle, or `null` before attach, while disabled and on the server. Use it for local edits once `status.value.loaded` is true, as in the example, and as `query` in mutation `links`; never dispose it: the observer owns it.
- **Options.** Inline `queryFn`, `retryDelay` and `initialData` literals are fine. Changing a primitive option such as `staleTime` reopens the same key without cancelling its READ; `select` and `placeholderData` changes reproject with structural sharing. A `select` that returns a `Map`, a `Set`, a class instance or a function is not structurally shared and republishes on every commit: memoize it or pass `equals`.
- **SSR.** Create a `createSyncClient({ ssr: true })` client per request and provide it at the request root (Provider / `SyncClientPlugin` / `setSyncClient` / `withSyncClient`). The entries never attach or READ there, so fill the cache before rendering (`await client.prefetch(options)` or `ensure`), `dehydrate()` it, and `hydrate()` the browser client before rendering. Svelte's store API subscribes on the server too, which is why `ssr: true` matters most there.
- **Client & context.** Provide one client at the app (or SSR request) root and call `useSyncQuery(options)` / `createSyncQuery(options)` without passing `client` on every component; use `useSyncClient()` (`getSyncClient()` in Svelte) for mutations or cache commands. Pass an explicit first argument (`useSyncQuery(otherClient, options)`) when you need to override context or omit a provider. Nested providers override the outer client for their subtree. The resolved client stays fixed for the component's lifetime: React and Preact throw `This query observer is bound to another client.`; to switch clients, remount with a new `key`.
- **Shared bundles.** Bundles that share one client through `state-ref/shared` must ship the same `@stateref/sync` (0.3 or later); otherwise the entry throws `This sync client has no observe(); align the @stateref/sync versions of the bundles on this page.` Connectors share their context key across separate copies running on the same UI framework runtime.

**Writing your own hook.** The entries are built on `client.observe(options, settings?)`, which returns a low-level `QueryObserver` (`watch`, `peek`, `matches`, `setOptions`, `controls`) for people adding a hook for another framework; app code uses the entries. Rendering reads `watch()` or `peek(options)` and changes nothing, the first callback subscription attaches, and `setOptions` runs outside render (after commit, or in a reaction before render). A callback subscription with no end signal keeps the observer attached. `settings.scheduleRelease(release)` sets the release schedule. See the types in [`observe.ts`](https://github.com/superlucky84/state-ref/blob/main/packages/sync/src/observe.ts) and the React entry, [`connect-react/src/sync.ts`](https://github.com/superlucky84/state-ref/blob/main/packages/connect-react/src/sync.ts), as a reference.

### Keep the previous page while loading

Available since `@stateref/sync` 0.4.0.

Component queries accept `placeholderData: keepPreviousData`. The helper returns
this observer's last loaded raw data while the new key has no data. The new key's
cache or `initialData` always wins. This works in every connector's `/sync` entry.

<!-- doc-example: continue -->

```tsx
import { useState } from 'react';
import { keepPreviousData } from '@stateref/sync';

type ItemsPage = { items: { id: number; name: string }[]; hasNextPage: boolean };

async function fetchItems(page: number, signal: AbortSignal): Promise<ItemsPage> {
  const response = await fetch(`/api/items?page=${page}`, { signal });
  if (!response.ok) throw new Error('Could not load items');
  return response.json();
}

export function ItemPages() {
  const [page, setPage] = useState(1);
  const [items] = useSyncQuery(client, {
    queryKey: ['items', page],
    queryFn: ({ signal }) => fetchItems(page, signal),
    placeholderData: keepPreviousData,
  });
  const preview = items.isPlaceholder.value;
  if (items.status.value === 'pending' && !preview) return <p>Loading...</p>;
  if (items.status.value === 'error') return <p>Could not load items</p>;
  return (
    <section aria-busy={preview}>
      <p>{preview ? `Loading page ${page}...` : `Page ${page}`}</p>
      <ul style={{ opacity: preview ? 0.5 : 1 }}>
        {(items.data.items.value ?? []).map(item => <li key={item.id}>{item.name}</li>)}
      </ul>
      <button disabled={page === 1 || preview} onClick={() => setPage(p => p - 1)}>Previous</button>
      <button disabled={preview || !items.data.hasNextPage.value} onClick={() => setPage(p => p + 1)}>Next</button>
    </section>
  );
}
```

Unlike TanStack Query v5, a placeholder keeps `status: 'pending'` and
`loaded: false`; `isPlaceholder` reports that there is display data. Use
`status === 'pending' && !isPlaceholder` for a full loading screen. Another
difference is that confirming `enabled: false` clears retained history;
re-enabling has no previous preview unless the key has actual cached data.
Invalid confirmed options clear history as well.

Placeholders never enter the new key's cache, editable resource, mutation submission or SSR
snapshot. `q.handle()` remains the new key's handle: check its own `loaded`
before editing. A first READ failure removes the placeholder.

A callback can choose which transitions to retain. It receives the previous raw
data (before the current `select`) and readonly key context. For example, only
keep data when the first key segment still identifies the same list:

<!-- doc-example: continue -->

```ts
import type { PlaceholderDataFunction } from '@stateref/sync';

const sameListPreview: PlaceholderDataFunction<ItemsPage> = (previous, context) =>
  context.previousQueryKey?.[0] === context.queryKey[0] ? previous : undefined;
// useSyncQuery(client, { ...options, placeholderData: sameListPreview });
```

Callbacks must be pure and may run during render. If one throws, this display
shows `errorSource: 'placeholder'`; the underlying READ continues and success
restores the data. Each component retains its own last loaded data, including
local edits. A new component or SSR render does not borrow another one's history.
Memoization and render consistency details are documented in the
[observer API](https://superlucky84.github.io/state-ref/#/api/sync).

The callback extension is for component observers (`ObserveOptions`). Explicit
`client.query` and `infiniteQuery` handles still take value-only placeholders.
Passing `keepPreviousData` to an explicit handle, including
`client.query({ source, resolve })`, is a function payload and does not enable
previous-data retention. Use a component `/sync` entry for callback previews.
For function-valued observer payloads, wrap the preview in a factory:
`placeholderData: () => functionValue`.

## Explicit handles

Explicit handles remain the tool for stores and services that own a query beyond one component: `client.query(...)` returns a handle you `load()` and `dispose()` yourself, and a component shows it with `connectReactView(query.watchDisplay)` or the matching connector. The rest of this README documents the client through them.

```ts
import { createSyncClient } from '@stateref/sync';

type Account = { address: { city: string } };
const client = createSyncClient(); // create one per app or SSR request
const account = client.query({
  queryKey: ['account', 1],
  queryFn: async ({ signal }): Promise<Account> => {
    const response = await fetch('/account/1', { signal });
    return response.json();
  },
});

await account.load();
account.ref.address.city.value = 'Busan';
account.isDirty(); // true
account.changes(); // server baseline -> current local edit
```

Tools can inspect cache metadata without reading query payloads:

<!-- doc-example: continue -->

```ts
const stopObserving = client.subscribeCache(event => {
  // event.type: 'added' | 'updated' | 'removed'
  console.log(event.type, event.entry.queryKey, event.entry.status);
});
const currentCache = client.inspectCache();
stopObserving();
```

`inspectCache()` returns the current client only. Events retain their metadata
from the change and arrive in order in a microtask, after the current synchronous
cache transition. The entry also includes `kind` and active handle count (`owners`).
Query data, local edits, mutation inputs, and the caller-owned `status.error`
object are omitted. Dispose the listener
with its returned function when the tool or plugin closes. Listener errors do
not change query outcomes. This is a read-only integration boundary, not a
TanStack devtools or plugin compatibility API.

WRITE operations are observable on a separate stream that shares the same
delivery order:

<!-- doc-example: continue -->

```ts
const stopWatching = client.subscribeMutations(event => {
  // event.type: 'started' | 'updated' | 'settled'
  console.log(
    event.entry.operationId,
    event.entry.phase,
    event.entry.linkedKeys
  );
});
const running = client.inspectMutations();
stopWatching();
```

`inspectMutations()` lists only operations that have not settled yet, in start
order. `phase` is diagnostic: `queued` means the operation is waiting on its
`scope`, and it differs from `MutationStatus.phase`. `updated` events report the
`queued` to `pending` transition and each retry `attempt`. A `settled` event
carries the final snapshot and the client then drops the operation, so keep your
own history if you need one. An operation that throws before it becomes pending
(a stale submission, for example) produces no event. The input, the response,
caller-owned error objects and the `idempotencyKey` value are omitted;
`idempotent` only reports whether a key was supplied. Observing a `success`
phase is a diagnostic signal, never a reason to resend an `unknown` or
`sync-error` operation.

Mutation input can have a different shape from query data. Capture the edits
you intend to submit immediately before `run`; the capture contains an immutable
value and change snapshot. A captured version becomes stale if the resource is
edited before `run` starts.

<!-- doc-example: continue -->

```ts
const submission = account.capture();
const save = client.mutation({
  mutationFn: (input: { city: string }, { signal, idempotencyKey }) =>
    api.saveCity(input, { signal, idempotencyKey }),
});
const result = await save.run(
  { city: submission.value.address.city },
  {
    links: [
      {
        query: account,
        submission,
        accept: { kind: 'refetch' },
        onReject: 'keep',
      },
    ],
  }
);
account.dispose();
```

`run` clones the input with `structuredClone` before calling `mutationFn`; inputs
must be cloneable. `start` additionally returns a request ID, readonly status
ref, result Promise, and abort/dispose methods. An unlinked mutation runs
independently and never clears resource edits. Linked mutation results are
`success`, `sync-error` (WRITE succeeded but acceptance or READ failed),
`rejected` (the server explicitly refused the WRITE with
`MutationRejectedError`), or `unknown` (transport outcome is uncertain).
An unknown result keeps edits and is never automatically retried. Explicit
retry requires a server-supported `idempotencyKey`. Callback failures are
reported as `callbackError` without changing the WRITE result.

Each link chooses its own acceptance: `refetch`, `response` with `select`,
`submitted` when the server contract guarantees the submitted values were
accepted, or `none`. `account.acceptServer(value)` performs a cache-only
acceptance of a known server value; it sends no WRITE and excludes an older
READ. A confirmed rejection can keep edits or remove only unchanged submitted
edits via `onReject: 'remove'`. Later input survives, including a return to the
old baseline while the WRITE is pending. The linked query's `status.pending`
tracks the operation separately from `dirty`.

For SSR, transfer only settled, clean server baselines between separate clients:

<!-- doc-example: skip - uses the `options` object the next section introduces -->

```ts
const server = createSyncClient({ ssr: true });
const source = server.query(options);
await source.load();
const snapshot = JSON.parse(JSON.stringify(server.dehydrate()));

const browser = createSyncClient();
browser.hydrate(snapshot); // before creating any query handles
const restored = browser.query(options);
```

The snapshot preserves query keys, server data, freshness times, invalidation,
and editability. Data must be JSON-compatible. `dehydrate()` rejects local edits,
in-flight READ/linked WRITE operations, and unconfirmed WRITE outcomes rather
than silently dropping them. `status.unconfirmed` remains true after an unknown
WRITE outcome or failed post-WRITE reconciliation until a successful READ or
known server value is accepted. Such entries are retained through GC. This is
SSR cache transfer, not local-edit persistence or offline mutation recovery.

Known server data may seed an empty cache entry before the first READ. Use
`initialData` only for a complete, confirmed server value; it becomes the
editable baseline and can be included in an SSR snapshot. `initialUpdatedAt`
defaults to the installation time and controls freshness with `staleTime`.

<!-- doc-example: continue -->

```ts
const options = {
  queryKey: ['account', 1],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    api.readAccount(1, { signal }),
  staleTime: 30_000,
};
await client.prefetch(options); // cache success; ignore load rejection
const fresh = await client.fetch(options); // fresh cache or READ; throws errors
const cached = await client.ensure(options); // confirmed cache, even if stale
const seeded = client.query({ ...options, initialData: knownAccount });
```

These calls share the client's cache and in-flight READ by key. Temporary
`fetch/prefetch/ensure` options do not replace an existing query handle's
options. `ensure` returns the confirmed server baseline, even if a local edit
exists; an unconfirmed WRITE requires a new READ. Invalid key, time, or initial
data setup still rejects from `prefetch`. Editable results returned by
`load/fetch/ensure` are frozen copies; edit through the query ref.

Placeholder data and observer-specific selection belong to one observer, not
to the shared cache. They are options on the query, and what they produce is
the handle's `display`:

<!-- doc-example: skip - the query type comes from the reader's `api` module, and `StateRefStore<any>` has no property types -->

```ts
const account = client.query({
  queryKey: ['account', 1],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    api.readAccount(1, { signal }),
  placeholderData: previewAccount,
  select: account => account.address.city,
});
account.display.data.value; // this observer's placeholder or selected value
await account.load(); // explicit READ
account.ref.address.city.value = 'Busan'; // edit the shared resource
account.dispose();
```

`display` and `watchDisplay` are readonly. The state is the query status plus
`data`, `isPlaceholder`, `errorSource`, `queryKey`, and `enabled` — the status
fields keep their names, so `display.dirty` and `display.version` read the same
as `status.dirty` and `status.version`. There is no `phase`: it was `status`
plus a placeholder flag, and `isPlaceholder` carries that fact.

`display` is built on first access, so a consumer that only edits the resource
pays nothing for it. A placeholder is observer-local and never enters
`dehydrate()` or the editable resource. After a first READ error it disappears;
a refetch error retains previously loaded data. `select` sees current local
edits, but its result never replaces the cached query shape. An optional
`equals` compares selected values (default: `Object.is`); select and comparison
errors affect that observer, not the shared query. A fixed key does not start a
READ automatically. For a reactive key or a dependent query, give `query` a
`state-ref` source instead of a key:

<!-- doc-example: continue -->

```ts
import { create } from 'state-ref';

const input = create({ accountId: null as number | null, enabled: false });
const live = client.query({
  source: input.watch,
  resolve: ({ accountId, enabled }) =>
    accountId === null
      ? null
      : {
          queryKey: ['account', accountId],
          queryFn: ({ signal }) => api.readAccount(accountId, { signal }),
          enabled,
        },
  select: account => account.address.city,
});
input.updateRef.accountId.value = 1;
input.updateRef.enabled.value = true; // starts a READ automatically
live.display.data.value; // selected current key only
live.display.queryKey.value; // ['account', 1]
// After the baseline loads: live.ref.address.city.value = 'Busan';
live.dispose();
```

`null` or `enabled: false` clears the display and releases the current query.
`display` is one stable observation point for the handle's whole life and
reports `enabled` and `queryKey` even while there is no active key. In that
state `ref`, `watch`, `status` and the operations throw
`This query has no active key.`, so check `display.enabled` first. Each source
update reconnects with its new options, including when the key is unchanged.
A ref held from the previous key refuses every access afterwards. An
unowned in-flight READ is aborted and cannot install a late result; another
owner of the same key keeps its shared READ. Neither placeholder nor selected
display data enters the shared cache. One-way lifecycle wiring is available
through `connectReactView`, `connectPreactView`, `connectVueView`,
`connectSvelteView`, `connectSolidView`, and `connectLithentView`. Each connector ends its UI
subscription on unmount; the owner of `live` calls `live.dispose()` when the
view itself is no longer needed. Edit actual data through `live.ref` after it
loads (check `live.display.enabled` first).

For numbered pagination, include the page in the key the source resolves to.
Each page then has its own cache entry. A `placeholderData` value is only a
display preview for the new key; it never becomes that page's server baseline.
Use `client.prefetch`, `fetch`, or `ensure` with the same page key to prepare it.

For an accumulating list, use one infinite query key:

<!-- doc-example: continue -->

```ts
const feed = client.infiniteQuery({
  queryKey: ['feed'],
  queryFn: ({ pageParam, signal }) => api.readFeed(pageParam, { signal }),
  initialPageParam: 0,
  getNextPageParam: lastPage => lastPage.nextCursor,
  getPreviousPageParam: firstPage => firstPage.previousCursor,
  maxPages: 3,
});
await feed.load();
if (feed.hasNextPage()) await feed.fetchNextPage();
feed.ref.value.pages; // retained pages
feed.ref.value.pageParams; // matching cursors
feed.dispose();
```

`null` or `undefined` from a cursor callback means that direction has ended.
`fetchPreviousPage()` prepends a page. `maxPages` trims the opposite end when
adding a page, and a refetch reloads retained pages sequentially, recomputing
following cursors. Concurrent additions to the same key run in order; a forced
refetch can cancel a pending page READ, and its late response cannot enter the
cache. Different page keys can load in parallel. Infinite pages are readonly:
send edits with an explicit mutation and invalidate or refetch the list. The
page parameters must be JSON-compatible. The aggregate can be dehydrated when
its page data is JSON-compatible and no READ is pending; hydration restores its
infinite query kind. Handles sharing a key must use the same initial page
parameter and `maxPages` policy.

For the same aggregate, `fetchInfinite`, `prefetchInfinite`, and
`ensureInfinite` prepare the cache without retaining a query handle.
`prefetchInfinite` swallows READ failures, while `ensureInfinite` can return a
confirmed stale baseline. An unconfirmed baseline is checked by a READ.
These calls do not replace an active infinite query's reader or automatic
refetch policy. `infiniteQuery` takes the same display options:

<!-- doc-example: continue -->

```ts
const feedOptions = {
  queryKey: ['feed'],
  queryFn: ({
    pageParam,
    signal,
  }: {
    pageParam: number;
    signal: AbortSignal;
  }) => api.readFeed(pageParam, { signal }),
  initialPageParam: 0,
  getNextPageParam: (lastPage: { nextCursor: number | null }) =>
    lastPage.nextCursor,
};
await client.prefetchInfinite(feedOptions);
const cachedFeed = await client.ensureInfinite(feedOptions);
const feedView = client.infiniteQuery({
  ...feedOptions,
  select: data => data.pages.length,
});
await feedView.load();
if (feedView.hasNextPage()) await feedView.fetchNextPage();
feedView.dispose();
```

The fixed-key infinite view uses the same readonly display state as `view`.
Its placeholder, selection, and comparison belong to that observer and do not
enter the shared cache. The same handle exposes the infinite page methods. It
does not start a READ until `load()` or another page method is called.

Focus, reconnect, and polling policies become active after a handle's first
`load()` or `refetch()`. An active reactive key performs that first load
automatically. Provide a client-scoped environment when the host has focus and
connectivity events. Call the browser adapter only where browser globals exist:

<!-- doc-example: skip - opens a second client to show the browser environment -->

```ts
import { createBrowserSyncEnvironment } from '@stateref/sync';

const environment = createBrowserSyncEnvironment();
const client = createSyncClient({ environment });
const account = client.query({
  queryKey: ['account', 1],
  queryFn: ({ signal }) => api.readAccount(1, { signal }),
  staleTime: 30_000,
  refetchOnFocus: true, // default; stale data only
  refetchOnReconnect: 'always', // include fresh data
  refetchInterval: 60_000,
  refetchIntervalInBackground: false, // default
});
await account.load();
```

`false` disables a focus or reconnect policy. Events run only while the
environment is focused; online modes also require connectivity. Polling is
opt-in and pauses in the background unless explicitly enabled. Same-key observers and
already running READs share one request. Automatic results use the normal
resource rebase rules, so local edits remain and overlapping server changes
become conflicts. Linked WRITEs block automatic READs. Disposing the last
started observer removes the environment subscription, and disposing each
handle clears its polling timer. SSR clients create neither event subscriptions
nor polling timers. Without an environment there are no focus/reconnect events;
polling treats the host as focused and online.

Each query can choose `networkMode: 'online' | 'always' | 'offlineFirst'`.
`online` is the default: an offline READ stays pending with
`status.fetchStatus.value === 'paused'`, then resumes on reconnect. `always`
runs and retries offline; its default reconnect refetch policy is `false`,
though an explicit `refetchOnReconnect` can enable it. `offlineFirst` tries
the query function once while offline, allowing a local cache hit, and pauses
a failed retry until reconnect. `always` queries can also refetch on focus or
poll while offline. A paused request keeps its previous data and local edits;
invalidation or disposal cancels the wait. SSR treats the environment as
online. `navigator.onLine` is only a browser connectivity hint, so hosts can
inject their own `SyncEnvironment` and queries that do not need network access
can use `always`. Mutations retain their explicit retry and unknown-result
rules. Offline standalone commands can use the explicit queue below.

Clean server baselines can be stored with an app-owned string storage. Save
and restore are explicit operations, and restore requires a new, empty client:

<!-- doc-example: skip - reuses the name `options` for the persistence options -->

```ts
import {
  createSyncClient,
  saveSyncSnapshot,
  restoreSyncSnapshot,
} from '@stateref/sync';

const options = { key: 'account-baseline', buster: 'api-v1', maxAge: 60_000 };
await saveSyncSnapshot(client, localStorage, options);
const restored = createSyncClient();
await restoreSyncSnapshot(restored, localStorage, options);
```

`saveSyncSnapshot` rejects dirty resources, pending READs, linked WRITEs and
unconfirmed baselines. Expired or differently busted snapshots are ignored
without deleting stored data. Malformed snapshots throw before changing the
client. `localStorage` is an example; `SyncStorage` also accepts asynchronous
methods. Storage keys must have one owner and should be scoped to the app's
current user and data partition.

To preserve local edits and an unconfirmed baseline, use the separate schema 2
recovery snapshot. It includes the server baseline, displayed value, change
IDs and conflict origins. Restore it into an empty client before opening
query handles:

<!-- doc-example: continue -->

```ts
import {
  saveLocalSyncSnapshot,
  restoreLocalSyncSnapshot,
} from '@stateref/sync';

const localOptions = { key: 'account-local', buster: 'api-v1', maxAge: 60_000 };
await saveLocalSyncSnapshot(client, localStorage, localOptions);
const recovered = createSyncClient();
await restoreLocalSyncSnapshot(recovered, localStorage, localOptions);
```

The local snapshot accepts only JSON-compatible, loaded data and rejects an
active READ, linked WRITE, or unloaded unconfirmed WRITE. Restore starts no
READ or WRITE. Recreate the query handle with its query function; a later READ
rebases the restored edit through the normal conflict rules. An unconfirmed
WRITE remains unconfirmed until a successful READ or explicit known server
value. Keep this storage key separate from the clean baseline and command
queue. A saved local snapshot does not contain an active mutation's DTO or
submission record and cannot resume a linked WRITE.

For one linked submission, keep its DTO and local recovery snapshot together
under another storage key. A submission may link several queries; stage the
exact selected changes per link, then explicitly send after the host is
online:

<!-- doc-example: continue -->

```ts
import { openPersistedLinkedMutation } from '@stateref/sync';

const linked = await openPersistedLinkedMutation({
  storage: localStorage,
  key: 'account-linked',
  buster: 'api-v1',
  isOnline: () => navigator.onLine,
});
await linked.stage(client, {
  id: 'city-42',
  input: { city: account.ref.address.city.value },
  idempotencyKey: 'city-42',
  links: [
    {
      query: account,
      ids: account
        .changes()
        .filter(change => change.path.join('.') === 'address.city')
        .map(change => change.id),
      accept: 'submitted',
    },
    { query: preferences, accept: 'refetch', onReject: 'remove' },
  ],
});
// null while offline; the handles must match the staged keys, in any order
const outcome = await linked.send(client, [account, preferences], save);

// On a new client, before opening query handles:
const restarted = createSyncClient();
const saved = await openPersistedLinkedMutation({
  storage: localStorage,
  key: 'account-linked',
  buster: 'api-v1',
});
saved.restore(restarted); // restores local data; does not send a WRITE
const restoredAccount = restarted.query({
  queryKey: ['account', 1],
  queryFn: ({ signal }) => api.readAccount(1, { signal }),
});
```

`send` checks the staged query baseline and edits, writes an `inFlight`
marker and an unconfirmed recovery snapshot before calling `mutationFn`, and
records the result afterward. The stored format is schema 2; an earlier
single-link record is refused as an unsupported version, so change `buster`
when upgrading. A failed marker write prevents the WRITE. On
restart, `inFlight` becomes `unknown`; inspect and reconcile it with the
server before calling `discard()`. It is never replayed automatically. A
successful linked record stays available until discarded. Each link carries the
serializable `none`, `submitted`, or `refetch` acceptance policy and its own
rejection policy; `response.select` needs a function, so it still requires
direct `mutation.run`. `send` rechecks every link first and starts no WRITE if
any one of them changed, and the pre-WRITE recovery snapshot marks every linked
query unconfirmed. The result is recorded per job: if only some links fail to
reconcile, the job is `sync-error` and the links that already applied are not
rolled back. A pre-send edit or baseline change on any link requires discarding
and staging again. If the
result record cannot be saved, the WRITE may already have occurred and the
next startup treats its `inFlight` marker as unknown. Follow-up edits during
an active WRITE are captured after it settles when local dehydration succeeds.
Open the record with `checkpoint: true` to also keep those edits durable while
the WRITE is still running: the stored snapshot is refreshed on every local
change, bursts collapse into one trailing write, and a failed checkpoint leaves
the previous snapshot without cancelling the WRITE or the recorded result. A
checkpoint keeps every linked query marked unconfirmed, so a crash still
recovers into a state that is never replayed automatically. Checkpointing costs
one storage write per change, so it is off by default.

`client.dehydrateLocal()` refuses a query with an active READ or linked WRITE.
Pass `{ inFlight: 'unconfirmed' }` to store it conservatively instead — a linked
WRITE marks the query unconfirmed and invalidated, an active READ only
invalidated. That is the mode a checkpoint uses; the default stays `'reject'`. Save any remaining local edits to a separate local
snapshot before discarding a completed linked record. Use one writer per storage key and separate keys for
linked submissions, clean baselines, local snapshots, and standalone commands.

For an independent command, register a mutation handle and queue a JSON DTO
with a server-supported idempotency key. Call `resume()` after confirming the
host is online:

<!-- doc-example: skip - uses the `environment` from the skipped browser-environment block -->

```ts
import { openPersistedMutationQueue } from '@stateref/sync';

const send = client.mutation({
  mutationFn: (input: { note: string }, { idempotencyKey }) =>
    api.sendNote(input, { idempotencyKey }),
});
const queue = await openPersistedMutationQueue({
  storage: localStorage,
  key: 'pending-notes',
  buster: 'api-v1',
  maxAge: 24 * 60 * 60 * 1000,
  commands: { send },
  isOnline: () => navigator.onLine,
});
await queue.enqueue({
  id: 'note-42',
  command: 'send',
  input: { note: 'Hello' },
  idempotencyKey: 'note-42',
});
await queue.resume();

// Or let a reconnect call resume() for you:
const stopAutoResume = queue.autoResume(environment, {
  onSettled: results => console.log(results.map(item => item.result.kind)),
  onError: error => report(error),
});
```

`autoResume(environment, handlers?)` automates only _when_ `resume()` runs, never
which jobs may run: every rule below still applies. It reacts to `reconnect`,
not `focus`, checks `environment.isOnline()` first, and runs once immediately
when it attaches while already online. Runs never overlap and events arriving
during a run collapse into one trailing run. Results go to `onSettled`, a
failure of `resume()` itself to `onError`, and a throwing handler does not stop
later resumes. The returned disposer stops future runs, including one already
queued behind a running resume. An automatic resume never calls
`retryUnknown`, so an `unknown` job keeps blocking the queue until you decide.
A linked submission is deliberately excluded: sending one needs live query
handles and a local state only the app knows is still current, so it stays
explicit.

The queue writes an `inFlight` marker before every WRITE. On restart, an
`inFlight` job becomes `unknown`; it and later queued jobs are held. An unknown
job can be staged again only with `retryUnknown(id)`, which reuses its key.
Use that method only when the server guarantees idempotency for the key, or
after reconciling the result with the server. `discard(id)` is explicit.
Confirmed rejections remain available for inspection; successful jobs are
removed. Use a separate storage key for the clean baseline and command queue.
Commands older than `maxAge` remain queued and block later jobs until the
caller reviews or discards them. `discard(id)` cannot cancel an in-flight
server WRITE.
The queue does not serialize resource submissions, local edits, mutation
callbacks, or query handles. Recreate the command registry for each new client
and invalidate or refetch affected queries after a successful command.

Independent mutations run concurrently by default. Pass the same `scope`
string to `run` to execute those operations in start order, including their
callbacks; a failure does not block the next operation. A query permits one
linked operation at a time; callers sequence operations on that query by
awaiting the prior result and capturing its current edits again. A multi-query
link does not promise atomicity across servers or queries. The caller must map the
actual DTO to the captured changes honestly; the library cannot infer which
fields a free-form DTO saved. A result of `sync-error` must be reconciled with
a new READ or known server value, not by resending the successful WRITE.

`account.watch` and `account.watchStatus` use the `state-ref` Watch shape. `account.status` is available before the first load; accessing `ref` or `watch` before a successful load throws. A direct ref edit is local and never starts a network write. `load()` uses a fresh cached result when available, `refetch()` forces a read, and `invalidate()` makes the key stale and excludes an older in-flight response. `dispose()` releases that handle's subscriptions. A dirty cache entry remains until its edit is resolved; another handle with the same client and key sees the same edit.

Editable data defaults to a plain, acyclic tree with dense arrays. Arrays are tracked as one atomic field. Reserved proxy keys and direct mutation of an object returned by `.value` are rejected. Use `editable: false` for arbitrary readonly query data such as a `Date`; ref setters are then rejected. Readonly query objects should also be treated as immutable by the caller.

Defaults: `staleTime: 0`, inactive `gcTime: 5 minutes` (infinite for `createSyncClient({ ssr: true })`), three query retries in a client and zero in SSR. The client owns its cache; create a separate client for each SSR request. The `queryKey` must be an acyclic JSON-compatible array, with object key order ignored in its hash. A state-ref ref inside a key throws a `TypeError` in every API that hashes it: read the ref with `.value`.

The pending shared, combined and computed ref checks require the ref identity
marker added in `state-ref 3.2.2` and the checks in `@stateref/sync 0.3.1`.
Upgrade both packages, including the state-ref copies in other bundles. Older
core refs still use the connection-symbol fallback, but older pending shared
and combined refs can still hash as `{}`, and older computed refs only receive
the generic JSON-compatible-tree error. The identity symbol
`Symbol.for('state-ref.ref')` is reserved in editable query and draft data.

Fixed-key queries require an explicit `load()` call unless a mutation response,
`acceptServer`, or an active reactive key populates the cache. A successful local
edit does not save to a server.

Server pushes such as a WebSocket or an NDJSON response are streamed into a
query with `streamQuery(query, options)`. It feeds a push source into a query. Every message
is folded by `reduce` onto the confirmed server baseline and accepted with
`acceptServer`, so each intermediate state renders, local edits are rebased on
top of it and an overlapping server change becomes a conflict. While a linked
WRITE is pending, messages are held (`status.queued`) and folded in order once
it settles.

```ts
import {
  createSyncClient,
  ndjsonMessages,
  streamQuery,
  webSocketMessages,
} from '@stateref/sync';

type Report = { rows: string[] };
type Row = { row: string };

const client = createSyncClient();
const report = client.query<Report>({
  queryKey: ['report'],
  queryFn: () => ({ rows: [] }),
});

// NDJSON: one JSON value per line, rendered as each line arrives.
const stream = streamQuery<Report, Row>(report, {
  source: () => ndjsonMessages<Row>(signal => fetch('/report', { signal })),
  reduce: (current, message) => ({
    rows: [...(current?.rows ?? []), message.row],
  }),
  initialValue: () => ({ rows: [] }),
});

stream.status.value.state; // 'open' | 'complete' | 'error' | 'closed'
stream.refetch(); // reopen the source; mode defaults to 'reset'
stream.refetch({ mode: 'replace' }); // keep the old rows until the new run ends
stream.close(); // stop for good; tears down the request

// WebSocket: the same, with a new socket for every run.
const live = streamQuery<Report, Row>(report, {
  source: () =>
    webSocketMessages<Row>(new WebSocket('wss://example.test/report')),
  reduce: (current, message) => ({
    rows: [...(current?.rows ?? []), message.row],
  }),
  throttle: 'frame', // at most one screen update per animation frame
});
live.refetch({ mode: 'append' }); // reconnect and keep adding to what is shown
live.close();
```

`source` is called on start and again on every `refetch()`. It returns an async
iterable or a subscribe function `(sink, signal) => teardown`;
`ndjsonMessages` and `webSocketMessages` build the latter.

Within a run every message is folded; it is shown as it arrives unless the
run is a `replace` run (shown once at the end) or `throttle` coalesces it. The `mode` of
`refetch({ mode })` only decides what a restarted run does with the data the
previous run left on screen, so each call can choose:

- `reset` (default): show `initialValue` at once, or keep the old data until
  the first new message when there is none, then stream the new run in.
- `append`: fold the new run onto what is shown.
- `replace`: keep the old data while the new run is folded off-screen
  (`status.buffered`), then swap it in once on completion. A failed run is
  dropped.

A busy source can render less often with `throttle`: a number of
milliseconds, or `'frame'` for once per animation frame (a 16ms timer where
`requestAnimationFrame` does not exist). Every message is still folded by
`reduce`; only the publishes are coalesced, so nothing is dropped. The first
message of a run, and the first after a quiet window, shows at once.
Completion, a source error and `close()` publish what the window still holds
without waiting; a `reset` or `replace` refetch discards it with the old run.
Messages held for a pending WRITE are different: completion and a source
error still apply them once the WRITE settles, but `close()` and a `reset` or
`replace` refetch discard them.

Without `refetch()` there is no mode to pick. The first run always folds onto
the current baseline, so a hydrated or loaded
query is not wiped when the stream connects. `query.refetch()` performs a READ
through `queryFn` and does not restart the stream. A source error or completion
stops listening at once, but whatever the source delivered still lands first
(after a pending WRITE, if one holds it), and only then does the run settle.
A thrown `reduce` keeps the messages folded before it and ends the run with
`state: 'error'`; both failures call `onError`, and so does a throwing
`initialValue`; `refetch()`
starts a new run. A WebSocket closed cleanly completes the run, any other
close fails it, and closing the stream closes the socket.
