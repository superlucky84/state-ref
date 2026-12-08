# @stateref/connect-lithent

Lithent state, query views and component-owned sync queries. Use `lithent@^1.27.1` and `state-ref@^3.1.0`; add `@stateref/sync@^0.3.0` for the optional ESM `./sync` entry.

Both the base and `./sync` entries use ESM imports. The query examples below
need `@stateref/connect-lithent` 0.2 or later. When upgrading from 0.1, replace
`account().data.name.value` with `account.data.name.value`.

## Ordinary state

```sh
pnpm add lithent state-ref @stateref/connect-lithent
```

Call `connectLithent(watch)` once in the mounter. Read the accessor in render and write through its ref in event handlers. The connector subscribes after mount, watches the paths read in render, and aborts immediately on unmount. Server rendering reads without subscribing.

<!-- lithent-example: lithentStoreExample -->
```ts
import { h, mount } from 'lithent';
import { createStore } from 'state-ref';
import { connectLithent } from '@stateref/connect-lithent';

export const counterStore = createStore({ count: 0 });

export const Counter = mount(() => {
  const counter = connectLithent(counterStore);
  return () => h('button', {
    onClick: () => { counter().count.value += 1; },
  }, String(counter().count.value));
});
```

`connectLithent<T>(watch: Watch<T>)` returns `() => StateRefStore<T>`. `connectLithentView<R>(watch: ViewWatch<R>)` returns `() => R`, preserving the watch's ref type. A sync display remains readonly; an editable watch remains editable even through View. Both use the same subscription and cleanup implementation, and both read values with `.value`.

## Component-owned sync queries

```sh
pnpm add lithent state-ref @stateref/sync @stateref/connect-lithent
```

Wrap your app tree in `SyncClientProvider` once, then call `createSyncQuery(options)` inside a `mount` or `lmount` mounter without passing `client` around. You can also pass an explicit client (`createSyncQuery(otherClient, options)`) to override context or omit a provider, and call `const getClient = useSyncClient()` inside the mounter to access the client inside `mountCallback` or event handlers (under `SyncClientProvider`, the provider chain resolves on mount; inside `withSyncClient`, `getClient()` is also available synchronously during the first draw). `createSyncQuery` returns a readonly `[account, q]` tuple. `account` is a stable readonly display ref; read leaf values directly with `.value`, for example `account.data.name.value`. Saved child refs such as `const name = account.data.name` also follow the current key; read `name.value` inside render to track that path. Pass a getter to follow live props, capturing the current id in each set of options. A fixed options object works for a fixed key. Keep the client fixed for the component's lifetime.

<!-- lithent-example: lithentQueryExample -->
```ts
import { h, mount } from 'lithent';
import { createSyncClient } from '@stateref/sync';
import {
  SyncClientProvider,
  createSyncQuery,
} from '@stateref/connect-lithent/sync';

type Account = { name: string; age: number };
export const client = createSyncClient(); // one client per browser app

export const AccountDetail = mount<{ id?: number }>((_renew, props) => {
  const [account, q] = createSyncQuery(() => {
    const id = props.id ?? null;
    return {
      queryKey: ['account', id],
      enabled: id !== null,
      staleTime: 30_000,
      queryFn: async ({ signal }): Promise<Account> => {
        const response = await fetch('/api/accounts/' + id, { signal });
        if (!response.ok) throw new Error('Could not read account');
        return response.json();
      },
    };
  });

  const editName = (event: Event) => {
    const handle = q.handle();
    if (handle?.status.value.loaded)
      handle.ref.name.value = (event.target as HTMLInputElement).value;
  };

  return () => h('section', {},
    h('p', {}, account.data.name.value ?? account.status.value),
    h('input', {
      value: account.data.name.value ?? '',
      disabled: !account.loaded.value,
      onInput: editName,
    }),
    h('button', { onClick: () => void q.refetch().catch(() => {}) }, 'Refresh'),
    h('button', { onClick: () => q.invalidate() }, 'Invalidate'),
  );
});

export const App = mount<{ id?: number }>((_renew, props) => () =>
  h(SyncClientProvider, { client }, h(AccountDetail, { id: props.id }))
);
```

