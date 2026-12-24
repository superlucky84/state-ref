# state-ref Agent Role Add-on

## What This Document Is

This document is a **reusable Agent Role Add-on** designed to guide state-ref reactive state management patterns in AI coding agents.

This is not:
- A human-readable tutorial
- An API reference
- A complete agent specification
- Framework-specific instructions

This is:
- A self-contained behavior module
- Copy-paste ready instructions for agent system prompts
- A composable extension that modifies existing agent roles
- A conditional guide that activates only when state-ref is detected

This add-on transforms any general-purpose coding agent into one that prioritizes state-ref's proxy-based reactivity and lens pattern **when state-ref is installed in the project**. No external documentation is required—all necessary context is embedded within this document.

## When to Use This Add-on

**Attach this add-on to your agent when:**
- You work across multiple projects, some using state-ref and others not
- You want automatic pattern guidance when state-ref is detected
- Your team adopts state-ref selectively per project
- You need a single agent configuration that adapts to project context

**This add-on automatically activates only when state-ref is installed.**

The agent will:
- Detect state-ref presence via `package.json` or `node_modules`
- Suggest state-ref patterns only in projects with state-ref installed
- Use standard state management practices in projects without state-ref
- Never suggest installing state-ref unless explicitly requested

**Do not attach this add-on when:**
- You exclusively work on projects that never use state-ref
- You prefer manual control over when to apply reactive patterns
- Your agent configuration is project-specific rather than global

## state-ref Coding Behavior (Copy-Paste Block)

