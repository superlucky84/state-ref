import { Activity, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { AccountEditor } from '../src/AccountEditor';
import { startServer } from './server';
import { host, testRecipes } from './suite';

testRecipes('React', id => {
  const root = host();
  const app = createRoot(root);
  const render = (next: number) =>
    app.render(
      <StrictMode>
        <AccountEditor id={next} />
      </StrictMode>
    );
  render(id);
  return { root, setId: render, close: () => app.unmount() };
});

it('React: opens a new form when a hidden Activity comes back', async () => {
  const server = startServer();
  server.add(5000);
  const errors = vi.spyOn(console, 'error');
  const root = host();
  const app = createRoot(root);
  const render = (mode: 'visible' | 'hidden') =>
    app.render(
      <Activity mode={mode}>
        <AccountEditor id={5000} />
      </Activity>
    );
  const name = () => root.querySelector('input')?.value;
  render('visible');
  await vi.waitFor(() => expect(name()).toBe('Kim'));
  render('hidden');
  await new Promise(done => setTimeout(done, 20));
  server.change(5000, { name: 'Park' });
  render('visible');
  await vi.waitFor(() => expect(name()).toBe('Park'));
  // Hidden and shown again before React has rendered the hidden tree.
  render('hidden');
  render('visible');
  await vi.waitFor(() => expect(name()).toBe('Park'));
  expect(errors).not.toHaveBeenCalled();
  app.unmount();
  errors.mockRestore();
});

// The `compiler` project of vitest.workspace.ts runs this file once more.
if (process.env.REACT_COMPILER)
  it('is compiled by React Compiler', () => {
    expect(String(AccountEditor)).toMatch(/\$\[0\]/);
  });
