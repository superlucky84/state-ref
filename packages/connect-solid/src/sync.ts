import {
  createComponent,
  createComputed,
  createContext,
  useContext,
} from 'solid-js';
import type { Accessor, Context, JSX } from 'solid-js';
import type {
  ObserveOptions,
  QueryDisplayRef,
  QueryDisplayState,
  QueryObserverControls,
  SyncClient,
} from '@stateref/sync';
import { connectSolidView } from './index';

const CONTEXT_REGISTRY_KEY = Symbol.for(
  '@stateref/connect-solid/sync-client-context'
);
const MISSING_CLIENT_MESSAGE =
  'No SyncClient found in context. Wrap your app in <SyncClientProvider client={client}> or pass a client to createSyncQuery(client, options).';

function getSyncClientContext(): Context<SyncClient | undefined> {
  const globalStore = globalThis as Record<PropertyKey, unknown>;
  let registry = globalStore[CONTEXT_REGISTRY_KEY] as
    | WeakMap<object, Context<SyncClient | undefined>>
    | undefined;
  if (!registry) {
    registry = new WeakMap();
    globalStore[CONTEXT_REGISTRY_KEY] = registry;
  }
  let ctx = registry.get(createContext);
  if (!ctx) {
    ctx = createContext<SyncClient | undefined>(undefined);
    registry.set(createContext, ctx);
  }
  return ctx;
}

const SyncClientContext = getSyncClientContext();

export type SyncClientProviderProps = Readonly<{
  client: SyncClient;
  children?: JSX.Element;
}>;

/** Provide a SyncClient to descendant components in this tree. */
export function SyncClientProvider(
  props: SyncClientProviderProps
): JSX.Element {
  return createComponent(SyncClientContext.Provider, {
    get value() {
      return props.client;
    },
    get children() {
      return props.children;
    },
  });
}

/** Read the nearest SyncClient provided by SyncClientProvider. */
export function useSyncClient(): SyncClient {
  const client = useContext(SyncClientContext);
  if (!client) {
    throw new Error(MISSING_CLIENT_MESSAGE);
  }
  return client;
}

/** Observe a query in the current Solid owner. An accessor follows option changes. */
export function createSyncQuery<T, S = T>(
  options: ObserveOptions<T, S> | Accessor<ObserveOptions<T, S>>
): readonly [
  <V>(select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V) => Accessor<V>,
  QueryObserverControls<T>
];
export function createSyncQuery<T, S = T>(
  client: SyncClient,
  options: ObserveOptions<T, S> | Accessor<ObserveOptions<T, S>>
): readonly [
  <V>(select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V) => Accessor<V>,
  QueryObserverControls<T>
];
export function createSyncQuery<T, S = T>(
  clientOrOptions:
    | SyncClient
    | ObserveOptions<T, S>
    | Accessor<ObserveOptions<T, S>>,
  maybeOptions?: ObserveOptions<T, S> | Accessor<ObserveOptions<T, S>>
): readonly [
  <V>(select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V) => Accessor<V>,
  QueryObserverControls<T>
] {
  const hasExplicitClient = arguments.length >= 2;
  const client = hasExplicitClient
    ? (clientOrOptions as SyncClient)
    : useSyncClient();
  const options = (hasExplicitClient ? maybeOptions : clientOrOptions) as
    | ObserveOptions<T, S>
    | Accessor<ObserveOptions<T, S>>;
  if (!client) {
    throw new Error(MISSING_CLIENT_MESSAGE);
  }
  if (typeof client.observe !== 'function') {
    throw new Error(
      'This sync client has no observe(); align the @stateref/sync versions of the bundles on this page.'
    );
  }
  const observer = client.observe(
    typeof options === 'function' ? options() : options
  );
  if (typeof options === 'function') {
    createComputed(() => observer.setOptions(options()));
  }
  return [connectSolidView(observer.watch), observer.controls];
}
