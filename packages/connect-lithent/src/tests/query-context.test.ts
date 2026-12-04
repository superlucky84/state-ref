import { afterEach, describe, expect, it, vi } from 'vitest';
import * as lithent from 'lithent';
import { createSyncClient } from '@stateref/sync';
import type {
  ObserveOptions,
  QueryObserverControls,
  SyncClient,
} from '@stateref/sync';
import {
  SyncClientProvider,
  createSyncQuery,
  useSyncClient,
  withSyncClient,
} from '@/sync';

type Account = { name: string; age: number };
const { h, mount, render, nextTick } = lithent;
const stops: (() => void)[] = [];
const draw = (node: Parameters<typeof render>[0]) => {
  const host = document.createElement('div');
  const stop = render(node, host);
  stops.push(stop);
  return { host, stop };
};
const tick = async () => {
  await nextTick();
  await nextTick();
  await nextTick();
};
const owners = (client: SyncClient, id = 1) =>
  client.inspectCache().find(entry => entry.queryKey[1] === id)?.owners ?? 0;

const MISSING_MESSAGE =
  'No SyncClient found in Lithent context. Wrap your tree in <SyncClientProvider client={client}> (or use withSyncClient(client, () => ...) for SSR), or pass a client to createSyncQuery(client, options).';

const options = (id: number): ObserveOptions<Account> => ({
  queryKey: ['account', id],
  queryFn: () => ({ name: `name-${id}`, age: id }),
  staleTime: Infinity,
  gcTime: Infinity,
});

afterEach(async () => {
  for (const stop of stops.splice(0)) stop();
  await tick();
  vi.restoreAllMocks();
});

