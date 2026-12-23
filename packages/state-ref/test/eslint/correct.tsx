/** Nothing here may be reported. */
import { createStore } from 'state-ref';
import type { StateRefStore } from 'state-ref';
import type { SharedRef } from 'state-ref/shared';

declare const ref: StateRefStore<{
  name: string;
  other: string;
  on: boolean;
  nil: string | null;
  tags: string[];
  maybe?: { deep: boolean };
  box: { value: string };
}>;
declare const show: boolean;
declare const own: { find(pick: (item: typeof ref) => unknown): void };
declare const optional: StateRefStore<string> | undefined;
declare const shared: SharedRef<{ on: boolean }>;
declare const anything: any;
declare const unknown: unknown;
/** The shape of a ref, but somebody else's. */
declare const lookalike: { value: string };
declare const Field: (props: {
  field?: StateRefStore<string>;
  children?: unknown;
}) => null;

export const values = [
  ref.on.value ? 1 : 2,
  !ref.on.value,
  ref.nil.value === null,
  ref.nil.value ?? 'x',
  ref.maybe?.value === undefined,
  ref.maybe?.value?.deep,
  `${ref.name.value}`,
  Array.isArray(ref.tags.value),
  [...ref.tags].map(tag => tag.value),
  <p title={ref.name.value}>{ref.name.value}</p>,
];

/** State with a field called `value`: `.value` is the plain object. */
export const boxed = [ref.box.value ? 1 : 2, ref.box.value === null];

export const optionalRefs = [
  optional ? optional.value : 'none',
  optional && optional.value,
  optional === undefined,
  !optional,
  optional ?? ref.name,
  shared ? 1 : 2,
];

/**
 * There may be no ref at `[key]`, though its type does not say so unless
 * `noUncheckedIndexedAccess` is on.
 */
export function lookups(
  rows: StateRefStore<{ on: boolean }>[],
  byId: Record<string, StateRefStore<string>>,
  key: string,
  index: number
) {
  const row = rows[index];
  const [first] = rows;
  const [tag] = ref.tags;
  const { [key]: found, a: { value } = ref.name } = byId;
  const either = show ? rows[0] : rows[1];
  const copy = row;
  const cast = row as StateRefStore<{ on: boolean }>;
  const fallback = optional ?? byId[key];
  const { b = byId.c } = byId;
  let current: StateRefStore<{ on: boolean }> | undefined;
  current = rows[index];
  for (const item of rows) if (item) item.on.value;
  for (const item of [rows[0], rows[1]]) if (item) item.on.value;
  for (const item of [...rows]) if (item) item.on.value;
  if (!row) return undefined;
  if (current) current.on.value;
  byId[key] || (byId[key] = ref.name);
  return [
    first && first.on.value,
    tag ? tag.value : value,
    found === undefined,
    either ? 1 : 2,
    copy ? 1 : 2,
    cast ? 1 : 2,
    fallback ? 1 : 2,
    b ? 1 : 2,
    byId.a ? 1 : 2,
    typeof byId[key] === 'undefined',
    rows.filter(item => item),
    rows.map(item => (item ? item.on.value : false)),
    [...ref.tags][index] ? 1 : 2,
  ];
}

/** Callbacks whose result is not a condition, or not an array's. */
export const callbacks = [
  [...ref.tags].map(tag => tag),
  [...ref.tags].filter(tag => tag.value),
  own.find(item => item.name),
  [1].some(() => {
    function pick() {
      return ref.on;
    }
    return pick().value;
  }),
];

/** Handing a ref over, and asking whether two are the same one. */
export const handedOver = [
  <Field field={ref.name} />,
  <Field>{ref.name}</Field>,
  <Field field={show ? ref.name : undefined} />,
  <x-field field={ref.name} />,
  <input use:model={ref.name} ref={ref.name} />,
  ref.name === ref.other,
  lookalike === ref.name,
  // A mistake, but `.value` cannot follow a spread.
  String(...([ref.name] as const)),
  (show && ref.name) || null,
  show ? ref.name : ref.other,
  createStore(1)(field => void field.value),
  JSON.stringify(ref),
  [typeof ref, 'name' in ref],
];

export const others = [
  lookalike ? 1 : 2,
  lookalike === null,
  anything ? 1 : 2,
  anything === null,
  `${anything}`,
  unknown === null,
];

export function generic<T, R extends StateRefStore<string>>(
  value: T,
  field?: StateRefStore<T>,
  bound?: R
) {
  return value ? (field ? 1 : 2) : bound ? 3 : 4;
}
