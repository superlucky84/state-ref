/**
 * Every line with a marker must get exactly the reports it names. The whole
 * file also has to compile: these are the mistakes TypeScript lets through.
 */
import { combineWatch, createStore } from 'state-ref';
import type { StateRefStore } from 'state-ref';
import { createDraft } from 'state-ref/draft';
import type { ProvidedRef } from 'state-ref/shared';
import type { QueryDisplayRef } from '@stateref/sync';

type State = {
  name: string;
  count: number;
  on: boolean;
  nil: string | null;
  tags: string[];
  user: { id: number };
  at: Date;
  maybe?: string;
  pos: [number, number] | null;
  range: readonly [Date, Date];
  blob: object;
  items: { on: boolean; name: string }[];
};
declare const ref: StateRefStore<State>;
declare const data: QueryDisplayRef<{ on: boolean; name?: string } | undefined>;
declare const shared: ProvidedRef<{ on: boolean }>;
declare const pair: [StateRefStore<boolean>, StateRefStore<string>];
declare const named: Record<'a' | 'b' | 'c-d', StateRefStore<string>>;
declare const position: QueryDisplayRef<{ pos: [number, number] | null }>;
declare const Fragment: (props: { children?: unknown }) => null;
declare const React: { Fragment: typeof Fragment };
declare const show: boolean;
const draft = createDraft(createStore({ on: true, nil: null })()).ref;
const { on } = ref;

if (ref.on) show; // condition
if (on) show; // condition
if (show && ref.on) show; // condition
if (ref.on || show) show; // condition
if (ref.maybe) show; // condition
if (ref.user?.id) show; // condition
if (ref.tags[0]) show; // condition
if (draft.on) show; // condition
if (data) show; // condition
if (data.on) show; // condition
if (shared.on) show; // condition
if (shared) show; // condition
if (ref.pos) show; // condition
if (ref.blob) show; // condition
if (pair[0]) show; // condition
if (named.a) show; // condition
/** One function each: leaving a loop narrows `ref.on` to `never` after it. */
export const loops = [
  () => {
    while (ref.on) break; // condition
  },
  () => {
    do show;
    while (ref.on); // condition
  },
  () => {
    for (; ref.on; ) break; // condition
  },
];
export const conditions = [
  !ref.on, // condition
  !!ref.on, // condition
  !(show && ref.on), // condition
  Boolean(ref.on), // condition
  ref.on ? 1 : 2, // condition
  ref.on && 1, // condition
  ref.name || 'x', // condition
  (ref.on && ref.name) || 'x', // condition
  ref.nil ?? 'x', // condition
  (show ? ref.name : ref.nil) || 'x', // condition
  data.name ?? 'x', // condition
];

export const comparisons = [
  ref.nil === null, // compare
  null !== ref.nil, // compare
  ref.nil == null, // compare
  ref.maybe === undefined, // compare
  ref.user?.id === undefined, // compare
  draft.nil === null, // compare
  data === undefined, // compare
  ref.pos === null, // compare
  position.pos === null, // compare
  Array.isArray(ref.range), // compare
  typeof ref.name === 'string', // compare
  Array.isArray(ref.tags), // compare
  ref.at instanceof Date, // compare
  // @ts-expect-error TypeScript has this one; plain JavaScript does not.
  ref.name === 'Lee', // compare
];

export function kind() {
  switch (
    typeof ref.name // compare
  ) {
    case 'string':
      return 1;
  }
  return 2;
}

export function empty() {
  switch (
    ref.nil // compare
  ) {
    case null:
      return 1;
  }
  return 2;
}

/** The result of these callbacks is a condition too. */
export const callbacks = [
  [...ref.items].filter(item => item.on), // condition
  [...ref.items].some(item => show && item.on), // condition
  [...ref.items].find(function (item) {
    return item.on; // condition
  }),
  [...ref.items].every(item => {
    if (show) return true;
    return item.on; // condition
  }),
  [...ref.tags].filter(tag => tag), // condition
];

/** These refs are certain, wherever they were taken from. */
export function certain(rows: StateRefStore<{ on: boolean }>[]) {
  const [first, second] = pair;
  const { a, ['b']: b, 'c-d': quoted } = named;
  let left = ref.name;
  const right = left;
  left = right;
  const current = show ? first : second;
  const key = show ? 'a' : 'b';
  for (const tag of ref.tags) if (tag) show; // condition
  return [
    first ? 1 : 2, // condition
    a ? 1 : 2, // condition
    b ? 1 : 2, // condition
    quoted ? 1 : 2, // condition
    left ? 1 : 2, // condition
    current ? 1 : 2, // condition
    named[key] ? 1 : 2, // condition
    rows.map(row => !row.on), // condition
    rows.map(row => <p>{row}</p>), // draw
    ref.items[9] ? 1 : 2, // condition
  ];
}
export class Panel {
  #on = ref.on;
  label = () => (this.#on ? 1 : 2); // condition
}
const store = { watch: createStore(true) };
store.watch(on => {
  if (on) show; // condition
});
export const combined = combineWatch([
  createStore(true),
  createStore('a'),
] as const)(([on]) => {
  if (on) show; // condition
});

export const texts = [
  `${ref.name}`, // text
  `${ref.name} ${ref.count}`, // text, text
  'a' + ref.name, // text
  String(ref.name), // text
  Number(ref.count), // text
  +ref.count, // text
  `${ref.range}`, // text
];
export let text = '';
text += ref.name; // text

export const drawn = [
  <p>{ref.name}</p>, // draw
  <p>{show && ref.name}</p>, // draw
  <p>{show ? ref.name : null}</p>, // draw
  <>{ref.tags}</>, // draw
  <Fragment>{ref.name}</Fragment>, // draw
  <React.Fragment>{ref.name}</React.Fragment>, // draw
  <p>{ref.range}</p>, // draw
  <button disabled={ref.on} />, // draw
];

export function generic<T, R extends StateRefStore<string>>(
  field: StateRefStore<T>,
  shown: QueryDisplayRef<T>,
  provided: ProvidedRef<T>,
  bound: R
) {
  return [
    field ? 1 : 2, // condition
    shown ? 1 : 2, // condition
    provided ? 1 : 2, // condition
    bound ? 1 : 2, // condition
  ];
}
