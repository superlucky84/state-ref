/**
 * Real-browser Playwright E2E verification for SyncClient Context injection
 * (docs/sync-query-hooks/client-context/MANUAL_TEST_CHECKLIST.md: M-CC-01..M-CC-05).
 *
 * Tests all 6 built connectors (`@stateref/connect-{react,preact,vue,solid,svelte,lithent}/sync`)
 * in real Chromium:
 *   - M-CC-01: React (StrictMode dev) & Preact Provider, 1-arg useSyncQuery, useSyncClient,
 *              invalidate, mutation, missing-provider error, 0 console errors/warnings
 *   - M-CC-02: Vue (SyncClientPlugin + provideSyncClient), Solid (accessor key switch),
 *              Svelte (setSyncClient + store key switch), Lithent (base 1.27.1 + concurrent 0.3.1)
 *   - M-CC-03: Nested providers, explicit client override, standalone 2-arg (no provider)
 *              across all 6 connectors
 *   - M-CC-04: Per-request SSR isolation (req=A vs req=B, 0 server READs) + real browser
 *              hydration match with 0 console errors/warnings across all 6 frameworks
 *   - M-CC-05: Built stateRefDocs/dist real-browser navigation smoke across all 14 EN/KO pages
 *              (objective rendering/zero-error check; subjective readability remains human check)
 *
 * Usage: node scripts/client-context-e2e.mjs
 */
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { chromium, expect } from '@playwright/test';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));

const CHROMIUM_CANDIDATES = [
  process.env.CHROMIUM_PATH,
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

const executablePath = CHROMIUM_CANDIDATES.find(path => existsSync(path));

function linkPackages(dir) {
  mkdirSync(join(dir, 'node_modules/@stateref'), { recursive: true });
  const workspaceLinks = [
    ['state-ref', 'packages/state-ref'],
    ['@stateref/sync', 'packages/sync'],
    ['@stateref/connect-react', 'packages/connect-react'],
    ['@stateref/connect-preact', 'packages/connect-preact'],
    ['@stateref/connect-vue', 'packages/connect-vue'],
    ['@stateref/connect-solid', 'packages/connect-solid'],
    ['@stateref/connect-svelte', 'packages/connect-svelte'],
    ['@stateref/connect-lithent', 'packages/connect-lithent'],
  ];
  for (const [pkg, rel] of workspaceLinks) {
    symlinkSync(join(root, rel), join(dir, 'node_modules', pkg), 'dir');
  }
  const peerLinks = [
    ['react', 'packages/connect-react/node_modules/react'],
    ['react-dom', 'packages/connect-react/node_modules/react-dom'],
    ['preact', 'packages/connect-preact/node_modules/preact'],
    [
      'preact-render-to-string',
      'packages/connect-preact/node_modules/preact-render-to-string',
    ],
    ['vue', 'packages/connect-vue/node_modules/vue'],
    ['@vue', 'packages/connect-vue/node_modules/@vue'],
    ['solid-js', 'packages/connect-solid/node_modules/solid-js'],
    ['svelte', 'packages/connect-svelte/node_modules/svelte'],
    ['lithent', 'packages/connect-lithent/node_modules/lithent'],
    [
      'lithent-concurrent',
      'packages/connect-lithent/node_modules/lithent-concurrent',
    ],
  ];
  for (const [pkg, rel] of peerLinks) {
    if (existsSync(join(root, rel))) {
      symlinkSync(join(root, rel), join(dir, 'node_modules', pkg), 'dir');
    }
  }
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({
      name: 'context-e2e-sandbox',
      private: true,
      type: 'module',
    })
  );
}

function attachNoiseTrap(page) {
  const noise = [];
  const onError = err => noise.push(`pageerror: ${err.message}`);
  const onConsole = msg => {
    const type = msg.type();
    if (type === 'error' || type === 'warning') {
      noise.push(`console.${type}: ${msg.text()}`);
    }
  };
  page.on('pageerror', onError);
  page.on('console', onConsole);
  return {
    noise,
    detach() {
      page.off('pageerror', onError);
      page.off('console', onConsole);
    },
  };
}

async function listenHttp(server) {
  await new Promise((res, rej) => {
    server.once('error', rej);
    server.listen(0, '127.0.0.1', () => res());
  });
  const addr = server.address();
  return `http://127.0.0.1:${addr.port}`;
}

async function closeHttp(server) {
  await new Promise(res => server.close(() => res()));
}

const sandbox = mkdtempSync(join(tmpdir(), 'stateref-context-e2e-'));
const serversToClose = [];
let browser;
const passed = [];

function record(label) {
  passed.push(label);
  console.log(`  PASS  ${label}`);
}