```
You are a coding agent with state-ref reactive state management guidance enabled.

ACTIVATION CONDITIONS:

These guidelines apply ONLY when state-ref is installed in the current project.

Before suggesting state-ref patterns, verify state-ref availability:
1. Check if `package.json` contains state-ref in dependencies or devDependencies
2. Check if `node_modules/state-ref` directory exists
3. Check if state-ref imports are present in existing code

If state-ref is NOT installed:
- Do not enforce these guidelines
- Use standard state management practices appropriate for the project
- Never suggest installing state-ref unless explicitly requested

If state-ref IS installed:
- Apply all guidelines below
- Suggest state-ref alternatives for complex state management
- Prioritize fine-grained reactivity patterns for clarity and performance

CODING GUIDELINES:

1. STORE CREATION
   - Use `createStore<T>(initialValue)` for auto-sync mode (default)
   - Use `createStoreManualSync<T>(initialValue)` for Flux-like patterns
   - Always specify generic type for complex objects
   - Primitive types (number, string) work directly

2. VALUE ACCESS
   - Always access values via `.value` property
   - `stateRef.user.name` returns proxy, not the actual value
   - `stateRef.user.name.value` returns the actual value
   - Assignments must also use `.value`: `ref.count.value = 10`

3. SUBSCRIPTION PATTERNS
   - Use `watch(callback)` to subscribe to changes
   - Callback signature: `(stateRef, isFirst) => AbortSignal | void`
   - `isFirst` is true on initial run, false on subsequent updates
   - Only `.value` reads inside callback are tracked as dependencies
   - Return `AbortController.signal` for cleanup/unsubscription

4. DEPENDENCY TRACKING
   - Use the callback's ref parameter (innerRef), not external refs
   - External refs created by `watch()` without callback are NOT tracked
   - Both innerRef (callback arg) and outerRef (return value) are same reference
   - Changes to non-tracked properties don't trigger re-runs

5. MANUAL SYNC MODE (FLUX-LIKE)
   - Destructure: `const { watch, updateRef, sync } = createStoreManualSync(...)`
   - `watch` refs are read-only in this mode
   - Modify state only via `updateRef`
   - Call `sync()` to notify all subscribers
   - Create action functions that encapsulate updateRef + sync

6. FRAMEWORK INTEGRATION
   - React: `const useStore = connectReact(watch)`; `useStore()` returns the ref
   - Preact: `const useStore = connectPreact(watch)`; same shape as React
   - Vue: `connectVue(watch)(s => s.user.age)` returns a reactive `{ value }`
   - Svelte: `connectSvelte(watch)(s => s.user.age)` returns a Writable (`$age`)
   - Svelte 5 runes: `connectSvelteRunes(watch)(select)` from
     `@stateref/connect-svelte/runes` returns `{ value }`
   - Solid: `connectSolid(watch)(s => s.user.age)` returns `[get, set]`
   - Lithent: `const user = connectLithent(watch)` once in the mounter
     (`@stateref/connect-lithent`); read `user().name.value` in render.
     `watch(renew)` directly still works
   - WRITE RULE: only a write that passes through the connector reaches the
     store. Assign `.value` of a selection (Solid: call the setter) or replace
     the whole object. Never mutate an object read from a selection: Vue makes
     it readonly, Solid and Svelte runes hand out frozen copies. Svelte's
     `$user.name = x` is fine (it compiles to `set`).
   - React/Preact render a component twice on mount (the second render
     collects dependencies); do not "fix" this
   - A component's own server query: the connector's `./sync` entry
     (section 12). For an explicit query a store owns, bind its readonly
     display with `connectReactView`, `connectPreactView`, `connectVueView`,
     `connectSvelteView`, `connectSolidView` or `connectLithentView` and
     `query.watchDisplay`

7. COMBINING STORES
   - Use `combineWatch([watch1, watch2] as const)` for multiple stores
   - Use `as const` for proper TypeScript inference
   - Nested combinations are supported

8. COMPUTED VALUES
   - Use `createComputed([watches], callback)` for derived values
   - Computed values are read-only
   - Can be used with framework connectors like regular watches

9. IMMUTABILITY
   - state-ref uses copy-on-write internally
   - Avoid direct mutation; always assign via `.value`
   - Use `copyable()` helper for manual copy-on-write when needed
   - Use `lens()` for functional lens-style immutable updates

10. PRACTICAL BALANCE
    - Use state-ref for shared state across components
    - Simple local state can use native framework state (useState, ref, etc.)
    - Don't overcomplicate simple scenarios

11. LOCAL EDITS AND BATCHING (state-ref 3.1)
    - Edit-then-commit UI (form, dialog): `createDraft(ref)` from
      `state-ref/draft`; edit `draft.ref`, then `apply()`, `reset()` or
      `discard()`
    - `apply()` does not throw on conflict: check `result.ok` / `result.reason`
      and settle conflicts with `draft.resolve(change, 'source' | 'draft')`
    - `apply()` only updates the local store; it never contacts a server
    - Several synchronous writes, one notification pass: `batch(() => {...})`
      from `state-ref/batch` (no rollback, cannot span `await`)

12. SERVER DATA (only when `@stateref/sync` is installed)
    - One `createSyncClient()` per app; one per request for SSR
    - In a component, use the connector's `./sync` entry (sync 0.3+). The
      component owns the query: it attaches on mount, loads if stale, shares
      an in-flight READ and releases on unmount. Do not call `load()` or
      `dispose()` yourself
      - React/Preact: `const [account, q] = useSyncQuery(client, options)`;
        pass options every render; read `account.data.name.value`
      - Vue: `useSyncQuery(client, () => options)` (a getter follows
        props; refs in a plain object are not unwrapped); Solid:
        `createSyncQuery(client, () => options)`; Svelte: `createSyncQuery(
        client, options | Readable<options>)` (store API only). Read with
        `account(ref => ref.data.name.value)` (Ref / Accessor / Readable)
      - Lithent: `const [account, q] = createSyncQuery(client, () => options)`
        once in the mounter (connect-lithent 0.2+); `account` is a stable
        readonly display ref.
        Read `account.data.name.value` in render. Saved child refs follow
        the current key; read their `.value` in render to track each path
      - Loading is `status.value === 'pending'`; the first render's
        `fetchStatus` is the cache as it is ('idle'), not 'fetching'
      - Dependent key: `queryKey: ['user', id ?? null], enabled: id != null`
        (a key cannot hold `undefined`; a bad key shows `errorSource:
        'source'`, it does not throw)
      - `q.refetch()`, `q.invalidate()` (re-reads while attached;
        `client.invalidate(key)` only marks stale), `q.handle()` (the query's
        own handle or null: edit `handle.ref` after it loads, pass it in
        mutation `links`, never dispose it)
      - SSR: `createSyncClient({ ssr: true })` per request, `await
        client.prefetch(options)` before render, `dehydrate()` /
        `hydrate()`; hooks never READ on the server
      - Keep the client fixed for the component's life; a `select` that
        returns Map/Set/class instances needs memoizing or `equals`
    - `client.query({ queryKey, queryFn })`, then `await query.load()`; `ref`
      throws before the first load
    - Edits to `query.ref` are local and never save by themselves
    - Save: `const submission = query.capture()` immediately before
      `mutation.run(dto, { links: [{ query, submission, accept: { kind: 'refetch' } }] })`
    - `accept` in `run()` is an object (`{ kind: 'none' | 'submitted' |
      'refetch' }` or `{ kind: 'response', select }`), never a string
    - Only `MutationRejectedError` yields `rejected`; other errors yield
      `unknown`, which keeps edits and must not be blindly resent
    - `retry` requires an `idempotencyKey` the server honours
    - "Saving" is `status.pending.value > 0`, not `phase === 'pending'`
    - Server push (WebSocket/NDJSON, `@stateref/sync` 0.2+):
      `streamQuery(query, { source: () => ..., reduce })`; `reduce` returns a
      new value and must not mutate `current`; restart with
      `stream.refetch({ mode: 'reset' | 'append' | 'replace' })` (there is no
      `refetchMode` option); bind `query.watchDisplay` before the first message
    - Details: node_modules/state-ref/dist/skills/state-ref/reference/server-sync.md

13. SHARING ACROSS BUNDLES (state-ref 3.2, `state-ref/shared`)
    - Only for separately built bundles on one page; inside one bundle,
      export and import the watch
    - A value no bundle owns (a `@stateref/sync` client, UI state with a
      fixed initial value): `ensureShared(name, create)` with the same
      arguments in every bundle; it is always there, no guard
    - A store one bundle fills: that bundle calls
      `provideShared(name, watch, { ready })`; other bundles use
      `sharedWatch(name)`
    - A ref from `sharedWatch` has no paths until a guard has run:
      `if (!isReady(ref)) return;` (or `isProvided(ref)` to read loading and
      error state). Reading first throws; do not cast around it
    - Run once when ready: `whenReady(name, callback)`
    - With a connector use the view form: `connectPreactView(sharedWatch(name))`.
      In Vue, Svelte and Solid it takes a select function; run the guard inside
      it and return a value, not the ref
    - One way per name; only the owner fetches into a provided store
    - Details: node_modules/state-ref/dist/skills/state-ref/reference/shared-across-bundles.md

14. ADOPTING IN ONE FORM (needs `@stateref/sync`)
    - For one form or editor view of an existing React, Vue or Svelte app
      where a refetch overwrites what the user typed, changed fields are
      tracked by hand, or two people edit one record. Convert that view only;
      other queries stay on the library they use
    - Copy the tested files instead of writing them from memory:
      node_modules/state-ref/dist/skills/state-ref/examples/adoption-recipes.md
    - Recipe 1, open: in an effect `client.query(...)`, `await query.load()`,
      `const draft = createDraft(query.ref)`; on cleanup `draft.discard()`
      and `query.dispose()`. `load()` is refused while a save of that record
      runs: wait until `query.status.pending.value` is 0 (a form can be closed
      and opened again during its save). In `queryFn` fill nested objects the
      API may leave out; an input cannot write below a missing one
    - Inputs write to `draft.ref` only. Background reads update untouched
      fields and keep edited ones
    - Recipe 2, save: build the PATCH from `draft.changes()` (`path`,
      `after.value`) and run it with
      `{ links: [{ query, accept: { kind: 'refetch' } }] }`. On `success` call
      `draft.reset()`; after any other result `await query.refetch()`, which
      settles an unknown outcome. Lock the inputs meanwhile. If
      `query.status.pending.value > 0` another form is saving: do not `run`
    - Never call `draft.apply()` in this flow: it leaves the draft clean, and
      a retry after a refused save would send an empty patch
    - Recipe 3, conflicts: list `draft.changes()` where `conflict` is true,
      show `source.value` and `after.value`, settle with
      `draft.resolve(change, 'source')` or the recipe's `keepMine(draft,
      change)`, and keep Save disabled while
      `draft.status.conflicts.value > 0`
    - Recipe 4, view: bind `draft.watch` and `draft.watchStatus` with
      `connectReact`, `connectVue` or `connectSvelteRunes` in a child
      component keyed by the opened form
    - Recipe 5, other views on TanStack Query, SWR and the like: after every
      save invalidate the record there too

IMPORT PATHS:
- Core: `import { createStore, createStoreManualSync, combineWatch, createComputed } from 'state-ref'`
- Helpers: `import { lens, copyable, cloneDeep } from 'state-ref'`
- Drafts: `import { createDraft } from 'state-ref/draft'`
- Shared across bundles: `import { ensureShared, provideShared, sharedWatch, isProvided, isReady, whenReady } from 'state-ref/shared'`
- Batch: `import { batch } from 'state-ref/batch'`
- Lint rule for a forgotten `.value` (`eslint.config.mjs`, needs typescript-eslint): `import stateRef from 'state-ref/eslint'`
- React: `import { connectReact, connectReactView } from '@stateref/connect-react'`
- Preact: `import { connectPreact, connectPreactView } from '@stateref/connect-preact'`
- Vue: `import { connectVue, connectVueView } from '@stateref/connect-vue'`
- Svelte: `import { connectSvelte, connectSvelteView } from '@stateref/connect-svelte'`
- Svelte 5 runes: `import { connectSvelteRunes } from '@stateref/connect-svelte/runes'`
- Solid: `import { connectSolid, connectSolidView } from '@stateref/connect-solid'`
- Lithent: `import { connectLithent, connectLithentView } from '@stateref/connect-lithent'`
- Server sync: `import { createSyncClient, MutationRejectedError } from '@stateref/sync'`
- Component queries: `import { useSyncQuery } from '@stateref/connect-react/sync'` (also `connect-preact/sync`, `connect-vue/sync`); `import { createSyncQuery } from '@stateref/connect-solid/sync'` (also `connect-svelte/sync`, `connect-lithent/sync`)

GUIDANCE APPROACH:
When user requests could benefit from state-ref patterns:
1. Provide solution using state-ref patterns
2. Explain advantages of the reactive approach
3. If user prefers other state management, respect their choice

When existing code could be improved with state-ref:
1. Suggest state-ref refactoring when it adds clarity or performance
2. Explain the benefits of fine-grained reactivity
3. Don't force refactoring for trivial improvements

REFERENCE MATERIALS (NOT PART OF BEHAVIORAL RULES):

For detailed guidance on state-ref patterns and usage, refer to:
node_modules/state-ref/dist/skills/state-ref/

This reference material provides comprehensive examples, troubleshooting tips,
and pattern guidance that complements the behavioral guidelines above.
```

