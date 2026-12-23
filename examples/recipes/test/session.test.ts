import { QueryObserver } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { openAccountForm } from '../src/account-form';
import type { AccountForm } from '../src/account-form';
import { queryClient } from '../src/query-client';
import { saveAccountInApp } from '../src/save-in-app';
import { startServer } from './server';

afterEach(() => queryClient.clear());

it.each(['ok', 'answer-lost'] as const)(
  'refreshes a view that reads through the query library (%s)',
  async mode => {
    const server = startServer();
    server.add(1);
    server.mode = mode;
    const view = new QueryObserver(queryClient, {
      queryKey: ['account', 1],
      queryFn: async () => (await fetch('/api/accounts/1')).json(),
    });
    const stop = view.subscribe(() => {});
    const form = await new Promise<AccountForm>(done =>
      openAccountForm(1, state => {
        if (state.status === 'ready') done(state.form);
      })
    );
    await vi.waitFor(() =>
      expect(view.getCurrentResult().data?.name).toBe('Kim')
    );
    form.draft.ref.name.value = 'Lee';
    expect(await saveAccountInApp(form)).toBe('saved');
    await vi.waitFor(() =>
      expect(view.getCurrentResult().data?.name).toBe('Lee')
    );
    stop();
  }
);

it('sends nothing while a conflict is open, and closing ends the session', async () => {
  const server = startServer();
  server.add(3);
  let close!: () => void;
  const form = await new Promise<AccountForm>(done => {
    close = openAccountForm(3, state => {
      if (state.status === 'ready') done(state.form);
    });
  });
  form.draft.ref.name.value = 'Lee';
  server.change(3, { name: 'Park' });
  await form.query.refetch();
  expect(await saveAccountInApp(form)).toBe('conflict');
  expect(server.patches).toEqual([]);
  close();
  expect(() => form.draft.changes()).toThrow('discarded');
  expect(() => form.query.status.value).toThrow('disposed');
});

it('builds the patch from nested, cleared and whole-object edits', async () => {
  const server = startServer();
  server.add(2);
  const form = await new Promise<AccountForm>(done =>
    openAccountForm(2, state => {
      if (state.status === 'ready') done(state.form);
    })
  );
  const { ref } = form.draft;
  ref.address.city.value = 'Busan';
  ref.email.value = undefined as unknown as string;
  await saveAccountInApp(form);
  ref.value = { name: 'Lee', email: 'a@b.c', address: { city: 'X', zip: '9' } };
  await saveAccountInApp(form);
  await saveAccountInApp(form);
  expect(server.patches).toEqual([
    { address: { city: 'Busan' }, email: null },
    { name: 'Lee', email: 'a@b.c', address: { city: 'X', zip: '9' } },
    {},
  ]);
});
