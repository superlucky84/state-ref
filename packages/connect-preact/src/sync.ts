import { createContext, h } from 'preact';
import type { Attributes, ComponentChildren, Context, VNode } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import type {
  ObserveOptions,
  QueryDisplayRef,
  QueryDisplayState,
  QueryObserverControls,
  SyncClient,
} from '@stateref/sync';
import { connectPreactView } from './index';

const CONTEXT_REGISTRY_KEY = Symbol.for(
  '@stateref/connect-preact/sync-client-context'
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
  children?: ComponentChildren;
}>;

/** Provide a SyncClient to descendant components in this tree. */
export function SyncClientProvider({
  client,
  children,
}: SyncClientProviderProps): VNode<Attributes & { value: SyncClient | null }> {
  return h(SyncClientContext.Provider, { value: client }, children);
}

/** Read the nearest SyncClient provided by SyncClientProvider. */
export function useSyncClient(): SyncClient {
  const client = useContext(SyncClientContext);
  if (!client) {
    throw new Error(MISSING_CLIENT_MESSAGE);
  }
  return client;
}

/** Run after Preact's after-paint effects, including the 100ms fallback. */
function scheduleRelease(release: () => void): void {
  let scheduled = false;
  let frame: number | undefined;
  const afterPaint = () => {
    if (scheduled) return;
    scheduled = true;
    clearTimeout(fallback);
    if (frame !== undefined && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(frame);
    }
    setTimeout(() => setTimeout(release, 0), 0);
  };
  const fallback = setTimeout(afterPaint, 200);
  if (typeof requestAnimationFrame === 'function') {
    frame = requestAnimationFrame(afterPaint);
  }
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
    const observer = client.observe(options, { scheduleRelease });
    return { client, observer, useView: connectPreactView(observer.watch) };
  });
  if (link.client !== client) {
    throw new Error('This query observer is bound to another client.');
  }

  // Preact has no external-store consistency check. A committed key change
  // needs another render through the subscribed ref to collect its paths.
  const [, setVersion] = useState(0);
  useEffect(() => {
    if (link.observer.setOptions(options)) setVersion(value => value + 1);
  });
  const display = link.useView();
  return [
    link.observer.matches(options) ? display : link.observer.peek(options),
    link.observer.controls,
  ];
}
