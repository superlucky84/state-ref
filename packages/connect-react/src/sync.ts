import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import type { Context, ReactElement, ReactNode } from 'react';
import type {
  ObserveOptions,
  QueryDisplayRef,
  QueryDisplayState,
  QueryObserverControls,
  SyncClient,
} from '@stateref/sync';
import { connectReactView } from './index';

const subscribeToNothing = () => () => {};
const CONTEXT_REGISTRY_KEY = Symbol.for(
  '@stateref/connect-react/sync-client-context'
);
const MISSING_CLIENT_MESSAGE =
  'No SyncClient found in context. Wrap your app in <SyncClientProvider client={client}> or pass a client to useSyncQuery(client, options).';

function getSyncClientContext(): Context<SyncClient | null> {
  const globalStore = globalThis as Record<PropertyKey, unknown>;
  let registry = globalStore[CONTEXT_REGISTRY_KEY] as
    | WeakMap<object, Context<SyncClient | null>>
    | undefined;
  if (!registry) {
    registry = new WeakMap();
    globalStore[CONTEXT_REGISTRY_KEY] = registry;
  }
  let ctx = registry.get(createContext);
  if (!ctx) {
    ctx = createContext<SyncClient | null>(null);
    registry.set(createContext, ctx);
  }
  return ctx;
}

const SyncClientContext = getSyncClientContext();

export type SyncClientProviderProps = Readonly<{
  client: SyncClient;
  children?: ReactNode;
}>;

/** Provide a SyncClient to descendant components in this tree. */
export function SyncClientProvider({
  client,
  children,
}: SyncClientProviderProps): ReactElement {
  return createElement(SyncClientContext.Provider, { value: client }, children);
}

/** Read the nearest SyncClient provided by SyncClientProvider. */
export function useSyncClient(): SyncClient {
  const client = useContext(SyncClientContext);
  if (!client) {
    throw new Error(MISSING_CLIENT_MESSAGE);
  }
  return client;
}

/** Observe a query for this component's lifetime; leaf values use `.value`. */
export function useSyncQuery<T, S = T>(
  options: ObserveOptions<T, S>
): readonly [QueryDisplayRef<QueryDisplayState<S>>, QueryObserverControls<T>];
export function useSyncQuery<T, S = T>(
  client: SyncClient,
  options: ObserveOptions<T, S>
): readonly [QueryDisplayRef<QueryDisplayState<S>>, QueryObserverControls<T>];
export function useSyncQuery<T, S = T>(
  clientOrOptions: SyncClient | ObserveOptions<T, S>,
  maybeOptions?: ObserveOptions<T, S>
): readonly [QueryDisplayRef<QueryDisplayState<S>>, QueryObserverControls<T>] {
  const contextClient = useContext(SyncClientContext);
  const hasExplicitClient = arguments.length >= 2;
  const client = hasExplicitClient
    ? (clientOrOptions as SyncClient)
    : contextClient;
  const options = (
    hasExplicitClient ? maybeOptions : clientOrOptions
  ) as ObserveOptions<T, S>;
  if (!client) {
    throw new Error(MISSING_CLIENT_MESSAGE);
  }

  const [link] = useState(() => {
    if (typeof client.observe !== 'function') {
      throw new Error(
        'This sync client has no observe(); align the @stateref/sync versions of the bundles on this page.'
      );
    }
    const observer = client.observe(options);
    return { client, observer, useView: connectReactView(observer.watch) };
  });
  if (link.client !== client) {
    throw new Error('This query observer is bound to another client.');
  }

  // Confirm before the connector's effects run, including effect remounts.
  useEffect(() => {
    link.observer.setOptions(options);
  });
  const display = link.useView();

  // During a key switch the connector still tracks the previous key. Give
  // React the new key's root for its concurrent consistency check. After
  // confirmation this becomes null, prompting a render that collects paths
  // through the connector's subscribed ref (DC-QH-27/28).
  const getSnapshot = () =>
    link.observer.matches(options) ? null : link.observer.peek(options).value;
  useSyncExternalStore(subscribeToNothing, getSnapshot, getSnapshot);

  return [
    link.observer.matches(options) ? display : link.observer.peek(options),
    link.observer.controls,
  ];
}
