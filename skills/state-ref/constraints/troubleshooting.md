# Troubleshooting (Fast Checks)

- Is the value accessed via `.value`? (Not `.value` = proxy, not actual data)
- Are dependencies tracked inside the callback's ref parameter?
- Are you using an external ref that's not bound to the subscription?
- Did you return `AbortController.signal` for cleanup?
- In manual-sync mode, are you modifying via `updateRef` and calling `sync()`?
- For primitives, are you accessing `ref.value` directly (not `ref.someProperty.value`)?
- Are you using `as const` with `combineWatch` array for proper type inference?
- Did framework connector return the right type? (React: hook, Vue: reactive, etc.)
- Is the store properly exported and imported across modules?
- Check `node_modules/state-ref/dist/index.d.ts` for type signatures.

If subscription doesn't trigger:
1. Verify `.value` is read inside the callback
2. Verify the modified property was read (tracked) in the callback
3. Verify you're using the callback's ref, not an external unbound ref
4. Verify the subscription wasn't aborted

If a UI write does nothing (store unchanged):
1. Are you mutating an object read from a selection? Write through `.value` / the setter instead.
2. Vue: look for `Set operation on key ... failed: target is readonly` in the console.
3. Solid / Svelte runes: a `TypeError` about a frozen object means the same thing.

If React draws nothing where a value should be:
- Check for a ref rendered without `.value` first: write
  `{ref.user.name.value}`, not `{ref.user.name}`.
- Development builds usually name the path in the console: `Got a stateRef at
  "user.name" in JSX. React cannot draw it: read it with ".value".`
- No warning does not rule it out. Production builds never warn (Node picks one
  unless run with `--conditions=development`), and neither does a ref inside
  `<title>` (React 19) or one passed through `React.Children.map` / `toArray`.

If a component keeps showing the first value:
- It reads a ref that is not subscribed. `watch()` in a component body only reads:
  `watch().user.name.value` never draws again. Read through the connector
  (`const useStore = connectReact(watch)`, then `useStore().user.name.value`).
- `watch(callback)` in a component body does not fix it: the callback runs, the
  component does not, and every render adds a subscription.
- Reading `watch().x.value` in events, effects and async code is correct.
- Development builds name it for function components in React and Vue 3, after
  the value has changed: `"user.name" changed, but the component that read it
  was not drawn again`. If the first value is all it needs, read it in
  `useState(() => watch().user.name.value)`. Reading it in the body, as in
  `useState(watch().user.name.value)` or `defaultValue={watch().user.name.value}`,
  is reported as well.

If a condition or comparison always gives the same answer:
- A ref is always truthy and never equals `null` or a value. TypeScript accepts
  `if (ref.on)`, `ref.nil === null` and `filter(x => x.done)`; write
  `ref.on.value`, `ref.nil.value`, `x.done.value`.
- Asking whether a ref is there is correct: `if (refs[index])`, `if (field)` for
  an optional field.
- Do not delete such a condition as unnecessary: the missing `.value` is the bug.
- `state-ref/eslint` finds these. If the project already uses typescript-eslint
  with type information, suggest adding `stateRef.configs.recommended` to the
  `extends` of the config that sets `projectService`.

If a React component renders one more time than expected on mount:
- Expected: the connector renders twice on mount to collect dependencies.

If `@stateref/sync` misbehaves:
1. `ref`/`watch` throw before the first `load()` - load first.
2. "Submission is stale" - capture again right before `run`.
3. "A linked operation is already pending for this query." - await the previous save.
4. "Mutation retry requires an idempotencyKey." - pass one the server honours.
5. A failed save came back `unknown`, not `rejected` - only `MutationRejectedError` means rejected.

If type errors occur:
1. Add explicit generic: `createStore<MyType>(...)`
2. Use `as const` with `combineWatch`
3. Check StateRefStore<T> usage in custom code
