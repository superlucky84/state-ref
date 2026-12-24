# state-ref

> State for apps that edit server data: a refetch never overwrites what the user is typing

![sref](https://github.com/user-attachments/assets/93e54d8f-1326-482c-b2f6-e9822386425b)

**📚 [Documentation](https://superlucky84.github.io/state-ref/#/)** · [Before / after demo](https://superlucky84.github.io/state-ref/#/guide/safe-forms) · [Quick Start](https://superlucky84.github.io/state-ref/#/guide/quick-start) · [한국어](https://superlucky84.github.io/state-ref/#/ko)

`state-ref` is an immutable store you read and write by path. A query cache ([`@stateref/sync`](./packages/sync/README.md)) and edit drafts (`state-ref/draft`) work on the same refs, with React, Preact, Vue, Svelte, Solid, Lithent or no UI library at all.

## Why

- **Forms that survive a refetch.** Edits live in a draft next to the server's value. A change to another field merges in, a change to the same field shows up as a conflict, and `changes()` lists only the edited fields, ready for a `PATCH`. [Try it](https://superlucky84.github.io/state-ref/#/guide/safe-forms).
- **Write to a path, not through a reducer.** `ref.user.address.city.value = 'Busan'` is the whole update. No action types, no selectors, no spread chains.
- **Immutable underneath.** Every write produces new objects along the path through a lens; nothing is mutated in place, so change detection by reference keeps working.
- **You are woken by what you read.** A subscription collects the paths its callback actually touched on its first run, and only those paths wake it again.
- **Any UI library, or none.** Official connectors for React, Preact, Vue, Svelte, Solid and Lithent, and a documented contract for writing your own.
- **Small, and you pay for what you import.** The core is under 4 kB gzipped. Batching, local drafts and server sync are separate entry points that never load unless you ask for them.

## Install

```bash
npm install state-ref

# for server data, as in "Edit Server Data" below
npm install @stateref/sync
```

## A Quick Look

<!-- doc-example: skip - a minimal orientation snippet; the full example set lives in packages/state-ref/README.md -->

```typescript
import { createStore } from 'state-ref';

const watch = createStore({ count: 0, user: { name: 'Lee' } });

// Subscribe. The callback runs once to collect what it reads.
watch(state => {
  console.log('count is', state.count.value);
});

// An unbound reference: reads and writes, registers no tracking.
const ref = watch();

ref.count.value += 1;      // the subscriber above runs
ref.user.name.value = 'Min'; // it does not - nobody read that path
```

## Edit Server Data

```typescript
import { createSyncClient } from '@stateref/sync';
import { createDraft } from 'state-ref/draft';

type Account = { name: string; phone: string };
declare const readAccount: () => Promise<Account>;

const client = createSyncClient();
const account = client.query({ queryKey: ['account', 1], queryFn: readAccount });
await account.load();

// Inputs read and write the draft. Other screens keep showing the server's value.
const draft = createDraft(account.ref);
draft.ref.name.value = 'Min';

// Someone else changed the phone: it arrives, and the typed name stays.
await account.refetch();

draft.status.conflicts.value; // above 0 if they changed the name too
draft.changes(); // only the name, with its path and both values
```

Moving an existing app? The [adoption recipes](./skills/state-ref/examples/adoption-recipes.md) convert one form of a React, Vue or Svelte app and keep the query library you already use. The [form save recipe](https://superlucky84.github.io/state-ref/#/guide/sync-form) covers saving, and the [demo page](https://superlucky84.github.io/state-ref/#/guide/safe-forms) has a short version.

## Documentation

Everything below lives on the [documentation site](https://superlucky84.github.io/state-ref/#/).

### Getting Started

- [Introduction](https://superlucky84.github.io/state-ref/#/guide/introduction)
- [Safe Forms (demo)](https://superlucky84.github.io/state-ref/#/guide/safe-forms)
- [Quick Start](https://superlucky84.github.io/state-ref/#/guide/quick-start)
- [AI Agent Skills](https://superlucky84.github.io/state-ref/#/ai-agent-skills)
- [AI Agent Role Add-on](https://superlucky84.github.io/state-ref/#/ai-agent-addon)

### Core Concepts

- [createStore](https://superlucky84.github.io/state-ref/#/guide/create-store)
- [Watch Function](https://superlucky84.github.io/state-ref/#/guide/watch)
- [Understanding References](https://superlucky84.github.io/state-ref/#/guide/references)
- [StateRefStore](https://superlucky84.github.io/state-ref/#/guide/state-ref-store)
- [Subscription](https://superlucky84.github.io/state-ref/#/guide/subscription)
- [Primitive Types](https://superlucky84.github.io/state-ref/#/guide/primitives)

### Advanced Usage

- [createComputed](https://superlucky84.github.io/state-ref/#/guide/computed)
- [combineWatch](https://superlucky84.github.io/state-ref/#/guide/combine-watch)
- [Manual Sync (Flux)](https://superlucky84.github.io/state-ref/#/guide/manual-sync)
- [batch](https://superlucky84.github.io/state-ref/#/guide/batch) — group several writes into one notification pass

### Local Draft

An independent edit session over an existing ref, from `state-ref/draft`.

- [createDraft](https://superlucky84.github.io/state-ref/#/guide/draft)
- [apply, reset and discard](https://superlucky84.github.io/state-ref/#/guide/draft-apply)
- [Conflicts](https://superlucky84.github.io/state-ref/#/guide/draft-conflicts)
- [Lifetime](https://superlucky84.github.io/state-ref/#/guide/draft-lifetime)

### Server Sync

A shared query cache with an editable resource ref, from the separate `@stateref/sync` package.

- [createSyncClient](https://superlucky84.github.io/state-ref/#/guide/sync)
- [query and resource](https://superlucky84.github.io/state-ref/#/guide/sync-query)
- [mutation and link](https://superlucky84.github.io/state-ref/#/guide/sync-mutation)
- [display and reactive keys](https://superlucky84.github.io/state-ref/#/guide/sync-view)
- [Infinite Queries](https://superlucky84.github.io/state-ref/#/guide/sync-infinite)
- [Streaming](https://superlucky84.github.io/state-ref/#/guide/sync-stream)
- [Automatic Refetch](https://superlucky84.github.io/state-ref/#/guide/sync-refetch)
- [Persistence and SSR](https://superlucky84.github.io/state-ref/#/guide/sync-persistence)
- [Observation](https://superlucky84.github.io/state-ref/#/guide/sync-observation)

### Helper Functions

- [Lens Pattern](https://superlucky84.github.io/state-ref/#/guide/lens)
- [copyable](https://superlucky84.github.io/state-ref/#/guide/copyable)
- [cloneDeep](https://superlucky84.github.io/state-ref/#/guide/clone-deep)

### Framework Integration

- [React](https://superlucky84.github.io/state-ref/#/guide/react)
- [Preact](https://superlucky84.github.io/state-ref/#/guide/preact)
- [Vue](https://superlucky84.github.io/state-ref/#/guide/vue)
- [Svelte](https://superlucky84.github.io/state-ref/#/guide/svelte)
- [Solid](https://superlucky84.github.io/state-ref/#/guide/solid)
- [Lithent](https://superlucky84.github.io/state-ref/#/guide/lithent)
- [Custom Connector](https://superlucky84.github.io/state-ref/#/guide/custom-connector)

### API Reference

- [Core API](https://superlucky84.github.io/state-ref/#/api/core)
- [Helper API](https://superlucky84.github.io/state-ref/#/api/helpers)
- [TypeScript Types](https://superlucky84.github.io/state-ref/#/api/types)
- [Draft API](https://superlucky84.github.io/state-ref/#/api/draft)
- [Sync API](https://superlucky84.github.io/state-ref/#/api/sync)
- [Plugin API](https://superlucky84.github.io/state-ref/#/api/plugin)

## Packages

| Package | What it is |
| --- | --- |
| [`state-ref`](https://www.npmjs.com/package/state-ref) | The core. Also ships `state-ref/batch`, `state-ref/draft`, `state-ref/shared` and `state-ref/plugin` as separate entry points, and [`state-ref/eslint`](./packages/state-ref/README.md#eslint-rule), a lint rule for a forgotten `.value`. |
| [`@stateref/sync`](https://www.npmjs.com/package/@stateref/sync) | Optional query cache, editable resource and mutations. Each connector's `./sync` entry turns it into component-owned queries. |
| [`@stateref/connect-react`](https://www.npmjs.com/package/@stateref/connect-react) | React connector; `./sync` adds `useSyncQuery` |
| [`@stateref/connect-preact`](https://www.npmjs.com/package/@stateref/connect-preact) | Preact connector; `./sync` adds `useSyncQuery` |
| [`@stateref/connect-vue`](https://www.npmjs.com/package/@stateref/connect-vue) | Vue connector; `./sync` adds `useSyncQuery` |
| [`@stateref/connect-svelte`](https://www.npmjs.com/package/@stateref/connect-svelte) | Svelte connector; `./sync` adds `createSyncQuery` |
| [`@stateref/connect-solid`](https://www.npmjs.com/package/@stateref/connect-solid) | Solid connector; `./sync` adds `createSyncQuery` |
| [`@stateref/connect-lithent`](https://www.npmjs.com/package/@stateref/connect-lithent) | Lithent connector (`connectLithent`, `connectLithentView`); `./sync` adds `createSyncQuery` |
| [`lithent`](https://www.npmjs.com/package/lithent) | Lithent, which `state-ref` integrates with directly |

The package README at [`packages/state-ref`](./packages/state-ref/README.md) carries the full set of runnable examples, and [`packages/sync`](./packages/sync/README.md) documents every rule of the sync package.

Try the [Starlight Garage](./examples/MISSION.md) in six frameworks: shared query screens, editable names, linked saves, cache and cancellation, plus equipment drafts and batched upgrades. It includes a Playwright browser runner and a React SSR example.

For a small app to try locally, see the [Preact and Vue shop examples](./examples/SHOP.md): product search and pagination, editable shipping information, an address draft, and a basket that compares regular writes with `batch`.

## Acknowledgements

I would like to extend my gratitude to the following people and projects:

- **[Juho Vepsäläinen](https://survivejs.com)**: Thank you for the [insightful interview](https://survivejs.com/blog/state-ref-interview/) and featuring me on your blog. Your work and contributions to the JavaScript community have been a great source of inspiration.

## DevTools

Wrap a root watch or your existing Sync client with `devtools(target, { enabled: import.meta.env.DEV, hot: import.meta.hot })` from **`@stateref/devtools/auto`**. It preserves the original reference and connector API, opens one shared panel in development, and defaults to an import-free identity function in production. `stopDevtools(target?)` handles explicit cleanup. See the SDK guide below for masking and lifecycle details.

`@stateref/devtools` adds read-only state/history/subscription inspection, Sync metadata, and an optional framework-independent browser panel. This guide targets state-ref **3.3.0+** and DevTools **0.1.0**. See the [setup and cleanup guide](packages/devtools/README.md). The six framework demos enable the panel with `?devtools=1` on their development server.

- **State / Timeline:** current bounded previews, before/after values, batch groups and recording gaps.
- **Subscriptions / Sync:** read paths and observed runs, plus cache/owners/mutation metadata. Run counts are not component render counts; Sync payloads are omitted.
- **Development only:** optional recorder/panel imports, floating or inline layout, movable toggle with a remembered corner, per-store redaction, bounded history and explicit cleanup. No state editing, time travel or Redux DevTools adapter.

After `pnpm build`, run **`pnpm dev:devtools`** for the six-step Starlight Garage walkthrough. The documentation site includes English and Korean pages under **Getting Started → DevTools** ([English source](stateRefDocs/src/pages/DevTools.tsx), [한국어 원문](stateRefDocs/src/pages/DevTools_ko.tsx)). Maintainers can find the target versions, publication order and commands in the [release guide](docs/RELEASING.md).

## Contributing

Development and verification use Node **24.19.0 LTS** and pnpm **9.12.3**. Run `nvm use` before `pnpm install --frozen-lockfile` and `pnpm gate`. See [development setup and consumer compatibility](docs/DEVELOPMENT.md).

To try DevTools after `pnpm build`, run **`pnpm dev:devtools`**. It opens the Starlight Garage demo with a six-step walkthrough at `http://localhost:5181/mission.html?devtools=1`.
