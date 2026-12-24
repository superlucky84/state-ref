# state-ref

> State for apps that edit server data: a refetch never overwrites what the user is typing

![sref](https://github.com/user-attachments/assets/93e54d8f-1326-482c-b2f6-e9822386425b)

`StateRef` is an immutable store you read and write by path. A query cache ([`@stateref/sync`](https://www.npmjs.com/package/@stateref/sync)) and edit drafts (`state-ref/draft`) work on the same refs, so a form can edit server data while that data keeps changing. [Try the before / after demo](https://superlucky84.github.io/state-ref/#/guide/safe-forms).

It combines proxies and the functional programming lens pattern to efficiently and safely access and modify deeply structured data.

It provides more direct and fine-grained state management compared to other types of state management libraries.

It is also designed for easy integration with other UI libraries. We provide code snippets for connecting with React, Preact, Vue, Svelte, Solid, and Lithent , and users can also create their own connection snippets.


* Table of Contents
    * [Basic Usage](https://github.com/superlucky84/state-ref/?tab=readme-ov-file#basic-usage)

    * [Using with UI Libraries](https://github.com/superlucky84/state-ref/?tab=readme-ov-file#using-with-ui-libraries)
        * [Usage with React](https://github.com/superlucky84/state-ref/tree/main/packages/connect-react)
        * [Usage with Preact](https://github.com/superlucky84/state-ref/tree/main/packages/connect-preact)
        * [Usage with Svelte](https://github.com/superlucky84/state-ref/tree/main/packages/connect-svelte)
        * [Usage with Vue](https://github.com/superlucky84/state-ref/tree/main/packages/connect-vue)
        * [Usage with Solid](https://github.com/superlucky84/state-ref/tree/main/packages/connect-solid)
        * Usage with Lithent

    * [Advanced Usage](https://github.com/superlucky84/state-ref/?tab=readme-ov-file#advanced-usage)
        * [combineWatch](https://github.com/superlucky84/state-ref/?tab=readme-ov-file#combinewatch)
        * [createComputed](https://github.com/superlucky84/state-ref/?tab=readme-ov-file#createcomputed)
        * [supports flux like state management](https://github.com/superlucky84/state-ref/?tab=readme-ov-file#supports-flux-like-state-management)


    * [Acknowledgements](https://github.com/superlucky84/state-ref/?tab=readme-ov-file#acknowledgements)
    * [npm](https://github.com/superlucky84/state-ref/?tab=readme-ov-file#npm)


## Basic Usage

The basic principle is that the subscription function only reacts to values retrieved through `.value`, and when a value is assigned with `.value=`, the subscription function is triggered if the value is already subscribed.

### Optional synchronous batch

Import `batch` from `state-ref/batch` to group several writes into one synchronous notification pass. Values change immediately inside the callback, and subscribers reading both paths run once with the final values when the outermost batch ends.

```typescript
import { createStore } from 'state-ref';
import { batch } from 'state-ref/batch';

const watch = createStore({ b: 0, c: 0 });
watch(state => {
  console.log(state.b.value, state.c.value);
}); // runs once immediately to collect both dependencies

const ref = watch();
batch(() => {
  ref.b.value = 3;
  ref.c.value = 4;
}); // subscriber runs once with 3, 4 before batch returns
```

The ref passed into a `watch` callback can also write inside `batch`. Nested calls flush only at the outermost boundary. Ordinary writes outside a batch still notify synchronously per write. A batch groups notifications; it does not roll back writes when the callback throws, and it cannot span an `await`. Manual-sync stores still require their explicit `sync()`. For UMD, load `state-ref.umd.js` before `state-ref.batch.umd.js`, then call `stateRefBatch.batch`.

### Optional drafts

Import `createDraft` from `state-ref/draft` when you need an independent local edit session over an existing ref. The draft starts from the source's current value. Edits stay local until `apply()` merges the edited fields into the latest source value; a concurrent edit to the same field produces a conflict.

```typescript
import { createStore } from 'state-ref';
import { createDraft } from 'state-ref/draft';

const source = createStore({ address: { city: 'Seoul', zip: 100 } })();
const editor = createDraft(source.address);
editor.ref.city.value = 'Busan';

editor.isDirty(); // true
editor.changes(); // city: Seoul -> Busan
editor.apply(); // updates the source locally; does not contact a server
editor.discard(); // releases subscriptions and closes the draft
```

`editor.watch` and `editor.watchStatus` have the same `Watch` shape accepted by the UI connectors. `editor.status` exposes reactive `dirty`, `conflicts`, and `version` values without adding fields to the payload. `reset()` discards local edits but keeps the session open. Changes from a read-only source can be drafted, while `apply()` returns a `readonly` result.

Draft editing supports acyclic plain data and dense arrays. Arrays are merged as one atomic field. Functions, Date, Map, core-reserved payload keys, and direct mutation of an object obtained through draft `.value` are rejected. The UMD build is a companion script: load `state-ref.umd.js` before `state-ref.draft.umd.js`, then use the `stateRefDraft` global.

### Optional shared stores across bundles

Import from `state-ref/shared` when separately built bundles on one page need the same store. One bundle provides a watch under a name; any other bundle follows it by that name, even when each bundle carries its own copy of state-ref and whichever loads first.

```typescript
import { createStore } from 'state-ref';
import { provideShared, sharedWatch, isProvided, isReady } from 'state-ref/shared';

type Subs = { loaded: boolean; mySubs: string[] | null };
type LoadedSubs = Subs & { loaded: true; mySubs: string[] };

// Provider bundle: owns the data, and says when it can be used
const store = createStore<Subs>({ loaded: false, mySubs: null });
provideShared('subs', store, { ready: ref => ref.loaded.value });

// Consumer bundle: a watch right away, whether or not the provider has loaded
const subsWatch = sharedWatch<Subs, LoadedSubs>('subs');

subsWatch(ref => {
  if (!isProvided(ref)) return; // no bundle has provided 'subs' yet
  if (!isReady(ref)) return; // the store exists, its data is still loading
  console.log(ref.mySubs.value.length); // an ordinary ref from here on
});

// Later, in the provider: the subscriber above runs again
const subs = store();
subs.mySubs.value = ['a', 'b'];
subs.loaded.value = true;
```

That is the shape for a store one bundle owns and fills. A value with no single owner - a `@stateref/sync` client, or UI state with a fixed initial value - is simpler: every bundle calls `ensureShared(name, create)` with the same arguments, the first call creates it, and the value is always there, so there is nothing to guard.

```typescript
import { createStore } from 'state-ref';
import { ensureShared } from 'state-ref/shared';

// The same line in every bundle that needs it
const modalWatch = ensureShared('ui.modal', () => createStore({ open: false }));

modalWatch(ref => console.log(ref.open.value)); // an ordinary watch
modalWatch().open.value = true;
```

A shared ref has no paths until a guard has run: skipping the guard is a compile error in TypeScript and a thrown error in JavaScript. `whenReady(name, callback)` runs a callback once when the store is ready and then unsubscribes. `provideShared` also accepts a value that is not a watch, which other bundles fetch with `getShared` or `onShared`; `pendingShared()` lists names nobody has provided.

The first registration of a name stays; providing something else under it warns and returns the first. The registry lives on `globalThis`, so on a server it is shared between requests - do not provide per-request state there. `batch` from `state-ref/batch` coalesces writes only for stores created by the same copy of state-ref.

### Optional server query package

`@stateref/sync` is a separate ESM package for shared query caching, editable resource refs and mutations. It is installed and imported only by apps that need it. Direct resource edits are local; saving is explicit - capture the edits and run a mutation linked to the query. See [the sync package guide](../sync/README.md) for its API and supported scope.

### Understanding References: Inner vs Outer

When you register a subscription function via `watch`, it is executed once initially to collect dependencies. The second argument `isFirst` indicates whether this is the first run.

<!-- doc-example: skip - an excerpt: `watch` and the store it points at come from the prose above -->
```typescript
const subscribeCallback = (innerRef, isFirst) => {
  const matrixCount = innerRef.rowCount.value * innerRef.columnCount.value;
  console.log(matrixCount);
};

// outerRef: Bound to subscribeCallback
const outerRef = watch(subscribeCallback);

// anotherRef: Not bound to any subscription
const anotherRef = watch();
```

**Key Points:**
- Both `innerRef` (callback argument) and `outerRef` (return value) are **the same reference**
- Both are **bound to the subscription** - accessing `.value` from either registers tracking
- `anotherRef` is **unbound** - accessing `.value` doesn't register any tracking

<!-- doc-example: skip - an excerpt: continues the store described above -->
```typescript
// This WON'T trigger subscribeCallback when etcCount changes
const anotherRef = watch();

const subscribeCallback = (innerRef, isFirst) => {
  const result =
    innerRef.rowCount.value *        // Tracked
    innerRef.columnCount.value *     // Tracked
    anotherRef.etcCount.value;       // NOT tracked
  console.log(result);
};

const outerRef = watch(subscribeCallback);

// Both trigger subscribeCallback
anotherRef.rowCount.value = 10;
anotherRef.columnCount.value = 5;

// This doesn't trigger subscribeCallback
anotherRef.etcCount.value = 2;
```

Besides the `innerRef` reference object used inside the subscription function, as seen in the previous example, the `outerRef` returned by `watch` allows access outside the subscription callback. This design makes it easier to integrate with components in a UI library.

To illustrate, I’ll use my project, the component-based UI library [lithent](https://github.com/superlucky84/lithent), as an example.

<!-- doc-example: skip - a lithent example; `mount` and its JSX are not part of this package -->
```typescript
const Component = mount((renew) => {
    let count = 1;
  
    const change = () => {
        count += 1;
        renew();
    };
  
    return () => <button onClick={change}>{count}</button>;
});
```

`mount` is a function that creates a component, and it provides a `renew` function as the first argument to the function it consumes.

The `renew` function requests an update for the component. In the example below, it increments the `count` value by 1 and then re-renders the component.

> In Lithent, calling update functions like `renew` is generally seen as an anti-pattern, but this approach was adopted to keep state management simple and practical using native closures.


If you want to share store values using `state-ref` instead of the component’s internal `count` state, you can do so as follows.

<!-- doc-example: skip - a lithent example; `mount` and its JSX are not part of this package -->
```typescript

const watch = createStore(1);

const Component = mount((renew) => {
    const countRef = watch(renew);
  
    const change = () => {
      countRef.value += 1;
    };
  
    return () => <button onClick={change}>{countRef.value}</button>;
});
```

By returning a proxy reference externally via `watch`, you can easily collect the subscription points outside of the subscription function, making it useful in various scenarios.

Using `outerRef`, you can effortlessly connect components with state.

Building on this feature, you can also connect state easily in `React` and `Preact` using simple snippets:

* [react snippet](https://github.com/superlucky84/state-ref/blob/main/packages/connect-react/src/index.ts)
* [preact snippet](https://github.com/superlucky84/state-ref/blob/main/packages/connect-preact/src/index.ts)


### cancel subscription

If you want to cancel the subscription, use `abortController` as shown in the example below.

<!-- doc-example: skip - an excerpt: continues the store from the section above -->
```typescript
const abortController = new AbortController();

watch((stateRef) => {
    console.log(
        "Changed John's Second House Color",
        stateRef.john.house[1].color.value
    );

    return abortController.signal;
});

abortController.abort(); // run abort
```

The signal has to be returned from the callback's **first** run — that is when
the store registers it. Returning `false` from any later run also removes the
subscription:

<!-- doc-example: skip - an excerpt: continues the subscription from the section above -->
```typescript
watch((stateRef) => {
    if (stateRef.john.age.value > 40) {
        return false; // stop watching from here on
    }

    console.log(stateRef.john.age.value);
});
```

These two are the only ways a subscription ends; there is no `dispose()`. The
same channel works through `combineWatch` and `createComputed` — a signal
returned from their callback tears down every subscription the helper made, not
just the one that happened to fire.

**Primitive types** like numbers or strings can also be handled easily. Here's how:

<!-- doc-example: skip - an excerpt: creates a store without showing the import -->
```typescript
const watch = createStore<number>(3);

watch((stateRef) => {
    console.log(
        "Changed Privitive Number",
        stateRef.value
    );
});

```

## Using with UI Libraries

### Usage with React

* It can be easily integrated with other UI libraries, and below is an example using React.

* Create the store and pass the `watch` to `connectReact` to create a state that can be used in components.

> profileStore.ts
<!-- doc-example: file profileStore.ts -->
```typescript
import { connectReact } from "@stateref/connect-react";
// import { connectPreact } from "@stateref/connect-preact"; // for Preact
import { createStore } from "state-ref";

type Info = { age: number; house: { color: string; floor: number }[] };
type People = { john: Info; brown: Info; sara: Info };

const watch = createStore<People>({
    john: {
        age: 20,
        house: [
            { color: "red", floor: 5 },
            { color: "red", floor: 5 },
        ],
    },
    brown: { age: 26, house: [{ color: "red", floor: 5 }] },
    sara: { age: 26, house: [{ color: "red", floor: 5 }] },
});

export const useProfileStore = connectReact(watch);
```

> UserComponent.tsx

```tsx
import { useProfileStore } from 'profileStore';

function UserComponent() {
  const {
    john: { age: ageRef },
  } = useProfileStore();

  const increaseAge = () => {
    ageRef.value += 1;
  };

  return (
    <button onClick={increaseAge}>
        john's age: {ageRef.value}
    </button>
  );
}
```

In the example above, `useProfileStore` directly returns `stateRef`, allowing easy access to values and modification through `copyOnWrite`.

You can create your own custom connection pattern by referring to the [connectReact implementation code](https://github.com/superlucky84/state-ref/blob/main/packages/connect-react/src/index.ts).

### Usage with ...

* [React](https://www.npmjs.com/package/@stateref/connect-react)
* [Preact](https://www.npmjs.com/package/@stateref/connect-preact)
* [Svelte](https://www.npmjs.com/package/@stateref/connect-svelte)
* [Vue](https://www.npmjs.com/package/@stateref/connect-vue)
* [Solid](https://www.npmjs.com/package/@stateref/connect-solid)
* Lithent

<!-- doc-example: skip - a lithent example; `lithent` is not a dependency of this repository -->
    ```tsx
    import { mount, h } from 'lithent';
    import { watch } from 'profileStore';

    const UserComponent = mount(renew => {
        const { john: { age: ageRef } } = watch(renew);
        const increaseAge = () => { ageRef.value += 1 };

        return () => <button onClick={increaseAge}> john's age: {ageRef.value} </button>;
    });
    ```



## Advanced Usage

### combineWatch

`combineWatch` is a helper function that **observes multiple `Watch` instances together** and produces a new `Watch` that delivers their **combined values as a tuple-like structure**.

Unlike `createComputed`, which produces a **single derived value**, `combineWatch` focuses on **grouping multiple watches** so you can react to changes from any of them in a **single subscription**.
When combined multiple times, the structure naturally **nests**, allowing you to build **hierarchical watch compositions**.

Calling the combined watch without a callback returns live source refs without subscribing, including nested combinations.

#### Basic Usage

```typescript
import { createStore, combineWatch } from "state-ref";

const countWatch = createStore<number>(100);
const textWatch = createStore<string>("hello");

// Combine multiple watches into one
const combinedCountTextWatch = combineWatch([countWatch, textWatch] as const);

combinedCountTextWatch(([countRef, textRef], isFirst) => {
  console.log("Combined Watches:", countRef.value, textRef.value, isFirst);
});

// Update a watch
const countRef = countWatch();
countRef.value = 200; 
// → triggers callback with [200, "hello"]
```

#### Nested Combination

You can **nest `combineWatch`** to observe more complex structures:

<!-- doc-example: skip - continues the example above and redeclares its stores -->
```typescript
const countWatch = createStore<number>(100);
const textWatch = createStore<string>("hello");
const toggleWatch = createStore<boolean>(false);

// Combine countWatch and textWatch
const combinedCountTextWatch = combineWatch([countWatch, textWatch] as const);

// Nest the combined watch with toggleWatch
const combinedAllWatch = combineWatch([combinedCountTextWatch, toggleWatch] as const);

combinedAllWatch(([countTextRef, toggleRef], isFirst) => {
  const [countRef, textRef] = countTextRef;
  console.log("Nested Watches:", countRef.value, textRef.value, toggleRef.value, isFirst);
});
```

### createComputed 

`createComputed` is a helper function that combines multiple watches to produce a new computed (derived) value, and executes a specified callback function whenever that computed value changes.

A Watch created with `createComputed` can be used just like any other watch, including in integrations such as `connectReact` or `connectPreact`.

Calling the computed watch without a callback creates no source subscriptions. Its calculation runs initially. Later `.value` reads compare the ref values read by that calculation using `Object.is`: unchanged dependencies reuse the cached result object, while changed dependencies trigger one recalculation using current values even before a manual `sync()`. Conditional reads refresh the dependency set, and iterating ref arrays also tracks the collection. Keep the calculation free of side effects and read dependencies through the supplied refs; changes to unrelated closure variables are not tracked. `equals` (default `Object.is`) preserves the previous result when the next result is equivalent. Source writes alone do not run this unbound calculation; pass a subscriber callback when you need change notifications.

Below is a simple usage example.

```typescript
import { connectReact } from "@stateref/connect-react";
import { createStore, createComputed } from "state-ref";
import type { StateRefStore, Watch } from "state-ref";

type Info = { age: number; house: { color: string; floor: number }[] };

const watch1 = createStore<Info>(
    { age: 10, house: [{ color: "blue", floor: 7 }] },
);
const watch2 = createStore<number>(20);

const computedWatch = createComputed<[Watch<Info>, Watch<number>], number>([watch1, watch2], ([ref1, ref2]) => {
    return ref1.age.value + ref2.value;
});


// To subscribe
computedWatch((stateRef) => {
    console.log(
        "Changed Computed Value",
        stateRef.value
    );
});

// Change value
const computedRef = watch2();
computedRef.value = 30;

// Connect another ui library
const useComputedValue = connectReact(computedWatch);
```

### Supports Flux-like State Management
   
If users prefer to manage state using a centralized store pattern, `state-ref` provides flexibility with the `createStoreManualSync` function. This mode makes it easier to implement centralized patterns like `Flux`.

Below is a simple `Flux-like` example using `createStoreManualSync` with React.

#### profileStore

`createStoreManualSync` returns `updateRef` and `sync`, along with `watch`.

In the default mode, values can be modified through the references created by `watch`. However, in `manualSync` mode, values cannot be modified via `watch`.

To update values, you must use `updateRef`. To propagate the changes to subscribed code (and trigger subscription callbacks), you can manually execute the `sync` function at your desired time.

<!-- doc-example: file profileStore.ts -->
```typescript
import { connectReact } from "@stateref/connect-react";
import { createStoreManualSync } from "state-ref";

type Info = { age: number; house: { color: string; floor: number }[] };
type People = { john: Info; brown: Info; sara: Info };

const { watch, updateRef, sync } = createStoreManualSync<People>({
    john: { age: 20, house: [ { color: "red", floor: 5 }] },
    brown: { age: 26, house: [{ color: "red", floor: 5 }] },
    sara: { age: 26, house: [{ color: "red", floor: 5 }] },
});

export const useProfileStore = connectReact(watch);

// Action to change John's age
export const changeJohnAge = (newAge: number) => {
    updateRef.john.age.value = newAge;
    sync();
};

// Action to change Brown's first house info
export const changeBrownFirstHouseInfo = (
    firstHouseInfo = { color: 'blue', floor: 7 }
) => {
    updateRef.brown.house[0].value = firstHouseInfo;
    sync();
};
```

#### UserComponent.tsx

Values can only be updated through actions created by `profileStore`. Any attempt to modify the values in other ways will result in an error.

```tsx
import { useProfileStore, changeJohnAge } from 'profileStore';

function UserComponent() {
  // The stateRef received via watch or the values received via connect are for reference only
  // (direct modification is not allowed).
  const {
    john: { age: ageRef },
  } = useProfileStore();

  const increaseAge = () => {
    // An error occurs if you attempt to modify 'ageRef' directly.
    // ageRef.value += 1; // 

    // You must modify the reference through the action's updateRef.
    // Afterward, the subscribed code will synchronize via the sync function
    // (triggering subscription callbacks).
    changeJohnAge(ageRef.value + 1);
  };

  return (
    <button onClick={increaseAge}>
        john's age: {ageRef.value}
    </button>
  );
}
```

## DevTools

Wrap a root watch or your existing Sync client with `devtools(target, { enabled: import.meta.env.DEV, hot: import.meta.hot })` from **`@stateref/devtools/auto`**. It preserves the original reference and connector API, opens one shared panel in development, and defaults to an import-free identity function in production. `stopDevtools(target?)` handles explicit cleanup. See the SDK guide below for masking and lifecycle details.

State-ref 3.3.0 supports optional, read-only debugging through `@stateref/devtools` 0.1.0. It provides current state previews, before/after history, subscription paths and runs, Sync metadata and a floating or inline browser panel. State-ref 3.2.2 does not contain the observation API. See the [release guide](../../docs/RELEASING.md) for publication status and commands.

See the [setup and cleanup guide](../devtools/README.md) and the documentation site's **Getting Started → DevTools** pages ([English source](../../stateRefDocs/src/pages/DevTools.tsx), [한국어 원문](../../stateRefDocs/src/pages/DevTools_ko.tsx)). After building the workspace, `pnpm dev:devtools` opens a six-step local walkthrough. The tools support masking and bounded recording, and do not provide state editing, time travel or a Redux DevTools adapter.

## ESLint rule

A stateRef is an object, so `if (ref.on)` is true even when `on` is `false`, and TypeScript accepts it. The rule `no-bare-ref` in `state-ref/eslint` reports a ref used where only its value makes sense:

| Reported | Write instead |
| --- | --- |
| `if (ref.on)`, `!ref.on`, `ref.name \|\| 'x'`, `ref.nil ?? 'x'` | `if (ref.on.value)` |
| `ref.nil === null`, `switch (ref.nil) { case null: }`, `typeof ref.name === 'string'`, `Array.isArray(ref.tags)` | `ref.nil.value === null` |
| `[...ref.items].filter(item => item.done)`, also `some`, `every` and `find` | `item => item.done.value` |
| `` `${ref.name}` ``, `String(ref.name)`, `text += ref.name` | `` `${ref.name.value}` `` |
| `<p>{ref.name}</p>`, `<button disabled={ref.on} />` | `<p>{ref.name.value}</p>` |

Passing a ref to a component or a function, asking whether a ref is there at all (`if (props.field)`, `if (refs[index])`) and comparing two refs are not reported.

The rule reads types, so it needs [typescript-eslint](https://typescript-eslint.io) and a flat config:

```sh
npm i -D eslint typescript-eslint
```

```js
// eslint.config.mjs
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import stateRef from 'state-ref/eslint';

export default defineConfig({
  files: ['**/*.ts', '**/*.tsx'],
  extends: [tseslint.configs.base, stateRef.configs.recommended],
  languageOptions: { parserOptions: { projectService: true } },
});
```

Add `stateRef.configs.recommended` to the `extends` of the config that sets `projectService`, as above, so the rule runs only on files that have types. `defineConfig` needs ESLint 9.22; before that, `tseslint.config` from typescript-eslint takes the same argument.

Each report carries an editor suggestion that adds `.value`. `eslint --fix` does not apply it, because it changes what the code does.

- Tested with ESLint 8.57, 9 and 10 and TypeScript 4.8 to 6.0. typescript-eslint does not support TypeScript 7 yet; a TypeScript 7 project has to [install TypeScript 6 next to it](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#running-side-by-side-with-typescript-60) for linting.
- Without `strictNullChecks`, an optional ref and a ref have the same type. The rule then reports only paths under a ref (`ref.on`), not a variable that is a ref itself.
- A store imported from a built `.d.ts` file is recognized only if its type is written out by name. TypeScript spells an inferred type out in full there, so a shared store package should annotate what it exports: `export const watchUser: Watch<User> = createStore(user)`.
- A function that returns `refs[index]` needs `| undefined` in its return type, or the compiler option `noUncheckedIndexedAccess`. Otherwise its type says the ref is always there, and `if (find(id))` is reported.
- `.vue` and `.svelte` files are not checked, and neither are component props, such as Solid's `<Show when={ref.on}>`.

## Acknowledgements

I would like to extend my gratitude to the following people and projects:

- **[Juho Vepsäläinen](https://survivejs.com)**: Thank you for the [insightful interview](https://survivejs.com/blog/state-ref-interview/) and featuring me on your blog. Your work and contributions to the JavaScript community have been a great source of inspiration.

## npm
* [state-ref](https://www.npmjs.com/package/state-ref)
* [connect-react](https://www.npmjs.com/package/@stateref/connect-react)
* [connect-preact](https://www.npmjs.com/package/@stateref/connect-preact)
* [connect-solid](https://www.npmjs.com/package/@stateref/connect-solid)
* [connect-svelte](https://www.npmjs.com/package/@stateref/connect-svelte)
* [connect-vue](https://www.npmjs.com/package/@stateref/connect-vue)
* [lithent](https://www.npmjs.com/package/lithent)