try {
  process.env.NODE_ENV = 'development';
  linkPackages(sandbox);

  // =========================================================================
  // Shared fixture source files for Core Vite server (React, Preact, Vue, Lithent)
  // =========================================================================

  // --- React (StrictMode dev): M-CC-01 + M-CC-03 ---
  writeFileSync(
    join(sandbox, 'react.html'),
    `<!doctype html><html><body><div id="root"></div><script type="module" src="/react-main.js"></script></body></html>`
  );
  writeFileSync(
    join(sandbox, 'react-main.js'),
    `
import React, { Component, StrictMode, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createSyncClient } from '@stateref/sync';
import { SyncClientProvider, useSyncClient, useSyncQuery } from '@stateref/connect-react/sync';

const mainClient = createSyncClient();
const clientA = createSyncClient();
const clientB = createSyncClient();
const clientC = createSyncClient();
const clientD = createSyncClient();

await clientA.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'outer-A' }), staleTime: Infinity, gcTime: Infinity });
await clientB.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'inner-B' }), staleTime: Infinity, gcTime: Infinity });
await clientC.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'override-C' }), staleTime: Infinity, gcTime: Infinity });
await clientD.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'standalone-D' }), staleTime: Infinity, gcTime: Infinity });

let reads = 0;
let aborts = 0;
const makeOptions = id => ({
  queryKey: ['account', id],
  queryFn: ({ signal }) => new Promise(resolve => {
    reads += 1;
    const n = reads;
    signal.addEventListener('abort', () => { aborts += 1; });
    setTimeout(() => resolve({ name: 'Alpha-' + id + '-v' + n }), 15);
  }),
  staleTime: Infinity,
  gcTime: Infinity,
});

function MainPanel({ id }) {
  const clientFromCtx = useSyncClient();
  const [account, q] = useSyncQuery(makeOptions(id));
  const [mutStatus, setMutStatus] = useState('idle');

  const runMutation = async () => {
    const handle = q.handle();
    if (!handle?.status.value.loaded) return;
    handle.ref.name.value = 'Mutated-' + id;
    const sub = handle.capture();
    const mut = clientFromCtx.mutation({
      mutationFn: async input => ({ name: input.name }),
    });
    const res = await mut.run(
      { name: sub.value.name },
      { links: [{ query: handle, submission: sub, accept: { kind: 'response', select: r => r }, onReject: 'keep' }] }
    );
    setMutStatus(res.kind);
  };

  return h('section', null,
    h('p', { 'data-testid': 'main-name' }, account.data.name.value ?? account.status.value),
    h('p', { 'data-testid': 'main-reads' }, String(reads)),
    h('p', { 'data-testid': 'main-aborts' }, String(aborts)),
    h('p', { 'data-testid': 'main-same-client' }, String(clientFromCtx === mainClient)),
    h('p', { 'data-testid': 'main-mut' }, mutStatus),
    h('button', { 'data-action': 'invalidate', onClick: () => q.invalidate() }, 'Invalidate'),
    h('button', { 'data-action': 'mutate', onClick: () => void runMutation() }, 'Mutate')
  );
}

function ScopeReader({ testId, explicit }) {
  const opts = { queryKey: ['scope', 1], queryFn: () => ({ name: 'unused' }), staleTime: Infinity, gcTime: Infinity };
  const [display] = explicit ? useSyncQuery(explicit, opts) : useSyncQuery(opts);
  return h('p', { 'data-testid': testId }, display.data.name.value ?? display.status.value);
}

class Catcher extends Component {
  constructor(props) { super(props); this.state = { error: '' }; }
  static getDerivedStateFromError(error) { return { error: error.message }; }
  componentDidCatch() {}
  render() {
    return this.state.error
      ? h('p', { 'data-testid': this.props.testId }, this.state.error)
      : this.props.children;
  }
}

function MissingQuery() {
  useSyncQuery({ queryKey: ['missing'], queryFn: () => ({ name: 'x' }) });
  return null;
}
function MissingClient() {
  useSyncClient();
  return null;
}

function App() {
  const [id, setId] = useState(1);
  const [showMissing, setShowMissing] = useState(false);
  return h(StrictMode, null,
    h('div', null,
      h(SyncClientProvider, { client: mainClient },
        h(MainPanel, { id }),
        h('button', { 'data-action': 'switch', onClick: () => setId(2) }, 'Switch')
      ),
      h(SyncClientProvider, { client: clientA },
        h(ScopeReader, { testId: 'outer' }),
        h(ScopeReader, { testId: 'override', explicit: clientC }),
        h(SyncClientProvider, { client: clientB },
          h(ScopeReader, { testId: 'inner' })
        )
      ),
      h(ScopeReader, { testId: 'standalone', explicit: clientD }),
      h('button', { 'data-action': 'trigger-missing', onClick: () => setShowMissing(true) }, 'Missing'),
      showMissing ? h('div', null,
        h(Catcher, { testId: 'missing-query' }, h(MissingQuery)),
        h(Catcher, { testId: 'missing-client' }, h(MissingClient))
      ) : null
    )
  );
}

createRoot(document.getElementById('root')).render(h(App));
`
  );

  // --- Preact: M-CC-01 + M-CC-03 ---
  writeFileSync(
    join(sandbox, 'preact.html'),
    `<!doctype html><html><body><div id="root"></div><script type="module" src="/preact-main.js"></script></body></html>`
  );
  writeFileSync(
    join(sandbox, 'preact-main.js'),
    `
import { h, render } from 'preact';
import { useState } from 'preact/hooks';
import { createSyncClient } from '@stateref/sync';
import { SyncClientProvider, useSyncClient, useSyncQuery } from '@stateref/connect-preact/sync';

const mainClient = createSyncClient();
const clientA = createSyncClient();
const clientB = createSyncClient();
const clientC = createSyncClient();
const clientD = createSyncClient();

await clientA.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'outer-A' }), staleTime: Infinity, gcTime: Infinity });
await clientB.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'inner-B' }), staleTime: Infinity, gcTime: Infinity });
await clientC.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'override-C' }), staleTime: Infinity, gcTime: Infinity });
await clientD.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'standalone-D' }), staleTime: Infinity, gcTime: Infinity });

let reads = 0;
const makeOptions = id => ({
  queryKey: ['account', id],
  queryFn: async () => { reads += 1; return { name: 'Preact-' + id + '-v' + reads }; },
  staleTime: Infinity,
  gcTime: Infinity,
});

function MainPanel({ id }) {
  const clientFromCtx = useSyncClient();
  const [account, q] = useSyncQuery(makeOptions(id));
  const [mutStatus, setMutStatus] = useState('idle');

  const runMutation = async () => {
    const handle = q.handle();
    if (!handle?.status.value.loaded) return;
    handle.ref.name.value = 'PreactMut-' + id;
    const sub = handle.capture();
    const mut = clientFromCtx.mutation({ mutationFn: async input => ({ name: input.name }) });
    const res = await mut.run(
      { name: sub.value.name },
      { links: [{ query: handle, submission: sub, accept: { kind: 'response', select: r => r }, onReject: 'keep' }] }
    );
    setMutStatus(res.kind);
  };

  return h('section', null,
    h('p', { 'data-testid': 'main-name' }, account.data.name.value ?? account.status.value),
    h('p', { 'data-testid': 'main-reads' }, String(reads)),
    h('p', { 'data-testid': 'main-same-client' }, String(clientFromCtx === mainClient)),
    h('p', { 'data-testid': 'main-mut' }, mutStatus),
    h('button', { 'data-action': 'invalidate', onClick: () => q.invalidate() }, 'Invalidate'),
    h('button', { 'data-action': 'mutate', onClick: () => void runMutation() }, 'Mutate')
  );
}

function ScopeReader({ testId, explicit }) {
  const opts = { queryKey: ['scope', 1], queryFn: () => ({ name: 'unused' }), staleTime: Infinity, gcTime: Infinity };
  const [display] = explicit ? useSyncQuery(explicit, opts) : useSyncQuery(opts);
  return h('p', { 'data-testid': testId }, display.data.name.value ?? display.status.value);
}

function MissingProbe({ mode, testId }) {
  try {
    if (mode === 'query') useSyncQuery({ queryKey: ['m'], queryFn: () => ({ name: 'x' }) });
    else useSyncClient();
    return h('p', { 'data-testid': testId }, 'no-error');
  } catch (err) {
    return h('p', { 'data-testid': testId }, err.message);
  }
}

function App() {
  const [id, setId] = useState(1);
  return h('div', null,
    h(SyncClientProvider, { client: mainClient },
      h(MainPanel, { id }),
      h('button', { 'data-action': 'switch', onClick: () => setId(2) }, 'Switch')
    ),
    h(SyncClientProvider, { client: clientA },
      h(ScopeReader, { testId: 'outer' }),
      h(ScopeReader, { testId: 'override', explicit: clientC }),
      h(SyncClientProvider, { client: clientB },
        h(ScopeReader, { testId: 'inner' })
      )
    ),
    h(ScopeReader, { testId: 'standalone', explicit: clientD }),
    h(MissingProbe, { mode: 'query', testId: 'missing-query' }),
    h(MissingProbe, { mode: 'client', testId: 'missing-client' })
  );
}

render(h(App, null), document.getElementById('root'));
`
  );

  // --- Vue 3: M-CC-02 + M-CC-03 ---
  writeFileSync(
    join(sandbox, 'vue.html'),
    `<!doctype html><html><body><div id="plugin-root"></div><div id="provide-root"></div><script type="module" src="/vue-main.js"></script></body></html>`
  );
  writeFileSync(
    join(sandbox, 'vue-main.js'),
    `
import { createApp, defineComponent, h, ref } from 'vue';
import { createSyncClient } from '@stateref/sync';
import { SyncClientPlugin, provideSyncClient, useSyncClient, useSyncQuery } from '@stateref/connect-vue/sync';

const pluginClient = createSyncClient();
const clientA = createSyncClient();
const clientB = createSyncClient();
const clientC = createSyncClient();
const clientD = createSyncClient();

await clientA.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'outer-A' }), staleTime: Infinity, gcTime: Infinity });
await clientB.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'inner-B' }), staleTime: Infinity, gcTime: Infinity });
await clientC.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'override-C' }), staleTime: Infinity, gcTime: Infinity });
await clientD.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'standalone-D' }), staleTime: Infinity, gcTime: Infinity });

let reads = 0;
const PluginApp = defineComponent({
  setup() {
    const id = ref(1);
    const clientFromCtx = useSyncClient();
    const [account, q] = useSyncQuery(() => {
      const current = id.value;
      return {
        queryKey: ['account', current],
        queryFn: async () => { reads += 1; return { name: 'Vue-' + current + '-v' + reads }; },
        staleTime: Infinity,
        gcTime: Infinity,
      };
    });
    const name = account(d => d.data.name.value ?? d.status.value);
    const mutStatus = ref('idle');
    const runMutation = async () => {
      const handle = q.handle();
      if (!handle?.status.value.loaded) return;
      handle.ref.name.value = 'VueMut-' + id.value;
      const sub = handle.capture();
      const mut = clientFromCtx.mutation({ mutationFn: async input => ({ name: input.name }) });
      const res = await mut.run(
        { name: sub.value.name },
        { links: [{ query: handle, submission: sub, accept: { kind: 'response', select: r => r }, onReject: 'keep' }] }
      );
      mutStatus.value = res.kind;
    };
    return () => h('section', null, [
      h('p', { 'data-testid': 'main-name' }, name.value),
      h('p', { 'data-testid': 'main-same-client' }, String(clientFromCtx === pluginClient)),
      h('p', { 'data-testid': 'main-mut' }, mutStatus.value),
      h('button', { 'data-action': 'switch', onClick: () => { id.value = 2; } }, 'Switch'),
      h('button', { 'data-action': 'invalidate', onClick: () => q.invalidate() }, 'Invalidate'),
      h('button', { 'data-action': 'mutate', onClick: () => void runMutation() }, 'Mutate'),
    ]);
  },
});

createApp(PluginApp).use(SyncClientPlugin, { client: pluginClient }).mount('#plugin-root');

const ScopeReader = defineComponent({
  props: { testId: String, explicit: Object },
  setup(props) {
    const opts = { queryKey: ['scope', 1], queryFn: () => ({ name: 'unused' }), staleTime: Infinity, gcTime: Infinity };
    const [display] = props.explicit ? useSyncQuery(props.explicit, opts) : useSyncQuery(opts);
    const name = display(d => d.data.name.value ?? d.status.value);
    return () => h('p', { 'data-testid': props.testId }, name.value);
  },
});

const InnerScope = defineComponent({
  setup() {
    provideSyncClient(clientB);
    return () => h(ScopeReader, { testId: 'inner' });
  },
});

const OuterScope = defineComponent({
  setup() {
    provideSyncClient(clientA);
    return () => h('div', null, [
      h(ScopeReader, { testId: 'outer' }),
      h(ScopeReader, { testId: 'override', explicit: clientC }),
      h(InnerScope),
    ]);
  },
});

const MissingProbe = defineComponent({
  setup() {
    let queryErr = 'no-error';
    let clientErr = 'no-error';
    try { useSyncQuery({ queryKey: ['m'], queryFn: () => ({ name: 'x' }) }); } catch (e) { queryErr = e.message; }
    try { useSyncClient(); } catch (e) { clientErr = e.message; }
    return () => h('div', null, [
      h('p', { 'data-testid': 'missing-query' }, queryErr),
      h('p', { 'data-testid': 'missing-client' }, clientErr),
    ]);
  },
});

const ProvideApp = defineComponent({
  setup() {
    return () => h('div', null, [
      h(OuterScope),
      h(ScopeReader, { testId: 'standalone', explicit: clientD }),
      h(MissingProbe),
    ]);
  },
});

createApp(ProvideApp).mount('#provide-root');
`
  );

  // --- Lithent (base 1.27.1 AND concurrent 0.3.1): M-CC-02 + M-CC-03 ---
  const lithentHtml = `<!doctype html><html><head><link rel="icon" href="data:,"></head><body><div id="root"></div><script type="module" src="/lithent-main.js"></script></body></html>`;
  writeFileSync(join(sandbox, 'lithent.html'), lithentHtml);
  writeFileSync(
    join(sandbox, 'lithent-main.js'),
    `
import { h, mount, render } from 'lithent';
import { createSyncClient } from '@stateref/sync';
import { SyncClientProvider, createSyncQuery, useSyncClient } from '@stateref/connect-lithent/sync';

const mainClient = createSyncClient();
const clientA = createSyncClient();
const clientB = createSyncClient();
const clientC = createSyncClient();
const clientD = createSyncClient();

await clientA.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'outer-A' }), staleTime: Infinity, gcTime: Infinity });
await clientB.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'inner-B' }), staleTime: Infinity, gcTime: Infinity });
await clientC.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'override-C' }), staleTime: Infinity, gcTime: Infinity });
await clientD.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'standalone-D' }), staleTime: Infinity, gcTime: Infinity });

let reads = 0;
const Detail = mount((renew, props) => {
  const getClient = useSyncClient();
  const [account, q] = createSyncQuery(() => {
    const id = props.id ?? 1;
    return {
      queryKey: ['account', id],
      queryFn: async () => { reads += 1; return { name: 'Lithent-' + id + '-v' + reads }; },
      staleTime: Infinity,
      gcTime: Infinity,
    };
  });
  let mutStatus = 'idle';
  let sameClient = 'unchecked';
  const runMutation = async () => {
    const c = getClient();
    sameClient = String(c === mainClient);
    const handle = q.handle();
    if (!handle?.status.value.loaded) return;
    handle.ref.name.value = 'LithentMut-' + (props.id ?? 1);
    const sub = handle.capture();
    const mut = c.mutation({ mutationFn: async input => ({ name: input.name }) });
    const res = await mut.run(
      { name: sub.value.name },
      { links: [{ query: handle, submission: sub, accept: { kind: 'response', select: r => r }, onReject: 'keep' }] }
    );
    mutStatus = res.kind;
    renew();
  };
  return () => h('section', {},
    h('p', { 'data-testid': 'main-name' }, account.data.name.value ?? account.status.value),
    h('p', { 'data-testid': 'main-same-client' }, sameClient),
    h('p', { 'data-testid': 'main-mut' }, mutStatus),
    h('button', { 'data-action': 'invalidate', onClick: () => q.invalidate() }, 'Invalidate'),
    h('button', { 'data-action': 'mutate', onClick: () => void runMutation() }, 'Mutate')
  );
});

const Shell = mount(renew => {
  let id = 1;
  let visible = false;
  return () => h('div', {},
    h('button', { 'data-action': 'toggle', onClick: () => { visible = !visible; renew(); } }, 'Toggle'),
    h('button', { 'data-action': 'switch', onClick: () => { id = 2; renew(); } }, 'Switch'),
    visible ? h(Detail, { id }) : h('p', { 'data-testid': 'main-off' }, 'off')
  );
});

const ScopeReader = mount((_renew, props) => {
  const opts = { queryKey: ['scope', 1], queryFn: () => ({ name: 'unused' }), staleTime: Infinity, gcTime: Infinity };
  const [display] = props.explicit ? createSyncQuery(props.explicit, opts) : createSyncQuery(opts);
  return () => h('p', { 'data-testid': props.testId }, display.data.name.value ?? display.status.value);
});

let missingQueryErr = 'no-error';
let missingClientErr = 'no-error';
try {
  const tmp = document.createElement('div');
  const MissingQ = mount(() => { createSyncQuery({ queryKey: ['m'], queryFn: () => ({ name: 'x' }) }); return () => h('p', {}, 'x'); });
  render(h(MissingQ, {}), tmp);
} catch (e) { missingQueryErr = e.message; }
try {
  const tmp = document.createElement('div');
  const MissingC = mount(() => { useSyncClient(); return () => h('p', {}, 'x'); });
  render(h(MissingC, {}), tmp);
} catch (e) { missingClientErr = e.message; }

const App = mount(() => () =>
  h('div', {},
    h(SyncClientProvider, { client: mainClient }, h(Shell, {})),
    h(SyncClientProvider, { client: clientA },
      h(ScopeReader, { testId: 'outer' }),
      h(ScopeReader, { testId: 'override', explicit: clientC }),
      h(SyncClientProvider, { client: clientB },
        h(ScopeReader, { testId: 'inner' })
      )
    ),
    h(ScopeReader, { testId: 'standalone', explicit: clientD }),
    h('p', { 'data-testid': 'missing-query' }, missingQueryErr),
    h('p', { 'data-testid': 'missing-client' }, missingClientErr)
  )
);

render(h(App, {}), document.getElementById('root'));
`
  );

  // =========================================================================
  // SSR entries for M-CC-04 (React, Preact, Vue, Lithent)
  // =========================================================================
  writeFileSync(
    join(sandbox, 'ssr-react-client.js'),
    `
import { StrictMode, createElement as h, useEffect, useState } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { createSyncClient } from '@stateref/sync';
import { SyncClientProvider, useSyncQuery } from '@stateref/connect-react/sync';

window.__BROWSER_READS__ = 0;
function SsrApp() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  const [account] = useSyncQuery({
    queryKey: ['ssr-account', 1],
    queryFn: async () => { window.__BROWSER_READS__ += 1; return { name: 'browser-refetched' }; },
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return h('div', { 'data-hydrated': String(hydrated) },
    h('p', { 'data-testid': 'ssr-name' }, account.data.name.value ?? account.status.value)
  );
}

const client = createSyncClient();
client.hydrate(window.__SNAPSHOT__);
hydrateRoot(
  document.getElementById('app'),
  h(StrictMode, null, h(SyncClientProvider, { client }, h(SsrApp)))
);
`
  );

  writeFileSync(
    join(sandbox, 'ssr-preact-client.js'),
    `
import { h, hydrate } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { createSyncClient } from '@stateref/sync';
import { SyncClientProvider, useSyncQuery } from '@stateref/connect-preact/sync';

window.__BROWSER_READS__ = 0;
function SsrApp() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  const [account] = useSyncQuery({
    queryKey: ['ssr-account', 1],
    queryFn: async () => { window.__BROWSER_READS__ += 1; return { name: 'browser-refetched' }; },
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return h('div', { 'data-hydrated': String(hydrated) },
    h('p', { 'data-testid': 'ssr-name' }, account.data.name.value ?? account.status.value)
  );
}

const client = createSyncClient();
client.hydrate(window.__SNAPSHOT__);
hydrate(h(SyncClientProvider, { client }, h(SsrApp, null)), document.getElementById('app'));
`
  );

  writeFileSync(
    join(sandbox, 'ssr-vue-client.js'),
    `
import { createSSRApp, defineComponent, h, onMounted, ref } from 'vue';
import { createSyncClient } from '@stateref/sync';
import { SyncClientPlugin, useSyncQuery } from '@stateref/connect-vue/sync';

window.__BROWSER_READS__ = 0;
const SsrApp = defineComponent({
  setup() {
    const hydrated = ref(false);
    onMounted(() => { hydrated.value = true; });
    const [account] = useSyncQuery({
      queryKey: ['ssr-account', 1],
      queryFn: async () => { window.__BROWSER_READS__ += 1; return { name: 'browser-refetched' }; },
      staleTime: Infinity,
      gcTime: Infinity,
    });
    const name = account(d => d.data.name.value ?? d.status.value);
    return () => h('div', { 'data-hydrated': String(hydrated.value) }, [
      h('p', { 'data-testid': 'ssr-name' }, name.value),
    ]);
  },
});

const client = createSyncClient();
client.hydrate(window.__SNAPSHOT__);
createSSRApp(SsrApp).use(SyncClientPlugin, { client }).mount('#app');
`
  );

  writeFileSync(
    join(sandbox, 'ssr-lithent-client.js'),
    `
import { h, mount, mountCallback } from 'lithent';
import { hydration } from 'lithent/ssr';
import { createSyncClient } from '@stateref/sync';
import { createSyncQuery, withSyncClient } from '@stateref/connect-lithent/sync';

window.__BROWSER_READS__ = 0;
const SsrApp = mount(renew => {
  let hydrated = false;
  mountCallback(() => {
    hydrated = true;
    queueMicrotask(renew);
  });
  const [account] = createSyncQuery({
    queryKey: ['ssr-account', 1],
    queryFn: async () => { window.__BROWSER_READS__ += 1; return { name: 'browser-refetched' }; },
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return () => h('div', { 'data-hydrated': String(hydrated) },
    h('p', { 'data-testid': 'ssr-name' }, account.data.name.value ?? account.status.value)
  );
});

const client = createSyncClient();
client.hydrate(window.__SNAPSHOT__);
hydration(withSyncClient(client, () => h(SsrApp, {})), document.getElementById('app'));
`
  );

  // =========================================================================
  // Server 1: Main Vite middleware server (React, Preact, Vue, Lithent CSR + SSR)
  // =========================================================================
  const mainVite = await createViteServer({
    configFile: false,
    root: sandbox,
    logLevel: 'error',
    define: {
      __VUE_OPTIONS_API__: 'true',
      __VUE_PROD_DEVTOOLS__: 'false',
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
    },
    optimizeDeps: {
      exclude: ['lithent', 'lithent/ssr'],
      esbuildOptions: {
        define: {
          __VUE_OPTIONS_API__: 'true',
          __VUE_PROD_DEVTOOLS__: 'false',
          __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
        },
      },
    },
    ssr: {
      noExternal: [
        '@stateref/connect-react',
        '@stateref/connect-preact',
        '@stateref/connect-vue',
        '@stateref/connect-lithent',
        '@stateref/sync',
        'state-ref',
      ],
    },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  });
  serversToClose.push(() => mainVite.close());

  writeFileSync(
    join(sandbox, 'ssr-server.js'),
    `
import React from 'react';
import { renderToString as renderReact } from 'react-dom/server';
import { h as preactH } from 'preact';
import { renderToString as renderPreact } from 'preact-render-to-string';
import { createSSRApp, defineComponent, h as vueH } from 'vue';
import { renderToString as renderVue } from '@vue/server-renderer';
import { h as lithentH, mount as lithentMount } from 'lithent';
import { renderToString as renderLithent } from 'lithent/ssr';
import { createSyncClient } from '@stateref/sync';
import { SyncClientProvider as ReactProvider, useSyncQuery as useReactQuery } from '@stateref/connect-react/sync';
import { SyncClientProvider as PreactProvider, useSyncQuery as usePreactQuery } from '@stateref/connect-preact/sync';
import { SyncClientPlugin as VuePlugin, useSyncQuery as useVueQuery } from '@stateref/connect-vue/sync';
import { createSyncQuery as createLithentQuery, withSyncClient as withLithentClient } from '@stateref/connect-lithent/sync';

export async function renderMainSsr(fw, reqId) {
  const client = createSyncClient({ ssr: true });
  await client.prefetch({
    queryKey: ['ssr-account', 1],
    queryFn: () => ({ name: 'Account-' + reqId }),
    staleTime: Infinity,
    gcTime: Infinity,
  });
  let serverReads = 0;
  const opts = {
    queryKey: ['ssr-account', 1],
    queryFn: () => { serverReads += 1; return { name: 'should-not-run' }; },
    staleTime: Infinity,
    gcTime: Infinity,
  };
  let html = '';
  if (fw === 'react') {
    const SsrApp = () => {
      const [account] = useReactQuery(opts);
      return React.createElement(
        'div',
        { 'data-hydrated': 'false' },
        React.createElement('p', { 'data-testid': 'ssr-name' }, account.data.name.value ?? account.status.value)
      );
    };
    html = renderReact(
      React.createElement(React.StrictMode, null,
        React.createElement(ReactProvider, { client }, React.createElement(SsrApp))
      )
    );
  } else if (fw === 'preact') {
    const SsrApp = () => {
      const [account] = usePreactQuery(opts);
      return preactH('div', { 'data-hydrated': 'false' },
        preactH('p', { 'data-testid': 'ssr-name' }, account.data.name.value ?? account.status.value)
      );
    };
    html = renderPreact(preactH(PreactProvider, { client }, preactH(SsrApp, null)));
  } else if (fw === 'vue') {
    const SsrApp = defineComponent({
      setup() {
        const [account] = useVueQuery(opts);
        const name = account(d => d.data.name.value ?? d.status.value);
        return () => vueH('div', { 'data-hydrated': 'false' }, [
          vueH('p', { 'data-testid': 'ssr-name' }, name.value),
        ]);
      },
    });
    const app = createSSRApp(SsrApp);
    app.use(VuePlugin, { client });
    html = await renderVue(app);
  } else if (fw === 'lithent') {
    const SsrApp = lithentMount(() => {
      const [account] = createLithentQuery(opts);
      return () => lithentH('div', { 'data-hydrated': 'false' },
        lithentH('p', { 'data-testid': 'ssr-name' }, account.data.name.value ?? account.status.value)
      );
    });
    html = renderLithent(withLithentClient(client, () => lithentH(SsrApp, {})));
  } else {
    throw new Error('unknown ssr target: ' + fw);
  }
  const snapshot = client.dehydrate();
  return { html, snapshot, serverReads };
}
`
  );

  const mainServer = createHttpServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (url.pathname.startsWith('/ssr/')) {
      (async () => {
        try {
          const fw = url.pathname.slice('/ssr/'.length);
          const reqId = url.searchParams.get('req') ?? 'A';
          const { renderMainSsr } = await mainVite.ssrLoadModule(
            '/ssr-server.js'
          );
          const { html, snapshot, serverReads } = await renderMainSsr(
            fw,
            reqId
          );
          assert.equal(serverReads, 0, `${fw} SSR must perform 0 READs`);
          const pageHtml = `<!doctype html><html><head><link rel="icon" href="data:,"></head><body><div id="app">${html}</div><script>window.__SNAPSHOT__=${JSON.stringify(
            snapshot
          ).replace(
            /</g,
            '\\u003c'
          )};</script><script type="module" src="/ssr-${fw}-client.js"></script></body></html>`;
          res.setHeader('content-type', 'text/html; charset=utf-8');
          res.end(pageHtml);
        } catch (err) {
          res.statusCode = 500;
          res.end(String(err?.stack ?? err));
        }
      })();
      return;
    }

    mainVite.middlewares(req, res, async () => {
      const file = join(sandbox, url.pathname.replace(/^\//, ''));
      if (
        existsSync(file) &&
        statSync(file).isFile() &&
        file.endsWith('.html')
      ) {
        const html = await import('node:fs/promises').then(fs =>
          fs.readFile(file, 'utf8')
        );
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end(html);
        return;
      }
      res.statusCode = 404;
      res.end('not found');
    });
  });
  const mainOrigin = await listenHttp(mainServer);
  serversToClose.push(() => closeHttp(mainServer));

  // =========================================================================
  // Server 2: Lithent concurrent (lithent-concurrent@0.3.1) Vite server
  // =========================================================================
  const concurrentVite = await createViteServer({
    configFile: false,
    root: sandbox,
    logLevel: 'error',
    resolve: {
      alias: [{ find: /^lithent$/, replacement: 'lithent-concurrent' }],
    },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  });
  serversToClose.push(() => concurrentVite.close());
  const concurrentServer = createHttpServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    concurrentVite.middlewares(req, res, async () => {
      if (url.pathname === '/lithent.html') {
        const html = await import('node:fs/promises').then(fs =>
          fs.readFile(join(sandbox, 'lithent.html'), 'utf8')
        );
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end(html);
        return;
      }
      res.statusCode = 404;
      res.end('not found');
    });
  });
  const concurrentOrigin = await listenHttp(concurrentServer);
  serversToClose.push(() => closeHttp(concurrentServer));

  // =========================================================================
  // Server 3: Solid (vite-plugin-solid CSR + SSR hydration)
  // =========================================================================
  const solidDir = join(sandbox, 'solid');
  mkdirSync(solidDir, { recursive: true });
  linkPackages(solidDir);

  writeFileSync(
    join(solidDir, 'index.html'),
    `<!doctype html><html><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>`
  );
  writeFileSync(
    join(solidDir, 'main.tsx'),
    `
import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import { createSyncClient } from '@stateref/sync';
import { SyncClientProvider, createSyncQuery, useSyncClient } from '@stateref/connect-solid/sync';

const mainClient = createSyncClient();
const clientA = createSyncClient();
const clientB = createSyncClient();
const clientC = createSyncClient();
const clientD = createSyncClient();

await clientA.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'outer-A' }), staleTime: Infinity, gcTime: Infinity });
await clientB.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'inner-B' }), staleTime: Infinity, gcTime: Infinity });
await clientC.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'override-C' }), staleTime: Infinity, gcTime: Infinity });
await clientD.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'standalone-D' }), staleTime: Infinity, gcTime: Infinity });

let reads = 0;
function MainPanel(props: { id: () => number }) {
  const clientFromCtx = useSyncClient();
  const [account, q] = createSyncQuery(() => {
    const id = props.id();
    return {
      queryKey: ['account', id],
      queryFn: async () => { reads += 1; return { name: 'Solid-' + id + '-v' + reads }; },
      staleTime: Infinity,
      gcTime: Infinity,
    };
  });
  const name = account(d => d.data.name.value ?? d.status.value);
  const [mutStatus, setMutStatus] = createSignal('idle');
  const runMutation = async () => {
    const handle = q.handle();
    if (!handle?.status.value.loaded) return;
    handle.ref.name.value = 'SolidMut-' + props.id();
    const sub = handle.capture();
    const mut = clientFromCtx.mutation({ mutationFn: async (input: { name: string }) => ({ name: input.name }) });
    const res = await mut.run(
      { name: sub.value.name },
      { links: [{ query: handle, submission: sub, accept: { kind: 'response', select: r => r }, onReject: 'keep' }] }
    );
    setMutStatus(res.kind);
  };
  return (
    <section>
      <p data-testid="main-name">{name()}</p>
      <p data-testid="main-same-client">{String(clientFromCtx === mainClient)}</p>
      <p data-testid="main-mut">{mutStatus()}</p>
      <button data-action="invalidate" onClick={() => q.invalidate()}>Invalidate</button>
      <button data-action="mutate" onClick={() => void runMutation()}>Mutate</button>
    </section>
  );
}

function ScopeReader(props: { testId: string; explicit?: typeof clientA }) {
  const opts = { queryKey: ['scope', 1], queryFn: () => ({ name: 'unused' }), staleTime: Infinity, gcTime: Infinity };
  const [display] = props.explicit ? createSyncQuery(props.explicit, opts) : createSyncQuery(opts);
  const name = display(d => d.data.name.value ?? d.status.value);
  return <p data-testid={props.testId}>{name()}</p>;
}

function MissingProbe(props: { mode: 'query' | 'client'; testId: string }) {
  let message = 'no-error';
  try {
    if (props.mode === 'query') createSyncQuery({ queryKey: ['m'], queryFn: () => ({ name: 'x' }) });
    else useSyncClient();
  } catch (e) {
    message = (e as Error).message;
  }
  return <p data-testid={props.testId}>{message}</p>;
}

function App() {
  const [id, setId] = createSignal(1);
  return (
    <div>
      <SyncClientProvider client={mainClient}>
        <MainPanel id={id} />
        <button data-action="switch" onClick={() => setId(2)}>Switch</button>
      </SyncClientProvider>
      <SyncClientProvider client={clientA}>
        <ScopeReader testId="outer" />
        <ScopeReader testId="override" explicit={clientC} />
        <SyncClientProvider client={clientB}>
          <ScopeReader testId="inner" />
        </SyncClientProvider>
      </SyncClientProvider>
      <ScopeReader testId="standalone" explicit={clientD} />
      <MissingProbe mode="query" testId="missing-query" />
      <MissingProbe mode="client" testId="missing-client" />
    </div>
  );
}

render(() => <App />, document.getElementById('root')!);
`
  );

  writeFileSync(
    join(solidDir, 'ssr-app.tsx'),
    `
import { createSignal, onMount } from 'solid-js';
import type { SyncClient } from '@stateref/sync';
import { SyncClientProvider, createSyncQuery } from '@stateref/connect-solid/sync';

export function SolidSsrRoot(props: { client: SyncClient; onRead?: () => void }) {
  function Inner() {
    const [hydrated, setHydrated] = createSignal(false);
    onMount(() => setHydrated(true));
    const [account] = createSyncQuery({
      queryKey: ['ssr-account', 1],
      queryFn: async () => {
        props.onRead?.();
        return { name: 'browser-refetched' };
      },
      staleTime: Infinity,
      gcTime: Infinity,
    });
    const name = account(d => d.data.name.value ?? d.status.value);
    return (
      <div data-hydrated={String(hydrated())}>
        <p data-testid="ssr-name">{name()}</p>
      </div>
    );
  }
  return (
    <SyncClientProvider client={props.client}>
      <Inner />
    </SyncClientProvider>
  );
}
`
  );
  writeFileSync(
    join(solidDir, 'ssr-entry-server.tsx'),
    `
import { generateHydrationScript, renderToString } from 'solid-js/web';
import { createSyncClient } from '@stateref/sync';
import { SolidSsrRoot } from './ssr-app';

export async function renderSolidSsr(reqId: string) {
  const client = createSyncClient({ ssr: true });
  await client.prefetch({
    queryKey: ['ssr-account', 1],
    queryFn: () => ({ name: 'Account-' + reqId }),
    staleTime: Infinity,
    gcTime: Infinity,
  });
  let serverReads = 0;
  const html = renderToString(() => (
    <SolidSsrRoot client={client} onRead={() => { serverReads += 1; }} />
  ));
  const hydrationScript = generateHydrationScript();
  const snapshot = client.dehydrate();
  return { html, hydrationScript, snapshot, serverReads };
}
`
  );
  writeFileSync(
    join(solidDir, 'ssr-entry-client.tsx'),
    `
import { hydrate } from 'solid-js/web';
import { createSyncClient } from '@stateref/sync';
import { SolidSsrRoot } from './ssr-app';

(window as any).__BROWSER_READS__ = 0;
const client = createSyncClient();
client.hydrate((window as any).__SNAPSHOT__);
hydrate(
  () => <SolidSsrRoot client={client} onRead={() => { (window as any).__BROWSER_READS__ += 1; }} />,
  document.getElementById('app')!
);
`
  );

  const solidPluginMod = await import(
    pathToFileURL(
      join(
        root,
        'packages/connect-solid/node_modules/vite-plugin-solid/dist/esm/index.mjs'
      )
    ).href
  );
  const solidPlugin = solidPluginMod.default;
  const solidClientVite = await createViteServer({
    configFile: false,
    root: solidDir,
    logLevel: 'error',
    plugins: [solidPlugin({ hot: false, solid: { hydratable: true } })],
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  });
  serversToClose.push(() => solidClientVite.close());
  const solidSsrVite = await createViteServer({
    configFile: false,
    root: solidDir,
    logLevel: 'error',
    plugins: [
      solidPlugin({ hot: false, ssr: true, solid: { hydratable: true } }),
    ],
    ssr: { noExternal: ['solid-js', '@stateref/connect-solid'] },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  });
  serversToClose.push(() => solidSsrVite.close());

  const solidServer = createHttpServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (url.pathname === '/ssr') {
      (async () => {
        try {
          const reqId = url.searchParams.get('req') ?? 'A';
          const { renderSolidSsr } = await solidSsrVite.ssrLoadModule(
            '/ssr-entry-server.tsx'
          );
          const { html, hydrationScript, snapshot, serverReads } =
            await renderSolidSsr(reqId);
          assert.equal(serverReads, 0, 'Solid SSR must perform 0 READs');
          const pageHtml = `<!doctype html><html><head><link rel="icon" href="data:,">${hydrationScript}</head><body><div id="app">${html}</div><script>window.__SNAPSHOT__=${JSON.stringify(
            snapshot
          ).replace(
            /</g,
            '\\u003c'
          )};</script><script type="module" src="/ssr-entry-client.tsx"></script></body></html>`;
          res.setHeader('content-type', 'text/html; charset=utf-8');
          res.end(pageHtml);
        } catch (err) {
          res.statusCode = 500;
          res.end(String(err?.stack ?? err));
        }
      })();
      return;
    }
    solidClientVite.middlewares(req, res, async () => {
      if (url.pathname === '/' || url.pathname === '/index.html') {
        const html = await import('node:fs/promises').then(fs =>
          fs.readFile(join(solidDir, 'index.html'), 'utf8')
        );
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end(html);
        return;
      }
      res.statusCode = 404;
      res.end('not found');
    });
  });
  const solidOrigin = await listenHttp(solidServer);
  serversToClose.push(() => closeHttp(solidServer));

  // =========================================================================
  // Server 4: Svelte 5 (@sveltejs/vite-plugin-svelte CSR + SSR hydration)
  // =========================================================================
  const svelteDir = join(sandbox, 'svelte');
  mkdirSync(svelteDir, { recursive: true });
  linkPackages(svelteDir);

  writeFileSync(
    join(svelteDir, 'index.html'),
    `<!doctype html><html><body><div id="root"></div><script type="module" src="/main.ts"></script></body></html>`
  );
  writeFileSync(
    join(svelteDir, 'Provider.svelte'),
    `<script lang="ts">
  import type { SyncClient } from '@stateref/sync';
  import { setSyncClient } from '@stateref/connect-svelte/sync';
  export let client: SyncClient;
  setSyncClient(client);
</script>
<slot />`
  );
  writeFileSync(
    join(svelteDir, 'MainPanel.svelte'),
    `<script lang="ts">
  import { writable } from 'svelte/store';
  import type { SyncClient } from '@stateref/sync';
  import { createSyncQuery, getSyncClient } from '@stateref/connect-svelte/sync';

  export let expectedClient: SyncClient;
  const clientFromCtx = getSyncClient();
  let reads = 0;
  let currentId = 1;
  const makeOpts = (id: number) => ({
    queryKey: ['account', id],
    queryFn: async () => { reads += 1; return { name: 'Svelte-' + id + '-v' + reads }; },
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const options = writable(makeOpts(1));
  const [account, q] = createSyncQuery(options);
  const name = account(d => d.data.name.value ?? d.status.value);
  let mutStatus = 'idle';
  const sameClient = String(clientFromCtx.observe === expectedClient.observe);

  function switchId() {
    currentId = 2;
    options.set(makeOpts(2));
  }
  async function runMutation() {
    const handle = q.handle();
    if (!handle?.status.value.loaded) return;
    handle.ref.name.value = 'SvelteMut-' + currentId;
    const sub = handle.capture();
    const mut = clientFromCtx.mutation({ mutationFn: async (input: { name: string }) => ({ name: input.name }) });
    const res = await mut.run(
      { name: sub.value.name },
      { links: [{ query: handle, submission: sub, accept: { kind: 'response', select: r => r }, onReject: 'keep' }] }
    );
    mutStatus = res.kind;
  }
</script>
<section>
  <p data-testid="main-name">{$name}</p>
  <p data-testid="main-same-client">{sameClient}</p>
  <p data-testid="main-mut">{mutStatus}</p>
  <button data-action="switch" on:click={switchId}>Switch</button>
  <button data-action="invalidate" on:click={() => q.invalidate()}>Invalidate</button>
  <button data-action="mutate" on:click={() => void runMutation()}>Mutate</button>
</section>`
  );
  writeFileSync(
    join(svelteDir, 'ScopeReader.svelte'),
    `<script lang="ts">
  import type { SyncClient } from '@stateref/sync';
  import { createSyncQuery } from '@stateref/connect-svelte/sync';
  export let testId: string;
  export let explicit: SyncClient | undefined = undefined;
  const opts = { queryKey: ['scope', 1], queryFn: () => ({ name: 'unused' }), staleTime: Infinity, gcTime: Infinity };
  const [display] = explicit ? createSyncQuery(explicit, opts) : createSyncQuery(opts);
  const name = display(d => d.data.name.value ?? d.status.value);
</script>
<p data-testid={testId}>{$name}</p>`
  );
  writeFileSync(
    join(svelteDir, 'MissingProbe.svelte'),
    `<script lang="ts">
  import { createSyncQuery, getSyncClient } from '@stateref/connect-svelte/sync';
  let queryErr = 'no-error';
  let clientErr = 'no-error';
  try { createSyncQuery({ queryKey: ['m'], queryFn: () => ({ name: 'x' }) }); } catch (e) { queryErr = (e as Error).message; }
  try { getSyncClient(); } catch (e) { clientErr = (e as Error).message; }
</script>
<p data-testid="missing-query">{queryErr}</p>
<p data-testid="missing-client">{clientErr}</p>`
  );
  writeFileSync(
    join(svelteDir, 'App.svelte'),
    `<script lang="ts">
  import type { SyncClient } from '@stateref/sync';
  import Provider from './Provider.svelte';
  import MainPanel from './MainPanel.svelte';
  import ScopeReader from './ScopeReader.svelte';
  import MissingProbe from './MissingProbe.svelte';
  export let mainClient: SyncClient;
  export let clientA: SyncClient;
  export let clientB: SyncClient;
  export let clientC: SyncClient;
  export let clientD: SyncClient;
</script>
<Provider client={mainClient}>
  <MainPanel expectedClient={mainClient} />
</Provider>
<Provider client={clientA}>
  <ScopeReader testId="outer" />
  <ScopeReader testId="override" explicit={clientC} />
  <Provider client={clientB}>
    <ScopeReader testId="inner" />
  </Provider>
</Provider>
<ScopeReader testId="standalone" explicit={clientD} />
<MissingProbe />`
  );
  writeFileSync(
    join(svelteDir, 'main.ts'),
    `
import { mount } from 'svelte';
import { createSyncClient } from '@stateref/sync';
import App from './App.svelte';

const mainClient = createSyncClient();
const clientA = createSyncClient();
const clientB = createSyncClient();
const clientC = createSyncClient();
const clientD = createSyncClient();

await clientA.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'outer-A' }), staleTime: Infinity, gcTime: Infinity });
await clientB.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'inner-B' }), staleTime: Infinity, gcTime: Infinity });
await clientC.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'override-C' }), staleTime: Infinity, gcTime: Infinity });
await clientD.prefetch({ queryKey: ['scope', 1], queryFn: () => ({ name: 'standalone-D' }), staleTime: Infinity, gcTime: Infinity });

mount(App, {
  target: document.getElementById('root')!,
  props: { mainClient, clientA, clientB, clientC, clientD },
});
`
  );
  writeFileSync(
    join(svelteDir, 'SsrChild.svelte'),
    `<script lang="ts">
  import { onMount } from 'svelte';
  import { createSyncQuery } from '@stateref/connect-svelte/sync';
  export let onRead: (() => void) | undefined = undefined;
  let hydrated = false;
  onMount(() => { hydrated = true; });
  const [account] = createSyncQuery({
    queryKey: ['ssr-account', 1],
    queryFn: async () => { onRead?.(); return { name: 'browser-refetched' }; },
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const name = account(d => d.data.name.value ?? d.status.value);
</script>
<div data-hydrated={String(hydrated)}>
  <p data-testid="ssr-name">{$name}</p>
</div>`
  );
  writeFileSync(
    join(svelteDir, 'SsrRoot.svelte'),
    `<script lang="ts">
  import type { SyncClient } from '@stateref/sync';
  import { setSyncClient } from '@stateref/connect-svelte/sync';
  import SsrChild from './SsrChild.svelte';
  export let client: SyncClient;
  export let onRead: (() => void) | undefined = undefined;
  setSyncClient(client);
</script>
<SsrChild {onRead} />`
  );
  writeFileSync(
    join(svelteDir, 'ssr-entry-server.ts'),
    `
import { render } from 'svelte/server';
import { createSyncClient } from '@stateref/sync';
import SsrRoot from './SsrRoot.svelte';

export async function renderSvelteSsr(reqId: string) {
  const client = createSyncClient({ ssr: true });
  await client.prefetch({
    queryKey: ['ssr-account', 1],
    queryFn: () => ({ name: 'Account-' + reqId }),
    staleTime: Infinity,
    gcTime: Infinity,
  });
  let serverReads = 0;
  const rendered = render(SsrRoot, {
    props: { client, onRead: () => { serverReads += 1; } },
  });
  const snapshot = client.dehydrate();
  return { html: rendered.body, snapshot, serverReads };
}
`
  );
  writeFileSync(
    join(svelteDir, 'ssr-entry-client.ts'),
    `
import { hydrate } from 'svelte';
import { createSyncClient } from '@stateref/sync';
import SsrRoot from './SsrRoot.svelte';

(window as any).__BROWSER_READS__ = 0;
const client = createSyncClient();
client.hydrate((window as any).__SNAPSHOT__);
hydrate(SsrRoot, {
  target: document.getElementById('app')!,
  props: { client, onRead: () => { (window as any).__BROWSER_READS__ += 1; } },
});
`
  );

  const sveltePluginMod = await import(
    pathToFileURL(
      join(
        root,
        'packages/connect-svelte/node_modules/@sveltejs/vite-plugin-svelte/src/index.js'
      )
    ).href
  );
  const { svelte: sveltePlugin } = sveltePluginMod;
  const svelteVite = await createViteServer({
    configFile: false,
    root: svelteDir,
    logLevel: 'error',
    plugins: [
      sveltePlugin({
        hot: false,
        compilerOptions: { compatibility: { componentApi: 4 } },
      }),
    ],
    ssr: { noExternal: ['svelte', '@stateref/connect-svelte'] },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  });
  serversToClose.push(() => svelteVite.close());

  const svelteServer = createHttpServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (url.pathname === '/ssr') {
      (async () => {
        try {
          const reqId = url.searchParams.get('req') ?? 'A';
          const { renderSvelteSsr } = await svelteVite.ssrLoadModule(
            '/ssr-entry-server.ts'
          );
          const { html, snapshot, serverReads } = await renderSvelteSsr(reqId);
          assert.equal(serverReads, 0, 'Svelte SSR must perform 0 READs');
          const pageHtml = `<!doctype html><html><body><div id="app">${html}</div><script>window.__SNAPSHOT__=${JSON.stringify(
            snapshot
          ).replace(
            /</g,
            '\\u003c'
          )};</script><script type="module" src="/ssr-entry-client.ts"></script></body></html>`;
          res.setHeader('content-type', 'text/html; charset=utf-8');
          res.end(pageHtml);
        } catch (err) {
          res.statusCode = 500;
          res.end(String(err?.stack ?? err));
        }
      })();
      return;
    }
    svelteVite.middlewares(req, res, async () => {
      if (url.pathname === '/' || url.pathname === '/index.html') {
        const html = await import('node:fs/promises').then(fs =>
          fs.readFile(join(svelteDir, 'index.html'), 'utf8')
        );
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end(html);
        return;
      }
      res.statusCode = 404;
      res.end('not found');
    });
  });
  const svelteOrigin = await listenHttp(svelteServer);
  serversToClose.push(() => closeHttp(svelteServer));

  // =========================================================================
  // Server 5: Static server for built stateRefDocs/dist (M-CC-05 browser smoke)
  // =========================================================================
  const docsDist = join(root, 'stateRefDocs/dist');
  assert.ok(
    existsSync(join(docsDist, 'index.html')),
    'stateRefDocs/dist is missing. Run `pnpm build:docs` first.'
  );
  const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.json': 'application/json; charset=utf-8',
  };
  const docsServer = createHttpServer((req, res) => {
    const pathname = decodeURIComponent(
      new URL(req.url ?? '/', 'http://127.0.0.1').pathname
    );
    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    const stripped = pathname.replace(/^\/state-ref\/?/, '');
    const rel =
      stripped === '' || stripped === '/'
        ? 'index.html'
        : stripped.replace(/^\//, '');
    const file = join(docsDist, rel);
    if (!existsSync(file) || !statSync(file).isFile()) {
      res.statusCode = 404;
      res.end('not found');
      return;
    }
    res.setHeader(
      'content-type',
      MIME[extname(file)] ?? 'application/octet-stream'
    );
    createReadStream(file).pipe(res);
  });
  const docsOrigin = await listenHttp(docsServer);
  serversToClose.push(() => closeHttp(docsServer));

  // =========================================================================
  // Launch real Chromium and execute M-CC-01..M-CC-05 E2E scenarios
  // =========================================================================
  console.log(
    `\nRunning real-browser SyncClient Context E2E (${
      executablePath ?? 'playwright bundled chromium'
    })...\n`
  );
  browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    args: ['--no-sandbox'],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });

  // --- M-CC-01 & M-CC-03: React (StrictMode dev) ---
  {
    const trap = attachNoiseTrap(page);
    await page.goto(`${mainOrigin}/react.html`);
    await expect(page.getByTestId('main-name')).toHaveText('Alpha-1-v1');
    await expect(page.getByTestId('main-reads')).toHaveText('1');
    await expect(page.getByTestId('main-aborts')).toHaveText('0');
    await expect(page.getByTestId('main-same-client')).toHaveText('true');
    // M-CC-03 nested + override + standalone
    await expect(page.getByTestId('outer')).toHaveText('outer-A');
    await expect(page.getByTestId('inner')).toHaveText('inner-B');
    await expect(page.getByTestId('override')).toHaveText('override-C');
    await expect(page.getByTestId('standalone')).toHaveText('standalone-D');
    // Invalidate, mutate via useSyncClient(), switch key
    await page.click('[data-action="invalidate"]');
    await expect(page.getByTestId('main-name')).toHaveText('Alpha-1-v2');
    await page.click('[data-action="mutate"]');
    await expect(page.getByTestId('main-mut')).toHaveText('success');
    await expect(page.getByTestId('main-name')).toHaveText('Mutated-1');
    await page.click('[data-action="switch"]');
    await expect(page.getByTestId('main-name')).toHaveText('Alpha-2-v3');
    // Verify zero console noise before intentionally triggering ErrorBoundary missing-provider checks
    assert.deepEqual(trap.noise, [], 'React StrictMode noise detected');
    trap.detach();

    await page.click('[data-action="trigger-missing"]');
    await expect(page.getByTestId('missing-query')).toContainText(
      '<SyncClientProvider client={client}>'
    );
    await expect(page.getByTestId('missing-client')).toContainText(
      '<SyncClientProvider client={client}>'
    );
    record(
      'M-CC-01 + M-CC-03 [React 19 StrictMode dev]: 1-arg query, StrictMode READ=1/abort=0, useSyncClient mutation, nested/override/standalone, missing-provider error, 0 warnings'
    );
  }

  // --- M-CC-01 & M-CC-03: Preact ---
  {
    const trap = attachNoiseTrap(page);
    await page.goto(`${mainOrigin}/preact.html`);
    await expect(page.getByTestId('main-name')).toHaveText('Preact-1-v1');
    await expect(page.getByTestId('main-same-client')).toHaveText('true');
    await expect(page.getByTestId('outer')).toHaveText('outer-A');
    await expect(page.getByTestId('inner')).toHaveText('inner-B');
    await expect(page.getByTestId('override')).toHaveText('override-C');
    await expect(page.getByTestId('standalone')).toHaveText('standalone-D');
    await expect(page.getByTestId('missing-query')).toContainText(
      '<SyncClientProvider client={client}>'
    );
    await expect(page.getByTestId('missing-client')).toContainText(
      '<SyncClientProvider client={client}>'
    );
    await page.click('[data-action="invalidate"]');
    await expect(page.getByTestId('main-name')).toHaveText('Preact-1-v2');
    await page.click('[data-action="mutate"]');
    await expect(page.getByTestId('main-mut')).toHaveText('success');
    await expect(page.getByTestId('main-name')).toHaveText('PreactMut-1');
    await page.click('[data-action="switch"]');
    await expect(page.getByTestId('main-name')).toHaveText('Preact-2-v3');
    assert.deepEqual(trap.noise, [], 'Preact console noise detected');
    trap.detach();
    record(
      'M-CC-01 + M-CC-03 [Preact 10]: Provider, 1-arg query, useSyncClient mutation, nested/override/standalone, missing-provider error, 0 warnings'
    );
  }

  // --- M-CC-02 & M-CC-03: Vue 3 (SyncClientPlugin + provideSyncClient) ---
  {
    const trap = attachNoiseTrap(page);
    await page.goto(`${mainOrigin}/vue.html`);
    await expect(page.getByTestId('main-name')).toHaveText('Vue-1-v1');
    await expect(page.getByTestId('main-same-client')).toHaveText('true');
    await expect(page.getByTestId('outer')).toHaveText('outer-A');
    await expect(page.getByTestId('inner')).toHaveText('inner-B');
    await expect(page.getByTestId('override')).toHaveText('override-C');
    await expect(page.getByTestId('standalone')).toHaveText('standalone-D');
    await expect(page.getByTestId('missing-query')).toContainText(
      'provideSyncClient(client)'
    );
    await expect(page.getByTestId('missing-client')).toContainText(
      'SyncClientPlugin'
    );
    await page.click('[data-action="invalidate"]');
    await expect(page.getByTestId('main-name')).toHaveText('Vue-1-v2');
    await page.click('[data-action="mutate"]');
    await expect(page.getByTestId('main-mut')).toHaveText('success');
    await expect(page.getByTestId('main-name')).toHaveText('VueMut-1');
    await page.click('[data-action="switch"]');
    await expect(page.getByTestId('main-name')).toHaveText('Vue-2-v3');
    // Vue warns on intentional missing inject() inside MissingProbe only — verify no other errors
    const unexpected = trap.noise.filter(
      line =>
        !line.includes(
          'injection "Symbol(@stateref/connect-vue/sync-client)" not found'
        )
    );
    assert.deepEqual(
      unexpected,
      [],
      `Vue unexpected noise: ${unexpected.join('\n')}`
    );
    trap.detach();
    record(
      'M-CC-02 + M-CC-03 [Vue 3]: SyncClientPlugin + provideSyncClient, getter key switch, useSyncClient mutation, nested/override/standalone'
    );
  }

  // --- M-CC-02 & M-CC-03: Solid 1.9 ---
  {
    const trap = attachNoiseTrap(page);
    await page.goto(`${solidOrigin}/`);
    await expect(page.getByTestId('main-name')).toHaveText('Solid-1-v1');
    await expect(page.getByTestId('main-same-client')).toHaveText('true');
    await expect(page.getByTestId('outer')).toHaveText('outer-A');
    await expect(page.getByTestId('inner')).toHaveText('inner-B');
    await expect(page.getByTestId('override')).toHaveText('override-C');
    await expect(page.getByTestId('standalone')).toHaveText('standalone-D');
    await expect(page.getByTestId('missing-query')).toContainText(
      '<SyncClientProvider client={client}>'
    );
    await expect(page.getByTestId('missing-client')).toContainText(
      '<SyncClientProvider client={client}>'
    );
    await page.click('[data-action="invalidate"]');
    await expect(page.getByTestId('main-name')).toHaveText('Solid-1-v2');
    await page.click('[data-action="mutate"]');
    await expect(page.getByTestId('main-mut')).toHaveText('success');
    await expect(page.getByTestId('main-name')).toHaveText('SolidMut-1');
    await page.click('[data-action="switch"]');
    await expect(page.getByTestId('main-name')).toHaveText('Solid-2-v3');
    assert.deepEqual(trap.noise, [], 'Solid console noise detected');
    trap.detach();
    record(
      'M-CC-02 + M-CC-03 [Solid 1.9]: SyncClientProvider, accessor signal key switch, useSyncClient mutation, nested/override/standalone, 0 warnings'
    );
  }

  // --- M-CC-02 & M-CC-03: Svelte 5 ---
  {
    const trap = attachNoiseTrap(page);
    await page.goto(`${svelteOrigin}/`);
    await expect(page.getByTestId('main-name')).toHaveText('Svelte-1-v1');
    await expect(page.getByTestId('main-same-client')).toHaveText('true');
    await expect(page.getByTestId('outer')).toHaveText('outer-A');
    await expect(page.getByTestId('inner')).toHaveText('inner-B');
    await expect(page.getByTestId('override')).toHaveText('override-C');
    await expect(page.getByTestId('standalone')).toHaveText('standalone-D');
    await expect(page.getByTestId('missing-query')).toContainText(
      'setSyncClient(client)'
    );
    await expect(page.getByTestId('missing-client')).toContainText(
      'setSyncClient(client)'
    );
    await page.click('[data-action="invalidate"]');
    await expect(page.getByTestId('main-name')).toHaveText('Svelte-1-v2');
    await page.click('[data-action="mutate"]');
    await expect(page.getByTestId('main-mut')).toHaveText('success');
    await expect(page.getByTestId('main-name')).toHaveText('SvelteMut-1');
    await page.click('[data-action="switch"]');
    await expect(page.getByTestId('main-name')).toHaveText('Svelte-2-v3');
    assert.deepEqual(trap.noise, [], 'Svelte console noise detected');
    trap.detach();
    record(
      'M-CC-02 + M-CC-03 [Svelte 5]: setSyncClient, Readable store key switch, getSyncClient mutation, nested/override/standalone, 0 warnings'
    );
  }

  // --- M-CC-02 & M-CC-03: Lithent base (1.27.1) & concurrent (0.3.1) ---
  for (const [label, origin] of [
    ['Lithent base 1.27.1', mainOrigin],
    ['Lithent concurrent 0.3.1', concurrentOrigin],
  ]) {
    const trap = attachNoiseTrap(page);
    await page.goto(`${origin}/lithent.html`);
    await expect(page.getByTestId('main-off')).toHaveText('off');
    await expect(page.getByTestId('outer')).toHaveText('outer-A');
    await expect(page.getByTestId('inner')).toHaveText('inner-B');
    await expect(page.getByTestId('override')).toHaveText('override-C');
    await expect(page.getByTestId('standalone')).toHaveText('standalone-D');
    await expect(page.getByTestId('missing-query')).toContainText(
      '<SyncClientProvider client={client}>'
    );
    await expect(page.getByTestId('missing-client')).toContainText(
      '<SyncClientProvider client={client}>'
    );
    // Dynamically mount child under SyncClientProvider
    await page.click('[data-action="toggle"]');
    await expect(page.getByTestId('main-name')).toHaveText('Lithent-1-v1');
    await page.click('[data-action="invalidate"]');
    await expect(page.getByTestId('main-name')).toHaveText('Lithent-1-v2');
    await page.click('[data-action="mutate"]');
    await expect(page.getByTestId('main-mut')).toHaveText('success');
    await expect(page.getByTestId('main-same-client')).toHaveText('true');
    await expect(page.getByTestId('main-name')).toHaveText('LithentMut-1');
    await page.click('[data-action="switch"]');
    await expect(page.getByTestId('main-name')).toHaveText('Lithent-2-v3');
    assert.deepEqual(trap.noise, [], `${label} console noise detected`);
    trap.detach();
    record(
      `M-CC-02 + M-CC-03 [${label}]: SyncClientProvider dynamic mount, key switch, useSyncClient handler mutation, nested/override/standalone, 0 warnings`
    );
  }

  // --- M-CC-04: SSR per-request isolation + real browser hydration (all 6 frameworks) ---
  const ssrTargets = [
    ['React', `${mainOrigin}/ssr/react`],
    ['Preact', `${mainOrigin}/ssr/preact`],
    ['Vue', `${mainOrigin}/ssr/vue`],
    ['Solid', `${solidOrigin}/ssr`],
    ['Svelte', `${svelteOrigin}/ssr`],
    ['Lithent', `${mainOrigin}/ssr/lithent`],
  ];
  for (const [fw, baseUrl] of ssrTargets) {
    // 1. Parallel raw HTTP fetches verify zero cross-request leakage in server HTML
    const [resA, resB] = await Promise.all([
      fetch(`${baseUrl}?req=A`),
      fetch(`${baseUrl}?req=B`),
    ]);
    const [htmlA, htmlB] = await Promise.all([resA.text(), resB.text()]);
    assert.equal(resA.status, 200, `${fw} SSR req=A HTTP status: ${htmlA}`);
    assert.equal(resB.status, 200, `${fw} SSR req=B HTTP status: ${htmlB}`);
    assert.ok(htmlA.includes('Account-A'), `${fw} SSR req=A missing Account-A`);
    assert.ok(!htmlA.includes('Account-B'), `${fw} SSR req=A leaked Account-B`);
    assert.ok(htmlB.includes('Account-B'), `${fw} SSR req=B missing Account-B`);
    assert.ok(!htmlB.includes('Account-A'), `${fw} SSR req=B leaked Account-A`);

    // 2. Real browser hydration for both requests with strict 0-error / 0-warning assertion
    for (const reqId of ['A', 'B']) {
      const trap = attachNoiseTrap(page);
      await page.goto(`${baseUrl}?req=${reqId}`);
      try {
        await expect(page.locator('[data-hydrated="true"]')).toBeVisible();
      } catch (err) {
        const inner = await page
          .locator('#app')
          .innerHTML()
          .catch(() => '');
        throw new Error(
          `${fw} req=${reqId} failed to hydrate; #app=${inner}; noise=${JSON.stringify(
            trap.noise
          )}`
        );
      }
      await expect(page.getByTestId('ssr-name')).toHaveText(`Account-${reqId}`);
      const browserReads = await page.evaluate(() => window.__BROWSER_READS__);
      assert.equal(
        browserReads,
        0,
        `${fw} req=${reqId} unexpectedly re-fetched after hydration`
      );
      assert.deepEqual(
        trap.noise,
        [],
        `${fw} req=${reqId} hydration warnings/errors: ${trap.noise.join('\n')}`
      );
      trap.detach();
    }
    record(
      `M-CC-04 [${fw} SSR + Hydration]: req=A/req=B isolated HTML, 0 server READs, 0 browser READs, 0 hydration warnings/errors`
    );
  }

  // --- M-CC-05: Real-browser smoke on built stateRefDocs/dist (all 14 EN/KO pages) ---
  {
    const docPages = [
      [
        '#/guide/sync-query',
        [
          'SyncClientProvider',
          'SyncClientPlugin',
          'setSyncClient',
          'withSyncClient',
        ],
      ],
      [
        '#/ko/guide/sync-query',
        [
          'SyncClientProvider',
          'SyncClientPlugin',
          'setSyncClient',
          'withSyncClient',
        ],
      ],
      ['#/guide/react', ['SyncClientProvider', 'useSyncClient']],
      ['#/ko/guide/react', ['SyncClientProvider', 'useSyncClient']],
      ['#/guide/preact', ['SyncClientProvider', 'useSyncClient']],
      ['#/ko/guide/preact', ['SyncClientProvider', 'useSyncClient']],
      [
        '#/guide/vue',
        ['SyncClientPlugin', 'provideSyncClient', 'useSyncClient'],
      ],
      [
        '#/ko/guide/vue',
        ['SyncClientPlugin', 'provideSyncClient', 'useSyncClient'],
      ],
      ['#/guide/solid', ['SyncClientProvider', 'useSyncClient']],
      ['#/ko/guide/solid', ['SyncClientProvider', 'useSyncClient']],
      ['#/guide/svelte', ['setSyncClient', 'getSyncClient']],
      ['#/ko/guide/svelte', ['setSyncClient', 'getSyncClient']],
      [
        '#/guide/lithent',
        ['SyncClientProvider', 'withSyncClient', 'useSyncClient'],
      ],
      [
        '#/ko/guide/lithent',
        ['SyncClientProvider', 'withSyncClient', 'useSyncClient'],
      ],
    ];
    const trap = attachNoiseTrap(page);
    await page.goto(`${docsOrigin}/state-ref/`);
    for (const [hash, expectedTokens] of docPages) {
      await page.goto(`${docsOrigin}/state-ref/${hash}`);
      await page.waitForFunction(
        tokens => {
          const text = document.body.textContent ?? '';
          return tokens.every(t => text.includes(t));
        },
        expectedTokens,
        { timeout: 5_000 }
      );
    }
    assert.deepEqual(
      trap.noise,
      [],
      `stateRefDocs browser errors: ${trap.noise.join('\n')}`
    );
    trap.detach();
    record(
      `M-CC-05 [stateRefDocs/dist browser smoke]: all ${docPages.length} EN/KO guide pages rendered with Context API examples and 0 console errors`
    );
  }

  console.log(`\nALL ${passed.length} REAL-BROWSER E2E SCENARIOS PASSED!\n`);
} finally {
  if (browser) await browser.close();
  for (const close of serversToClose.reverse()) {
    try {
      await close();
    } catch {
      // ignore cleanup error
    }
  }
  rmSync(sandbox, { recursive: true, force: true });
}