The observer subscribes and loads after mount: fresh cached data needs no READ, and a pending READ is shared. Before subscription the cache's actual `fetchStatus` is `idle`. Unmount aborts the subscription immediately and releases its handle on the observer's schedule. Other owners keep their data and request. A props key change shows the new key's cached data or pending state before confirming it after commit; the previous key's late answer cannot replace it. Set `placeholderData: keepPreviousData` (import from `@stateref/sync`) to retain the previous list explicitly; it remains pending with `isPlaceholder: true`. Use `account.status.value === 'pending' && !account.isPlaceholder.value` for a full loading screen while retaining previews. See [pagination](../sync/README.md#keep-the-previous-page-while-loading) for the loading UI and callback context.

Editing through `q.handle().ref` is local. `q.handle()` is null before attachment, while disabled and after unmount, and its `ref` requires a successful load. The helper owns this borrowed handle: do not dispose it. `q.refetch()` forces a READ and returns a Promise; handle rejection (the example already displays the query error). `q.invalidate()` marks the key stale and starts a READ when attached and enabled. Refetch keeps local edits.

For a server WRITE, capture the current handle and pass it to mutation links. This example assumes the server returns the full accepted Account. Inspect the mutation result (`success`, `rejected`, `unknown`, `sync-error`) before reporting success; an uncertain WRITE must not be automatically resent.

<!-- lithent-example: lithentSaveExample -->
```ts
import type { QueryObserverControls, SyncClient } from '@stateref/sync';

type Account = { name: string; age: number };

// Call once in the mounter: const save = accountSave(client, q).
export function accountSave(client: SyncClient, q: QueryObserverControls<Account>) {
  const mutation = client.mutation({
    mutationFn: async (input: { id: unknown; name: string }, { signal }): Promise<Account> => {
      const response = await fetch('/api/accounts/' + input.id, {
        method: 'PUT', signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: input.name }),
      });
      if (!response.ok) throw new Error('Could not save account');
      return response.json();
    },
  });
  return async () => {
    const handle = q.handle();
    if (!handle?.status.value.loaded) return;
    const submission = handle.capture();
    return mutation.run(
      { id: handle.queryKey[1], name: submission.value.name },
      { links: [{ query: handle, submission,
        accept: { kind: 'response', select: response => response },
        onReject: 'keep',
      }] },
    );
  };
}
```

Create a request-scoped `ssr: true` client, populate it before rendering, and run `renderToString` inside `withSyncClient(client, () => ...)` so components read the request's client synchronously on the server (hydrate the browser client before mounting components). The component's server display ref does not subscribe, create owners or start another READ.

<!-- lithent-example: lithentSsrExample -->
```ts
import { h, mount } from 'lithent';
import { renderToString } from 'lithent/ssr';
import { createSyncClient } from '@stateref/sync';
import { createSyncQuery, withSyncClient } from '@stateref/connect-lithent/sync';

type Account = { name: string; age: number };

// data was loaded by the server's request handler.
export async function renderAccount(id: number, data: Account) {
  const client = createSyncClient({ ssr: true }); // one per request
  const options = {
    queryKey: ['account', id], queryFn: () => data, staleTime: 30_000,
  };
  await client.prefetch(options);
  const Detail = mount(() => {
    const [account] = createSyncQuery(options);
    return () => h('p', {}, account.data.name.value ?? '');
  });
  const html = renderToString(withSyncClient(client, () => h(Detail, {})));
  return { html, snapshot: client.dehydrate() };
}
// Browser: hydrate snapshot before creating/mounting App.
```

For an existing explicit query, call `connectLithentView(query.watchDisplay)` inside the mounter and read `view().data.name.value`. It manages the UI subscription; the owner who called `client.query()` still loads and disposes that handle.

Ordinary `state-ref` still works with `watch(renew)` directly. It removes the subscription when a later watched-path notification calls the unmounted component's `renew`, which returns false. Use `connectLithent` to release immediately on unmount. For a sync observer use `createSyncQuery`: bare `observer.watch(renew)` can keep a pending request, polling and ownership alive until another notification.

To use `lithent-concurrent` (0.2.2 or later; tested with 0.3.1), install it alongside Lithent and alias only the exact core import in the application bundler. No peer range checks the concurrent core, and versions before 0.2.2 can drop a redraw raised during a flush:

```js
resolve: {
  alias: [{ find: /^lithent$/, replacement: 'lithent-concurrent' }],
}
```

Keep `lithent/helper`, `lithent/ssr` and JSX subpaths unchanged; apply the same core alias on server and client. The connector forwards display changes to the concurrent renderer's version signal while rendering only watched paths. It renews as soon as a watched path changes, so a store write inside `deferRender` renders at low priority. This inherits Lithent's own retry limits: builds with mounts or update effects and exhausted retries can still commit mixed values. A query options getter uses an update callback, so do not describe this integration as React's concurrent snapshot guarantee.

Run `node scripts/connector-matrix.mjs lithent` from the repository root for the base (`1.27.1`), latest (`1.28.0`) and concurrent (`0.3.1`) cells. The React, Preact, Vue, Solid and Svelte connectors have their own `./sync` entries, described in their READMEs; queries, mutations and SSR are covered in the [sync README](https://github.com/superlucky84/state-ref/blob/main/packages/sync/README.md).
