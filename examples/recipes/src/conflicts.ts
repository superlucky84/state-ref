import type { Draft, DraftChange, DraftValue } from 'state-ref/draft';

/** What the conflict list needs of a draft, whatever the draft holds. */
export type AnyDraft = Pick<
  Draft<unknown>,
  'changes' | 'resolve' | 'watchStatus'
> & { readonly ref: unknown };

type Node = { [key: PropertyKey]: Node };

/** A value as the list shows it. */
export function shown({ value }: DraftValue): string {
  if (value === undefined || value === null || value === '') return '(empty)';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/**
 * Keeps the user's value. When the server has removed the object around the
 * field, the field has no place there any more: then that object is kept too.
 */
export function keepMine(draft: AnyDraft, change: DraftChange): void {
  let result = draft.resolve(change, 'draft');
  for (
    let depth = change.path.length - 1;
    !result.ok && result.reason === 'boundary' && depth >= 0;
    depth--
  ) {
    const around = change.path.slice(0, depth);
    const node = around.reduce((at, key) => at[key]!, draft.ref as Node);
    const object = node as unknown as { value: object };
    object.value = { ...object.value };
    const kept = draft
      .changes()
      .find(({ path }) => path.every((key, i) => key === around[i]))!;
    result = draft.resolve(kept, 'draft');
  }
}