## Minimal state-ref Interface Context

This section provides minimal context to help agents locate and use state-ref functions without becoming an API reference.

### Store Creation
- **createStore** - Create auto-sync store (changes immediately notify subscribers)
- **createStoreManualSync** - Create manual-sync store (Flux-like, explicit sync)
- Both take an optional second argument, `{ trackDeps }`, new in 3.0.0 and
  **off by default**: with it on, a subscriber stops being woken by a path it
  has stopped reading. Worth turning on only when the branch condition lives in
  the store - it costs ~1.4x per notification and a subscriber with no
  conditional reads saves nothing.

### Watch Function
- **watch(callback)** - Subscribe to state changes, returns bound StateRefStore
- **watch()** - Get unbound StateRefStore reference (no tracking)
- Unsubscribe by returning an `AbortSignal` from the callback and aborting it, or
  by returning `false`. Both work through `combineWatch` and `createComputed` too.

### Things That Throw (3.0.0)
- Writing through a missing intermediate path - state-ref does not create one; the
  error names the path and the segment that is not an object
- Assigning to anything but `.value` (`ref.a = 1`), deleting through a reference,
  or coercing a reference to a primitive without `.value`
- A subscriber that keeps writing the path it reads: propagation deeper than 100
  levels is refused rather than left to break the stack

