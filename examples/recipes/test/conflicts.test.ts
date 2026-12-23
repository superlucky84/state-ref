import { createStore } from 'state-ref';
import { createDraft } from 'state-ref/draft';
import type { Draft } from 'state-ref/draft';
import { expect, it } from 'vitest';
import { keepMine, shown } from '../src/conflicts';

type Data = { a: { b: { c: number; d: number }; e: number } | null; f: number };

const start = () => {
  const source = createStore<Data>({
    a: { b: { c: 1, d: 2 }, e: 3 },
    f: 4,
  })();
  return { source, draft: createDraft(source) as Draft<any> };
};
const conflicts = (draft: Draft<any>) =>
  draft.changes().filter(change => change.conflict);

it('keeps the value of a field both sides changed', () => {
  const { source, draft } = start();
  draft.ref.f.value = 5;
  source.f.value = 6;
  keepMine(draft, conflicts(draft)[0]!);
  expect(conflicts(draft)).toEqual([]);
  expect(draft.changes().map(({ path }) => path)).toEqual([['f']]);
  expect(draft.apply()).toEqual({ ok: true, applied: 1 });
  expect(source.f.value).toBe(5);
});

it('keeps the object around a field when the server has removed it', () => {
  const { source, draft } = start();
  draft.ref.a.b.c.value = 10;
  draft.ref.a.b.d.value = 20;
  source.a.value = null;
  expect(conflicts(draft)).toHaveLength(2);
  keepMine(draft, conflicts(draft)[0]!);
  expect(conflicts(draft)).toEqual([]);
  // `a` had to come back, `f` is not part of the change.
  expect(draft.changes().map(({ path }) => path)).toEqual([['a']]);
  expect(draft.apply()).toEqual({ ok: true, applied: 1 });
  expect(source.value).toEqual({ a: { b: { c: 10, d: 20 }, e: 3 }, f: 4 });
});

it('ignores a change that has moved on', () => {
  const { source, draft } = start();
  draft.ref.f.value = 5;
  source.f.value = 6;
  const [old] = conflicts(draft);
  source.f.value = 7;
  keepMine(draft, old!);
  expect(conflicts(draft)).toHaveLength(1);
});

it('shows values of any kind', () => {
  const of = (value: unknown) => shown({ exists: true, value });
  expect(['Kim', 0, false, ['a'], '', null].map(of)).toEqual([
    'Kim',
    '0',
    'false',
    '["a"]',
    '(empty)',
    '(empty)',
  ]);
  expect(shown({ exists: false, value: undefined })).toBe('(empty)');
});
