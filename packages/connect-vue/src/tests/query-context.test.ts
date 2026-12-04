import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/vue';
import { defineComponent, effectScope, h, ref } from 'vue';
import { createSyncClient } from '@stateref/sync';
import type { ObserveOptions, SyncClient } from '@stateref/sync';
import {
  SyncClientPlugin,
  provideSyncClient,
  useSyncClient,
  useSyncQuery,
} from '@/sync';

type Account = { name: string; age: number };
const options = (id: number): ObserveOptions<Account> => ({
  queryKey: ['account', id],
  queryFn: () => ({ name: `name-${id}`, age: id }),
  staleTime: Infinity,
  gcTime: Infinity,
});
const MISSING_MESSAGE =
  'No SyncClient found in Vue context. Call provideSyncClient(client), install SyncClientPlugin with app.use(SyncClientPlugin, { client }), or pass a client to useSyncQuery(client, options).';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Vue SyncClient context (T-CC-10, T-CC-11)', () => {
  it('injects client via SyncClientPlugin and supports 1-arg getter options and useSyncClient', async () => {
    const client = createSyncClient();
    const id = ref(1);
    let seenClient: SyncClient | null = null;

    const Panel = defineComponent({
      setup() {
        seenClient = useSyncClient();
        const [account] = useSyncQuery(() => options(id.value));
        const name = account(display => display.data.name.value ?? 'waiting');
        return () => h('p', { 'data-testid': 'name' }, name.value);
      },
    });

    const screen = render(Panel, {
      global: {
        plugins: [[SyncClientPlugin, { client }]],
      },
    });

    expect(seenClient).toBe(client);
    await waitFor(() =>
      expect(screen.getByTestId('name').textContent).toBe('name-1')
    );

    id.value = 2;
    await waitFor(() =>
      expect(screen.getByTestId('name').textContent).toBe('name-2')
    );
  });

  it('throws when SyncClientPlugin is installed without { client } or when context is missing', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fakeApp = { provide: vi.fn() } as unknown as Parameters<
      typeof SyncClientPlugin.install
    >[0];
    expect(() =>
      SyncClientPlugin.install(
        fakeApp,
        undefined as unknown as Parameters<typeof SyncClientPlugin.install>[1]
      )
    ).toThrow('SyncClientPlugin requires { client }');

    const MissingClient = defineComponent({
      setup() {
        useSyncClient();
        return () => h('p');
      },
    });
    const MissingQuery = defineComponent({
      setup() {
        useSyncQuery(options(1));
        return () => h('p');
      },
    });

    expect(() => render(MissingClient)).toThrow(MISSING_MESSAGE);
    expect(() => render(MissingQuery)).toThrow(MISSING_MESSAGE);
    warnSpy.mockRestore();
  });

  it('supports nested provideSyncClient and explicit client override', async () => {
    const clientA = createSyncClient();
    const clientB = createSyncClient();
    const clientC = createSyncClient();
    await clientA.prefetch({
      queryKey: ['account', 1],
      queryFn: () => ({ name: 'outer-A', age: 1 }),
      staleTime: Infinity,
      gcTime: Infinity,
    });
    await clientB.prefetch({
      queryKey: ['account', 1],
      queryFn: () => ({ name: 'inner-B', age: 2 }),
      staleTime: Infinity,
      gcTime: Infinity,
    });
    await clientC.prefetch({
      queryKey: ['account', 1],
      queryFn: () => ({ name: 'override-C', age: 3 }),
      staleTime: Infinity,
      gcTime: Infinity,
    });

    const Reader = defineComponent({
      props: { testId: { type: String, required: true } },
      setup(props) {
        const [account] = useSyncQuery({
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'unused', age: 0 }),
          staleTime: Infinity,
          gcTime: Infinity,
        });
        const name = account(display => display.data.name.value ?? '');
        return () => h('p', { 'data-testid': props.testId }, name.value);
      },
    });

    const ExplicitOverride = defineComponent({
      setup() {
        const [account] = useSyncQuery(clientC, {
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'unused', age: 0 }),
          staleTime: Infinity,
          gcTime: Infinity,
        });
        const name = account(display => display.data.name.value ?? '');
        return () => h('p', { 'data-testid': 'override' }, name.value);
      },
    });

    const InnerProvider = defineComponent({
      setup() {
        provideSyncClient(clientB);
        return () => h(Reader, { testId: 'inner' });
      },
    });

    const Root = defineComponent({
      setup() {
        provideSyncClient(clientA);
        return () =>
          h('div', [
            h(Reader, { testId: 'outer' }),
            h(ExplicitOverride),
            h(InnerProvider),
          ]);
      },
    });

    const screen = render(Root);
    await waitFor(() => {
      expect(screen.getByTestId('outer').textContent).toBe('outer-A');
      expect(screen.getByTestId('inner').textContent).toBe('inner-B');
      expect(screen.getByTestId('override').textContent).toBe('override-C');
    });
  });

  it('does not trigger Vue inject() warnings when 2-arg useSyncQuery runs inside standalone effectScope (T-CC-11)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const client = createSyncClient();
    const scope = effectScope();
    let nameRef!: ReturnType<ReturnType<typeof useSyncQuery<Account>>[0]>;
    scope.run(() => {
      const [account] = useSyncQuery(client, options(1));
      nameRef = account(display => display.data.name.value);
    });
    await waitFor(() => expect(nameRef.value).toBe('name-1'));
    scope.stop();
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('rejects old/null clients and preserves invalid-options handling (T-CC-18)', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const client = createSyncClient();
    const oldClient = {
      ...client,
      observe: undefined,
    } as unknown as SyncClient;

    const OldConsumer = defineComponent({
      setup() {
        useSyncQuery(options(1));
        return () => h('p');
      },
    });
    expect(() =>
      render(OldConsumer, {
        global: { plugins: [[SyncClientPlugin, { client: oldClient }]] },
      })
    ).toThrow('This sync client has no observe()');

    const ExplicitNull = defineComponent({
      setup() {
        useSyncQuery(null as unknown as SyncClient, options(1));
        return () => h('p');
      },
    });
    expect(() =>
      render(ExplicitNull, {
        global: { plugins: [[SyncClientPlugin, { client }]] },
      })
    ).toThrow(MISSING_MESSAGE);
    warnSpy.mockRestore();

    const InvalidOpts = defineComponent({
      setup() {
        const [account] = useSyncQuery(client, {
          queryKey: ['account', undefined],
          queryFn: () => ({ name: 'x' }),
        });
        const label = account(
          display => `${display.status.value}:${display.errorSource.value}`
        );
        return () => h('p', { 'data-testid': 'invalid' }, label.value);
      },
    });
    const screen = render(InvalidOpts);
    expect(screen.getByTestId('invalid').textContent).toBe('error:source');
  });

  it('shares Vue Symbol.for injection key across separate module copies (T-CC-19)', async () => {
    vi.resetModules();
    const copy2 = await import('@/sync');
    expect(copy2.useSyncQuery).not.toBe(useSyncQuery);

    const client = createSyncClient();
    await client.prefetch({
      queryKey: ['account', 1],
      queryFn: () => ({ name: 'vue-shared', age: 1 }),
      staleTime: Infinity,
      gcTime: Infinity,
    });

    let seen: SyncClient | null = null;
    const Consumer = defineComponent({
      setup() {
        seen = copy2.useSyncClient();
        const [account] = copy2.useSyncQuery({
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'unused', age: 0 }),
          staleTime: Infinity,
          gcTime: Infinity,
        });
        const name = account(display => display.data.name.value ?? '');
        return () => h('p', { 'data-testid': 'shared' }, name.value);
      },
    });

    const screen = render(Consumer, {
      global: { plugins: [[SyncClientPlugin, { client }]] },
    });
    expect(seen).toBe(client);
    expect(screen.getByTestId('shared').textContent).toBe('vue-shared');
  });
});