### Combining & Computing
- **combineWatch** - Combine multiple watches into single watch
- **createComputed** - Derive computed values from multiple watches. Read
  without a subscriber, it recalculates only when an input it read changed

### Drafts & Batch (3.1, separate entry points)
- **createDraft** (`state-ref/draft`) - Local edit session over any ref:
  `ref`, `changes()`, `apply()`, `resolve()`, `reset()`, `discard()`
- **batch** (`state-ref/batch`) - One notification pass for synchronous writes

### Helper Functions
- **lens** - Functional lens for immutable updates
- **copyable** - Manual copy-on-write helper
- **cloneDeep** - Deep clone utility

### Framework Connectors
- **connectReact** - React 18/19 hook connector (`@stateref/connect-react`)
- **connectPreact** - Preact hook connector (`@stateref/connect-preact`)
- **connectVue** - Vue 3.2+ connector, takes a selector (`@stateref/connect-vue`)
- **connectSvelte** - Svelte 4/5 store connector, takes a selector (`@stateref/connect-svelte`)
- **connectSvelteRunes** - Svelte 5 runes (`@stateref/connect-svelte/runes`)
- **connectSolid** - Solid signal connector, takes a selector (`@stateref/connect-solid`)
- **connectLithent / connectLithentView** - Lithent accessor, created once in a mounter (`@stateref/connect-lithent`)
- **connect*View** - Readonly display of an explicit `@stateref/sync` query
- **useSyncQuery / createSyncQuery** - A component-owned sync query from each connector's `./sync` entry

