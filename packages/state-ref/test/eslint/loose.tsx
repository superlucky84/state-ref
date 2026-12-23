/**
 * Compiled without `strictNullChecks`, where an optional ref has the type of a
 * ref. Only a path under a ref is certain to be one.
 */
import type { StateRefStore } from 'state-ref';

declare const ref: StateRefStore<{ on: boolean; nil: string | null }>;

type User = { name: { first: string } };

export function check(
  field: StateRefStore<User> | undefined,
  props: { user?: StateRefStore<User> }
) {
  if (field) return 1;
  if (field === undefined) return 2;
  if (field?.name || field?.name.first) return 3;
  if (props.user || props?.user.name) return 4;
  return [
    ref.on ? 1 : 2, // condition
    ref.nil === null, // compare
    field.name ? 1 : 2, // condition
    props.user.name.first ? 1 : 2, // condition
    ref.on.value ? 1 : 2,
  ];
}