describe('Lithent SyncClient context (T-CC-16)', () => {
  it('resolves SyncClient from SyncClientProvider for 1-arg createSyncQuery and useSyncClient, then releases on unmount', async () => {
    const client = createSyncClient();
    const queryFn = vi.fn(() => ({ name: 'loaded', age: 1 }));
    let getClient!: () => SyncClient;
    let controls!: QueryObserverControls<Account>;

    const Panel = mount(() => {
      getClient = useSyncClient();
      const [account, q] = createSyncQuery({
        queryKey: ['account', 1],
        queryFn,
        gcTime: Infinity,
      });
      controls = q;
      return () => h('p', {}, account.data.name.value ?? account.status.value);
    });

    const { host, stop } = draw(
      h(SyncClientProvider, { client }, h(Panel, {}))
    );

    await vi.waitFor(() => expect(host.textContent).toBe('loaded'));
    expect(getClient()).toBe(client);
    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(owners(client, 1)).toBe(1);

    controls.invalidate();
    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));

    stop();
    await vi.waitFor(() => expect(owners(client, 1)).toBe(0));
  });

  it('supports dynamically mounted children and reactive getter key switches under SyncClientProvider', async () => {
    const client = createSyncClient();
    let toggle!: () => void;
    let setId!: (next: number) => void;

    const Detail = mount<{ id?: number }>((_renew, props) => {
      const [account] = createSyncQuery(() => options(props.id ?? 0));
      return () => h('span', {}, account.data.name.value ?? 'waiting');
    });

    const Shell = mount(renew => {
      let show = false;
      let id = 1;
      toggle = () => {
        show = !show;
        renew();
      };
      setId = (next: number) => {
        id = next;
        renew();
      };
      return () => h('div', {}, show ? h(Detail, { id }) : h('em', {}, 'off'));
    });

    const { host } = draw(h(SyncClientProvider, { client }, h(Shell, {})));
    expect(host.textContent).toBe('off');

    toggle();
    await vi.waitFor(() => expect(host.textContent).toBe('name-1'));

    setId(2);
    await vi.waitFor(() => expect(host.textContent).toBe('name-2'));

    toggle();
    await vi.waitFor(() => expect(host.textContent).toBe('off'));
    await vi.waitFor(() => expect(owners(client, 2)).toBe(0));
  });

  it('supports nested SyncClientProvider, withSyncClient, and explicit client override', async () => {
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

    const Reader = mount<{ id?: string }>((_renew, props) => {
      const [account] = createSyncQuery({
        queryKey: ['account', 1],
        queryFn: () => ({ name: 'unused', age: 0 }),
        staleTime: Infinity,
        gcTime: Infinity,
      });
      return () =>
        h('p', { id: props.id }, account.data.name.value ?? 'waiting');
    });

    const Override = mount(() => {
      const [account] = createSyncQuery(clientC, {
        queryKey: ['account', 1],
        queryFn: () => ({ name: 'unused', age: 0 }),
        staleTime: Infinity,
        gcTime: Infinity,
      });
      return () =>
        h('p', { id: 'override' }, account.data.name.value ?? 'waiting');
    });

    const { host } = draw(
      h(
        SyncClientProvider,
        { client: clientA },
        h(Reader, { id: 'outer' }),
        h(Override, {}),
        h(SyncClientProvider, { client: clientB }, h(Reader, { id: 'inner' }))
      )
    );

    await vi.waitFor(() => {
      expect(host.querySelector('#outer')?.textContent).toBe('outer-A');
      expect(host.querySelector('#inner')?.textContent).toBe('inner-B');
      expect(host.querySelector('#override')?.textContent).toBe('override-C');
    });

    // withSyncClient resolves synchronously on the very first draw (including nested scopes)
    let seenOuter!: SyncClient;
    let seenInner!: SyncClient;
    const SyncReader = mount<{ onClient?: (c: SyncClient) => void }>(
      (_renew, props) => {
        const getClient = useSyncClient();
        props.onClient?.(getClient());
        const [account] = createSyncQuery({
          queryKey: ['account', 1],
          queryFn: () => ({ name: 'unused', age: 0 }),
          staleTime: Infinity,
          gcTime: Infinity,
        });
        return () => h('p', {}, account.data.name.value ?? '');
      }
    );

    const node = withSyncClient(clientA, () =>
      h(
        'div',
        {},
        h(SyncReader, { onClient: (c: SyncClient) => (seenOuter = c) }),
        withSyncClient(clientB, () =>
          h(SyncReader, { onClient: (c: SyncClient) => (seenInner = c) })
        )
      )
    );
    expect(seenOuter).toBe(clientA);
    expect(seenInner).toBe(clientB);
    const { host: syncHost } = draw(node);
    expect(syncHost.textContent).toBe('outer-Ainner-B');
  });

  it('throws clear errors when SyncClientProvider is missing on mount', () => {
    const MissingQuery = mount(() => {
      const [account] = createSyncQuery(options(1));
      return () => h('p', {}, account.data.name.value ?? '');
    });
    const MissingClient = mount(() => {
      useSyncClient();
      return () => h('p', {}, 'x');
    });

    expect(() => draw(h(MissingQuery, {}))).toThrow(MISSING_MESSAGE);
    expect(() => draw(h(MissingClient, {}))).toThrow(MISSING_MESSAGE);
    expect(() =>
      withSyncClient(null as unknown as SyncClient, () => h(MissingQuery, {}))
    ).toThrow(MISSING_MESSAGE);

    const client = createSyncClient();
    let getClient!: () => SyncClient;
    let preMountError = '';
    const EarlyReader = mount(() => {
      getClient = useSyncClient();
      try {
        getClient();
      } catch (error) {
        preMountError = (error as Error).message;
      }
      return () => h('p', {}, 'ok');
    });
    draw(h(SyncClientProvider, { client }, h(EarlyReader, {})));
    expect(preMountError).toContain('is not ready before mount');
    expect(getClient()).toBe(client);
  });

  it('rejects old/null clients and preserves invalid-options handling (T-CC-18)', () => {
    const client = createSyncClient();
    const oldClient = {
      ...client,
      observe: undefined,
    } as unknown as SyncClient;

    const OldConsumer = mount(() => {
      const [account] = createSyncQuery(options(1));
      return () => h('p', {}, account.data.name.value ?? '');
    });
    expect(() =>
      draw(h(SyncClientProvider, { client: oldClient }, h(OldConsumer, {})))
    ).toThrow('This sync client has no observe()');

    const ExplicitNull = mount(() => {
      const [account] = createSyncQuery(
        null as unknown as SyncClient,
        options(1)
      );
      return () => h('p', {}, account.data.name.value ?? '');
    });
    expect(() =>
      draw(h(SyncClientProvider, { client }, h(ExplicitNull, {})))
    ).toThrow(MISSING_MESSAGE);

    const InvalidOpts = mount(() => {
      const [account] = createSyncQuery(client, {
        queryKey: ['account', undefined],
        queryFn: () => ({ name: 'x' }),
      });
      return () =>
        h('p', {}, `${account.status.value}:${account.errorSource.value}`);
    });
    const { host } = draw(h(InvalidOpts, {}));
    expect(host.textContent).toBe('error:source');
  });

  it('shares Lithent Provider and withSyncClient scopes across separate module copies (T-CC-19)', async () => {
    vi.resetModules();
    const copy2 = await import('@/sync');
    expect(copy2.SyncClientProvider).not.toBe(SyncClientProvider);
    expect(copy2.createSyncQuery).not.toBe(createSyncQuery);

    const client = createSyncClient();
    await client.prefetch({
      queryKey: ['account', 1],
      queryFn: () => ({ name: 'lithent-shared', age: 1 }),
      staleTime: Infinity,
      gcTime: Infinity,
    });

    let getFromCopy2!: () => SyncClient;
    const Consumer = mount(() => {
      getFromCopy2 = copy2.useSyncClient();
      const [account] = copy2.createSyncQuery({
        queryKey: ['account', 1],
        queryFn: () => ({ name: 'unused', age: 0 }),
        staleTime: Infinity,
        gcTime: Infinity,
      });
      return () => h('p', {}, account.data.name.value ?? '');
    });

    const { host } = draw(h(SyncClientProvider, { client }, h(Consumer, {})));
    await vi.waitFor(() => expect(host.textContent).toBe('lithent-shared'));
    expect(getFromCopy2()).toBe(client);

    const node = withSyncClient(client, () => h(Consumer, {}));
    const { host: syncHost } = draw(node);
    expect(syncHost.textContent).toBe('lithent-shared');
  });
});