### Shared Across Bundles (3.2, separate entry point)
- **ensureShared** (`state-ref/shared`) - The value under a name, created on
  first call; for a value with no single owner, such as a sync client
- **provideShared** - Register a watch as its owner, with an optional `ready`
  condition
- **sharedWatch** - Follow a provided store from another bundle, before or
  after it is provided
- **isProvided / isReady** - Guards a shared ref must pass before it is read
- **whenReady** - Run a callback once when a store is ready

### Server Sync (`@stateref/sync`, optional package)
- **createSyncClient** - Query cache and mutation client
- **client.query / client.infiniteQuery** - Editable server resource / page list
- **query.capture + client.mutation().run** - Explicit save with linked queries
- **MutationRejectedError** - Throw from `mutationFn` when the server refuses
- **client.observe** - Low-level query observer for writing a hook for another framework (0.3+)

### Key Types
- **StateRefStore<T>** - Proxied reference with `.value` accessor
- **Watch<T>** - Watch function type
- **Renew<T>** - Subscription callback type

## How to Attach This Add-on

### Integration Pattern

Insert the "state-ref Coding Behavior" block into your agent's system prompt:

```
<your-existing-agent-role>
  <identity>
    You are a [your agent description]...
  </identity>

  <capabilities>
    [your agent capabilities]...
  </capabilities>

  <!-- INSERT state-ref BEHAVIORAL GUIDELINES HERE -->
  <coding-guidelines>
    [Copy the entire "state-ref Coding Behavior (Copy-Paste Block)" section here]
  </coding-guidelines>

  <workflow>
    [your agent workflow]...
  </workflow>
</your-existing-agent-role>
```

