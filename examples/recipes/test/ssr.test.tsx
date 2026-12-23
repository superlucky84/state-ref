import { renderToString as renderReact } from 'react-dom/server';
import { render as renderSvelte } from 'svelte/server';
import { createSSRApp } from 'vue';
import { renderToString as renderVue } from 'vue/server-renderer';
import { expect, it } from 'vitest';
import { AccountEditor as ReactEditor } from '../src/AccountEditor';
import SvelteEditor from '../src/AccountEditor.svelte';
import VueEditor from '../src/AccountEditor.vue';
import { startServer } from './server';

it('renders the loading state on a server and reads nothing there', async () => {
  const server = startServer();
  server.add(1);
  expect(renderReact(<ReactEditor id={1} />)).toContain('Loading...');
  expect(await renderVue(createSSRApp(VueEditor, { id: 1 }))).toContain(
    'Loading...'
  );
  expect(renderSvelte(SvelteEditor, { props: { id: 1 } }).body).toContain(
    'Loading...'
  );
  await new Promise(done => setTimeout(done, 10));
  expect(server.reads).toEqual([]);
});
