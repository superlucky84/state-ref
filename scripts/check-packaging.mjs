// Published packaging: every declared entry must resolve for the consumer
// shapes we support, and the entries we deliberately do not support must fail
// with a clear error rather than a silently empty namespace.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  mkdirSync,
} from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const PACKAGES = [
  'state-ref',
  'connect-react',
  'connect-preact',
  'connect-vue',
  'connect-svelte',
  'connect-solid',
  'connect-lithent',
  'sync',
  'devtools',
];

// Every path a package advertises must exist in the built output.
for (const name of PACKAGES) {
  const dir = join(root, 'packages', name);
  const manifest = JSON.parse(
    await readFile(join(dir, 'package.json'), 'utf8')
  );
  const seen = [];
  const walk = (value, where) => {
    if (typeof value === 'string') {
      if (value.startsWith('./')) {
        assert.ok(
          existsSync(join(dir, value)),
          `${manifest.name}: ${where} -> ${value} is missing`
        );
        seen.push(value);
      }
    } else if (value && typeof value === 'object')
      for (const [key, sub] of Object.entries(value))
        walk(sub, `${where}.${key}`);
  };
  for (const key of ['main', 'module', 'types'])
    if (manifest[key]) walk(manifest[key], key);
  walk(manifest.exports, 'exports');
  assert.ok(seen.length > 0, `${manifest.name}: no entry paths declared`);
  if (name.startsWith('connect-')) {
    assert.equal(
      manifest.peerDependencies['@stateref/sync'],
      '^0.3.0 || ^0.4.0'
    );
    assert.equal(
      manifest.peerDependenciesMeta['@stateref/sync'].optional,
      true
    );
    for (const entry of [manifest.module, manifest.main].filter(Boolean)) {
      const bundle = await readFile(join(dir, entry), 'utf8');
      assert.ok(
        !bundle.includes('@stateref/sync'),
        `${manifest.name}: base entry imports sync`
      );
    }
    if (name === 'connect-svelte') {
      assert.ok(
        !manifest.exports['./runes/sync'],
        'Svelte sync is store API only'
      );
    }
    if (name === 'connect-lithent') {
      // A bundler checks every `namespace.member` read against the module's
      // exports, and webpack 5 fails the build on a missing one. Base lithent
      // is what the peer range admits, so each member must exist there; an
      // export only lithent-concurrent has must be read dynamically.
      const lithentExports = new Set(
        Object.keys(
          await import(
            pathToFileURL(join(dir, 'node_modules/lithent/dist/lithent.mjs'))
              .href
          )
        )
      );
      for (const entry of ['.', './sync']) {
        const file = manifest.exports[entry].import.default;
        const bundle = await readFile(join(dir, file), 'utf8');
        const spaces = [
          ...bundle.matchAll(/import \* as (\w+) from ["']lithent["']/g),
        ].map(match => match[1]);
        const members = spaces.flatMap(space =>
          [...bundle.matchAll(new RegExp(`\\b${space}\\.(\\w+)`, 'g'))].map(
            match => match[1]
          )
        );
        for (const [, names] of bundle.matchAll(
          /import \{([^}]*)\} from ["']lithent["']/g
        ))
          for (const name of names.split(','))
            members.push(name.trim().split(/\s+as\s+/)[0]);
        for (const member of members.filter(Boolean))
          assert.ok(
            lithentExports.has(member),
            `${manifest.name}: ${file} reads ${member}, which lithent does not export`
          );
      }
    }
  }
}

const sandbox = mkdtempSync(join(tmpdir(), 'stateref-packaging-'));
try {
  mkdirSync(join(sandbox, 'node_modules', '@stateref'), { recursive: true });
  symlinkSync(
    join(root, 'packages/state-ref'),
    join(sandbox, 'node_modules/state-ref')
  );
  for (const name of PACKAGES.filter(item => item !== 'state-ref'))
    symlinkSync(
      join(root, 'packages', name),
      join(
        sandbox,
        'node_modules/@stateref',
        name.replace(/^connect-/, 'connect-')
      )
    );
  for (const peer of [
    'react',
    'react-dom',
    'preact',
    'vue',
    'solid-js',
    'jsdom',
  ])
    if (existsSync(join(root, 'node_modules', peer)))
      symlinkSync(
        join(root, 'node_modules', peer),
        join(sandbox, 'node_modules', peer)
      );
  for (const [peer, fromPkg] of [
    ['react', 'packages/connect-react/node_modules/react'],
    ['react-dom', 'packages/connect-react/node_modules/react-dom'],
    ['svelte', 'packages/connect-svelte/node_modules/svelte'],
    ['lithent', 'packages/connect-lithent/node_modules/lithent'],
  ])
    if (!existsSync(join(sandbox, 'node_modules', peer)))
      symlinkSync(join(root, fromPkg), join(sandbox, 'node_modules', peer));
  writeFileSync(
    join(sandbox, 'package.json'),
    JSON.stringify({ name: 'sandbox', private: true, type: 'module' })
  );

  const SUPPORTED = [
    'state-ref',
    'state-ref/draft',
    'state-ref/batch',
    'state-ref/shared',
    'state-ref/eslint',
    '@stateref/connect-react',
    '@stateref/connect-preact',
    '@stateref/connect-vue',
    '@stateref/connect-svelte',
    '@stateref/connect-solid',
  ];
  // Deliberately ESM-only: a require must fail loudly, never resolve empty.
  const ESM_ONLY = [
    '@stateref/connect-lithent',
    'state-ref/plugin',
    'state-ref/devtools',
    '@stateref/sync',
    '@stateref/devtools',
    '@stateref/devtools/panel',
    '@stateref/devtools/auto',
    '@stateref/connect-react/sync',
    '@stateref/connect-preact/sync',
    '@stateref/connect-vue/sync',
    '@stateref/connect-solid/sync',
    '@stateref/connect-svelte/sync',
    '@stateref/connect-lithent/sync',
    // Svelte 5 only, and Svelte 5 is ESM only.
    '@stateref/connect-svelte/runes',
  ];

  const script = `
    const failures = [];
    for (const spec of ${JSON.stringify(SUPPORTED)}) {
      try {
        const loaded = require(spec);
        if (!loaded || Object.keys(loaded).length === 0)
          failures.push(spec + ': require resolved to an empty namespace');
      } catch (error) {
        failures.push(spec + ': require threw ' + (error.code || error.message));
      }
    }
    for (const spec of ${JSON.stringify(ESM_ONLY)}) {
      try {
        require(spec);
        failures.push(spec + ': require unexpectedly succeeded');
      } catch (error) {
        if (error.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED')
          failures.push(spec + ': expected ERR_PACKAGE_PATH_NOT_EXPORTED, got ' + error.code);
      }
    }
    if (failures.length) { console.error(failures.join('\\n')); process.exit(1); }
  `;
  writeFileSync(join(sandbox, 'require-check.cjs'), script);
  execFileSync(process.execPath, [join(sandbox, 'require-check.cjs')], {
    stdio: 'inherit',
  });

  const esm = `
    import { create } from 'state-ref';
    import { createDraft } from 'state-ref/draft';
    import { batch } from 'state-ref/batch';
    import { provideShared } from 'state-ref/shared';
    import { createSyncClient } from '@stateref/sync';
    import { createElement } from 'react';
    import { renderToString as renderReactToString } from 'react-dom/server';
    import { h as lithentH, mount as lithentMount } from 'lithent';
    import { renderToString as renderLithentToString } from 'lithent/ssr';
    import {
      SyncClientProvider as ReactSyncProvider,
      useSyncClient as useReactSyncClient,
      useSyncQuery as useReactQuery,
    } from '@stateref/connect-react/sync';
    import {
      SyncClientProvider as PreactSyncProvider,
      useSyncClient as usePreactSyncClient,
      useSyncQuery as usePreactQuery,
    } from '@stateref/connect-preact/sync';
    import {
      SyncClientPlugin as VueSyncPlugin,
      provideSyncClient as provideVueSyncClient,
      useSyncClient as useVueSyncClient,
      useSyncQuery as useVueQuery,
    } from '@stateref/connect-vue/sync';
    import {
      SyncClientProvider as SolidSyncProvider,
      useSyncClient as useSolidSyncClient,
      createSyncQuery as createSolidQuery,
    } from '@stateref/connect-solid/sync';
    import {
      setSyncClient as setSvelteSyncClient,
      getSyncClient as getSvelteSyncClient,
      createSyncQuery as createSvelteQuery,
    } from '@stateref/connect-svelte/sync';
    import {
      SyncClientProvider as LithentSyncProvider,
      withSyncClient as withLithentSyncClient,
      useSyncClient as useLithentSyncClient,
      createSyncQuery as createLithentQuery,
    } from '@stateref/connect-lithent/sync';
    import { connectLithent, connectLithentView } from '@stateref/connect-lithent';
    const plugin = await import('state-ref/plugin');
    const devtools = await import('state-ref/devtools');
    const recorder = await import('@stateref/devtools');
    const panel = await import('@stateref/devtools/panel');
    if (typeof panel.mountPanel !== 'function') throw new Error('panel missing mountPanel');
    if (typeof recorder.createDevtools !== 'function') throw new Error('@stateref/devtools missing createDevtools');
    if (typeof devtools.observeStore !== 'function') throw new Error('state-ref/devtools missing observeStore');
    const { connectSvelteRunes } = await import('@stateref/connect-svelte/runes');
    if (typeof connectSvelteRunes !== 'function')
      throw new Error('@stateref/connect-svelte/runes did not export connectSvelteRunes');
    if (typeof VueSyncPlugin?.install !== 'function')
      throw new Error('@stateref/connect-vue/sync missing SyncClientPlugin.install');
    if ([
      create, createDraft, batch, provideShared, createSyncClient,
      ReactSyncProvider, useReactSyncClient, useReactQuery,
      PreactSyncProvider, usePreactSyncClient, usePreactQuery,
      provideVueSyncClient, useVueSyncClient, useVueQuery,
      SolidSyncProvider, useSolidSyncClient, createSolidQuery,
      setSvelteSyncClient, getSvelteSyncClient, createSvelteQuery,
      LithentSyncProvider, withLithentSyncClient, useLithentSyncClient, createLithentQuery,
      connectLithent, connectLithentView,
    ].some(value => typeof value !== 'function'))
      throw new Error('an ESM entry did not export its function');
    if (Object.keys(plugin).length === 0) throw new Error('state-ref/plugin exported nothing');
    // Check the built entries' server branches, including solid-js/web's
    // conditional export. Inlining the browser isServer value would attach.
    for (const query of [useVueQuery, createSolidQuery, createLithentQuery]) {
      const client = createSyncClient();
      let reads = 0;
      const [select, controls] = query(client, {
        queryKey: ['packaging-ssr'], queryFn: () => { reads += 1; return { name: 'loaded' }; },
        initialData: { name: 'server' }, staleTime: Infinity,
      });
      const value = query === createLithentQuery ? select.data.name.value : select(ref => ref.data.name.value);
      const actual = query === createLithentQuery ? value : typeof value === 'function' ? value() : value.value;
      if (actual !== 'server' ||
          client.size() !== 0 || reads !== 0 || controls.handle() !== null)
        throw new Error('a built query entry subscribed or read during SSR');
    }
    // T-CC-20: two independently evaluated copies of built sync bundles must share context.
    const reactCopy1 = await import('./node_modules/@stateref/connect-react/dist/stateref-connect-react.sync.mjs?copy=1');
    const reactCopy2 = await import('./node_modules/@stateref/connect-react/dist/stateref-connect-react.sync.mjs?copy=2');
    if (reactCopy1.SyncClientProvider === reactCopy2.SyncClientProvider)
      throw new Error('expected two distinct built React sync module instances');
    const reactClient = createSyncClient({ ssr: true });
    await reactClient.prefetch({
      queryKey: ['multi-bundle'], queryFn: () => ({ name: 'from-built-react' }),
      staleTime: Infinity, gcTime: Infinity,
    });
    function ReactWidget() {
      if (reactCopy2.useSyncClient() !== reactClient) throw new Error('React multi-bundle useSyncClient mismatch');
      const [display] = reactCopy2.useSyncQuery({
        queryKey: ['multi-bundle'], queryFn: () => ({ name: 'wrong' }),
        staleTime: Infinity, gcTime: Infinity,
      });
      return createElement('p', null, display.data.name.value);
    }
    const reactHtml = renderReactToString(
      createElement(reactCopy1.SyncClientProvider, { client: reactClient }, createElement(ReactWidget))
    );
    if (reactHtml !== '<p>from-built-react</p>')
      throw new Error('React multi-bundle SSR mismatch: ' + reactHtml);

    const lithentCopy1 = await import('./node_modules/@stateref/connect-lithent/dist/stateref-connect-lithent.sync.mjs?copy=1');
    const lithentCopy2 = await import('./node_modules/@stateref/connect-lithent/dist/stateref-connect-lithent.sync.mjs?copy=2');
    if (lithentCopy1.withSyncClient === lithentCopy2.withSyncClient)
      throw new Error('expected two distinct built Lithent sync module instances');
    const lithentClient = createSyncClient({ ssr: true });
    await lithentClient.prefetch({
      queryKey: ['multi-bundle'], queryFn: () => ({ name: 'from-built-lithent' }),
      staleTime: Infinity, gcTime: Infinity,
    });
    const LithentWidget = lithentMount(() => {
      if (lithentCopy2.useSyncClient()() !== lithentClient)
        throw new Error('Lithent multi-bundle useSyncClient mismatch');
      const [display] = lithentCopy2.createSyncQuery({
        queryKey: ['multi-bundle'], queryFn: () => ({ name: 'wrong' }),
        staleTime: Infinity, gcTime: Infinity,
      });
      return () => lithentH('p', {}, display.data.name.value ?? '');
    });
    const lithentHtml = renderLithentToString(
      lithentCopy1.withSyncClient(lithentClient, () => lithentH(LithentWidget, {}))
    );
    if (lithentHtml !== '<p>from-built-lithent</p>')
      throw new Error('Lithent multi-bundle SSR mismatch: ' + lithentHtml);
  `;
  writeFileSync(join(sandbox, 'import-check.mjs'), esm);
  execFileSync(process.execPath, [join(sandbox, 'import-check.mjs')], {
    stdio: 'inherit',
  });

  // Declarations must resolve for an ESM and a CommonJS consumer on node16.
  const check = `
    import { create } from 'state-ref';
    import { createDraft } from 'state-ref/draft';
    import { batch } from 'state-ref/batch';
    import { provideShared } from 'state-ref/shared';
    export const entries = [create, createDraft, batch, provideShared].length;
  `;
  const syncTypes = `
    import type { StateRefStore } from 'state-ref';
    import { connectLithent, connectLithentView } from '@stateref/connect-lithent';
    import type { QueryDisplayRef, QueryDisplayState, QueryDisplayWatch } from '@stateref/sync';
    type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
    const lithentStore = connectLithent(create({ name: 'store' }).watch);
    const exactStore: Same<ReturnType<typeof lithentStore>, StateRefStore<{ name: string }>> = true;
    lithentStore().name.value = 'changed';
    const lithentView = connectLithentView(create({ name: 'view' }).watch);
    const exactView: Same<ReturnType<typeof lithentView>, ReturnType<typeof lithentStore>> = true;
    lithentView().name.value = 'also editable';
    declare const readonlyWatch: QueryDisplayWatch<QueryDisplayState<{ name: string }>>;
    const readonlyView = connectLithentView(readonlyWatch);
    const exactReadonly: Same<ReturnType<typeof readonlyView>, QueryDisplayRef<QueryDisplayState<{ name: string }>>> = true;
    // @ts-expect-error a display watch retains its readonly value property
    readonlyView().data.name.value = 'forbidden';
    const lithentName: string = lithentView().name.value;
    void lithentName; void exactStore; void exactView; void exactReadonly;
    import { createSyncClient, type QueryHandleCore, type SyncClient } from '@stateref/sync';
    import { readable } from 'svelte/store';
    import {
      SyncClientProvider as ReactSyncProvider,
      useSyncClient as useReactSyncClient,
      useSyncQuery as useReactQuery,
      type SyncClientProviderProps as ReactSyncProviderProps,
    } from '@stateref/connect-react/sync';
    import {
      SyncClientProvider as PreactSyncProvider,
      useSyncClient as usePreactSyncClient,
      useSyncQuery as usePreactQuery,
      type SyncClientProviderProps as PreactSyncProviderProps,
    } from '@stateref/connect-preact/sync';
    import {
      SyncClientPlugin as VueSyncPlugin,
      provideSyncClient as provideVueSyncClient,
      useSyncClient as useVueSyncClient,
      useSyncQuery as useVueQuery,
      type SyncClientPluginOptions as VueSyncPluginOptions,
    } from '@stateref/connect-vue/sync';
    import {
      SyncClientProvider as SolidSyncProvider,
      useSyncClient as useSolidSyncClient,
      createSyncQuery as createSolidQuery,
      type SyncClientProviderProps as SolidSyncProviderProps,
    } from '@stateref/connect-solid/sync';
    import {
      setSyncClient as setSvelteSyncClient,
      getSyncClient as getSvelteSyncClient,
      createSyncQuery as createSvelteQuery,
    } from '@stateref/connect-svelte/sync';
    import {
      SyncClientProvider as LithentSyncProvider,
      withSyncClient as withLithentSyncClient,
      useSyncClient as useLithentSyncClient,
      createSyncQuery as createLithentQuery,
      type SyncClientProviderProps as LithentSyncProviderProps,
    } from '@stateref/connect-lithent/sync';
    const client = createSyncClient();
    const reactProps: ReactSyncProviderProps = { client };
    const preactProps: PreactSyncProviderProps = { client };
    const solidProps: SolidSyncProviderProps = { client };
    const lithentProps: LithentSyncProviderProps = { client };
    const vueOpts: VueSyncPluginOptions = { client };
    void [
      ReactSyncProvider, PreactSyncProvider, VueSyncPlugin, provideVueSyncClient,
      SolidSyncProvider, setSvelteSyncClient, LithentSyncProvider,
      reactProps, preactProps, solidProps, lithentProps, vueOpts,
    ];
    export function useQueryTypes() {
      const reactCtxClient: SyncClient = useReactSyncClient();
      const [ctxReactDisplay] = useReactQuery({
        queryKey: ['account-ctx'], queryFn: () => ({ name: 'Lee', age: 3 }),
      });
      const ctxReactName: string | undefined = ctxReactDisplay.data.name.value;
      const preactCtxClient: SyncClient = usePreactSyncClient();
      const [ctxPreactDisplay] = usePreactQuery({
        queryKey: ['account-ctx'], queryFn: () => ({ name: 'Lee', age: 3 }),
      });
      const ctxPreactAge: number | undefined = ctxPreactDisplay.data.age.value;
      void [reactCtxClient, ctxReactName, preactCtxClient, ctxPreactAge];
      const result = useReactQuery(client, {
        queryKey: ['account'], queryFn: () => ({ name: 'Lee', age: 3 }),
        select: data => ({ label: data.name }),
      });
      const [display, controls] = result;
      const label: string | undefined = display.data.label.value;
      const handle: QueryHandleCore<{ name: string; age: number }> | null = controls.handle();
      // @ts-expect-error displays are readonly
      display.data.label.value = 'changed';
      // @ts-expect-error the hook owns the handle
      controls.handle()?.dispose();
      // @ts-expect-error the return tuple is readonly
      result[0] = display;
      const [plain, preactControls] = usePreactQuery(client, {
        queryKey: ['plain'], queryFn: () => ({ name: 'Lee', age: 3 }),
      });
      const age: number | undefined = plain.data.age.value;
      const preactHandle: QueryHandleCore<{ name: string; age: number }> | null = preactControls.handle();
      const [selected] = usePreactQuery(client, {
        queryKey: ['selected'], queryFn: () => ({ name: 'Lee' }), select: data => data.name,
      });
      const name: string | undefined = selected.data.value;
      return [label, handle, age, preactHandle, name];
    }
    export function useSetupQueryTypes() {
      const lithentCtxClient: SyncClient = withLithentSyncClient(client, () => useLithentSyncClient()());
      const [ctxLithent] = createLithentQuery(() => ({
        queryKey: ['lithent-ctx'], queryFn: () => ({ name: 'Lee', age: 3 }),
      }));
      const ctxLithentName: string | undefined = ctxLithent.data.name.value;
      const vueCtxClient: SyncClient = useVueSyncClient();
      const [ctxVue] = useVueQuery(() => ({
        queryKey: ['vue-ctx'], queryFn: () => ({ name: 'Lee', age: 3 }),
      }));
      const ctxVueName: string | undefined = ctxVue(ref => ref.data.name.value).value;
      const solidCtxClient: SyncClient = useSolidSyncClient();
      const [ctxSolid] = createSolidQuery(() => ({
        queryKey: ['solid-ctx'], queryFn: () => ({ name: 'Lee', age: 3 }),
      }));
      const ctxSolidName: string | undefined = ctxSolid(ref => ref.data.name.value)();
      const svelteCtxClient: SyncClient = getSvelteSyncClient();
      const [ctxSvelte] = createSvelteQuery(readable({
        queryKey: ['svelte-ctx'], queryFn: () => ({ name: 'Lee', age: 3 }),
      }));
      ctxSvelte(ref => ref.data.name.value).subscribe(v => { const s: string | undefined = v; void s; });
      void [
        lithentCtxClient, ctxLithentName, vueCtxClient, ctxVueName,
        solidCtxClient, ctxSolidName, svelteCtxClient,
      ];
      const result = createLithentQuery(client, () => ({
        queryKey: ['lithent'], queryFn: () => ({ name: 'Lee', age: 3 }),
        select: data => ({ label: data.name }),
      }));
      const [lithent, lithentControls] = result;
      const lithentLabel: string | undefined = lithent.data.label.value;
      const lithentHandle: QueryHandleCore<{ name: string; age: number }> | null = lithentControls.handle();
      // @ts-expect-error display leaf values are readonly
      lithent.data.label.value = 'changed';
      // @ts-expect-error Lithent returns a display ref, not an accessor
      lithent();
      // @ts-expect-error the query helper owns the handle
      lithentControls.handle()?.dispose();
      // @ts-expect-error the query tuple is readonly
      result[0] = lithent;
      void lithentLabel; void lithentHandle;
      const [vue, vueControls] = useVueQuery(client, () => ({
        queryKey: ['vue'], queryFn: () => ({ name: 'Lee', age: 3 }), select: data => data.name,
      }));
      const vueName = vue(ref => ref.data.value);
      const name: string | undefined = vueName.value;
      const vueHandle: QueryHandleCore<{ name: string; age: number }> | null = vueControls.handle();
      // @ts-expect-error Vue selections are readonly
      vueName.value = 'changed';
      const [solid, solidControls] = createSolidQuery(client, () => ({
        queryKey: ['solid'], queryFn: () => ({ name: 'Lee', age: 3 }), select: data => ({ label: data.name }),
      }));
      const solidName = solid(ref => ref.data.label.value);
      const label: string | undefined = solidName();
      const solidHandle: QueryHandleCore<{ name: string; age: number }> | null = solidControls.handle();
      // @ts-expect-error Solid selections are accessors, not setter tuples
      solidName[1]('changed');
      const [svelte, svelteControls] = createSvelteQuery(client, {
        queryKey: ['svelte'], queryFn: () => ({ name: 'Lee', age: 3 }),
      });
      const svelteName = svelte(ref => ref.data.name.value);
      svelteName.subscribe(value => { const name: string | undefined = value; void name; });
      const svelteHandle: QueryHandleCore<{ name: string; age: number }> | null = svelteControls.handle();
      // @ts-expect-error Svelte selections are readonly stores
      svelteName.set('changed');
      // @ts-expect-error Svelte store API does not track a getter
      createSvelteQuery(client, () => ({ queryKey: ['getter'], queryFn: () => 1 }));
      const [fromStore, storeControls] = createSvelteQuery(client, readable({
        queryKey: ['options-store'], queryFn: () => ({ name: 'Lee', age: 3 }),
      }));
      fromStore(ref => ref.data.age.value).subscribe(value => { const age: number | undefined = value; void age; });
      const storeHandle: QueryHandleCore<{ name: string; age: number }> | null = storeControls.handle();
      return [name, label, vueHandle, solidHandle, svelteHandle, storeHandle];
    }
  `;
  const lithentExamples = await readFile(
    join(root, 'stateRefDocs/src/content/lithent-sync.ts'),
    'utf8'
  );
  const lithentReadme = await readFile(
    join(root, 'packages/connect-lithent/README.md'),
    'utf8'
  );
  const examples = [
    ...lithentExamples.matchAll(/export const (\w+) = `([\s\S]*?)`;/g),
  ];
  assert.equal(
    examples.length,
    4,
    'Lithent store, query, save and SSR examples must be checked'
  );
  for (const [, name, example] of examples)
    assert.ok(
      lithentReadme.includes(example),
      `Lithent README diverged from the site's ${name}`
    );
  for (const [folder, type] of [
    ['esm', 'module'],
    ['cjs', 'commonjs'],
  ]) {
    mkdirSync(join(sandbox, folder), { recursive: true });
    writeFileSync(
      join(sandbox, folder, 'package.json'),
      JSON.stringify({ type })
    );
    writeFileSync(
      join(sandbox, folder, 'check.ts'),
      check +
        (type === 'module'
          ? syncTypes
          : `
        // @ts-expect-error Lithent's base entry is ESM-only, just like its sync entry
        import { connectLithent, connectLithentView } from '@stateref/connect-lithent';
        // @ts-expect-error sync cannot be imported by a CommonJS consumer
        import { createSyncQuery } from '@stateref/connect-lithent/sync';
      `)
    );
    writeFileSync(
      join(sandbox, `tsconfig.${folder}.json`),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          target: 'es2022',
          module: 'node16',
          moduleResolution: 'node16',
          types: [],
        },
        files: [`${folder}/check.ts`],
      })
    );
    execFileSync(
      join(root, 'node_modules/.bin/tsc'),
      ['-p', join(sandbox, `tsconfig.${folder}.json`)],
      { stdio: 'inherit', cwd: sandbox }
    );
  }
  // The framework's own published declarations use extensionless imports.
  // Check application examples in the bundler mode used by Lithent/Vite,
  // while keeping our adapter's public declarations strict in node16 above.
  for (const [, name, example] of examples)
    writeFileSync(join(sandbox, 'esm', name + '.ts'), example);
  writeFileSync(
    join(sandbox, 'tsconfig.lithent-docs.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        outDir: './lithent-examples',
        target: 'es2022',
        module: 'esnext',
        moduleResolution: 'bundler',
        types: [],
      },
      files: examples.map(([, name]) => `esm/${name}.ts`),
    })
  );
  execFileSync(
    join(root, 'node_modules/.bin/tsc'),
    ['-p', join(sandbox, 'tsconfig.lithent-docs.json')],
    { stdio: 'inherit', cwd: sandbox }
  );
  writeFileSync(
    join(sandbox, 'lithent-doc-smoke.mjs'),
    await readFile(join(root, 'scripts/lithent-doc-smoke.mjs'), 'utf8')
  );
  execFileSync(process.execPath, [join(sandbox, 'lithent-doc-smoke.mjs')], {
    stdio: 'inherit',
    cwd: sandbox,
  });
  writeFileSync(
    join(sandbox, 'svelte-cjs-ssr-smoke.mjs'),
    await readFile(join(root, 'scripts/svelte-cjs-ssr-smoke.mjs'), 'utf8')
  );
  execFileSync(process.execPath, [join(sandbox, 'svelte-cjs-ssr-smoke.mjs')], {
    stdio: 'inherit',
    cwd: sandbox,
  });
  console.log(
    'packaging: declared entries exist, require and import resolve, node16 types resolve for ESM and CommonJS PASS'
  );
} finally {
  rmSync(sandbox, { recursive: true, force: true });
}