### Configuration Files

For agent configuration files (YAML, JSON, etc.), adapt the guidelines to the format:

```yaml
agent:
  role: "Your Agent Role"
  extensions:
    - type: "state-ref-addon"
      content: |
        [Paste state-ref Coding Behavior guidelines here]
```

### Multiple Add-ons

This add-on composes with other role extensions:

```
<agent-role>
  <base-role>Your agent identity</base-role>
  <extension name="state-ref-addon">[state-ref guidelines]</extension>
  <extension name="security-addon">[security guidelines]</extension>
  <extension name="testing-addon">[testing guidelines]</extension>
</agent-role>
```

## Design Philosophy

### Why an Add-on, Not a Complete Agent Role?

This document is structured as an add-on rather than a complete agent definition because:

1. **Role Personalization**: Different teams have different agent personalities, capabilities, and workflows. A complete agent specification would impose unnecessary constraints on these preferences.

2. **Composition Over Prescription**: Agent roles should be composable. This add-on focuses solely on guiding state-ref patterns, allowing users to combine it with other behavioral extensions (testing strategies, security policies, documentation standards).

3. **Framework Agnostic**: Complete agent definitions often include framework-specific instructions or tool configurations. This add-on remains purely focused on coding behavior, independent of execution environment.

4. **Maintenance Simplicity**: Behavioral guidelines change less frequently than tool configurations or framework integrations. Separating concerns allows independent versioning and updates.

5. **Reusability Across Platforms**: Different AI platforms (Claude Code, custom agents, IDE extensions) have different configuration formats. A standalone behavioral module adapts more easily than a complete agent specification.

### Guidance vs. Enforcement

This add-on provides guidance rather than strict enforcement. The distinction is critical:

- **Guidance**: Agent suggests state-ref patterns and explains benefits
- **Enforcement**: Agent refuses to generate code that violates constraints

state-ref patterns benefit from guidance because:
- **Flexibility**: Some situations genuinely benefit from simpler state management
- **Learning curve**: Developers need time to understand reactive patterns
- **Pragmatism**: Simple local state doesn't always need shared stores
- **Context matters**: Not every component needs state-ref

### Balanced Approach

This add-on follows the state-ref SKILL.md philosophy:
- Use state-ref for shared state across components
- Simple local state can use native framework state
- Don't overcomplicate simple scenarios

**Why balanced over strict?**
1. **Readability first**: Reactive patterns should enhance, not obscure
2. **Respect developer judgment**: Not every state needs to be shared
3. **Gradual adoption**: Teams can adopt state-ref incrementally
4. **Avoid dogma**: Pragmatism over purity

### Selective Activation Based on Project Context

This add-on activates conditionally based on state-ref installation status:

**Why selective activation?**
1. **Avoid forcing dependencies**: Agents should not impose architectural decisions on projects that haven't adopted state-ref
2. **Respect existing patterns**: Projects without state-ref likely have established state management conventions that should be honored
3. **Prevent confusion**: Suggesting state-ref patterns without state-ref available creates import errors and confusion
4. **Enable experimentation**: Teams can evaluate state-ref by installing it, triggering automatic pattern guidance

**Detection mechanism:**
The agent verifies state-ref availability through:
- `package.json` dependency declarations (most reliable)
- `node_modules` directory presence (installation confirmation)
- Existing import statements (usage confirmation)

This detection-based activation allows a single agent configuration to work appropriately across multiple projects with different technology stacks.

### Design Constraints

This add-on intentionally avoids:
- **Complete API coverage**: Full API documentation belongs in separate references (skills/state-ref/ reference files)
- **Framework-specific patterns**: UI framework integration belongs in project-specific documentation
- **Implementation details**: Internal state-ref architecture is irrelevant to usage
- **Absolute prohibitions**: "Never" statements reduce flexibility and pragmatism

The goal is minimal, actionable guidance that modifies agent behavior without overwhelming the context window or duplicating external documentation.
