import { getContext, onDestroy, setContext } from 'svelte';
import type { Readable, Unsubscriber } from 'svelte/store';
import type {
  ObserveOptions,
  QueryDisplayRef,
  QueryDisplayState,
  QueryObserver,
  QueryObserverControls,
  SyncClient,
} from '@stateref/sync';
import { connectSvelteView } from './index';

const SYNC_CLIENT_KEY = Symbol.for('@stateref/connect-svelte/sync-client');
const MISSING_CLIENT_MESSAGE =
  'No SyncClient found in Svelte context. Call setSyncClient(client) in a parent component or pass a client to createSyncQuery(client, options).';

/** Provide a SyncClient to descendant Svelte components during initialization. */
export function setSyncClient(client: SyncClient): void {
  setContext(SYNC_CLIENT_KEY, client);
}

/** Read the nearest SyncClient set by setSyncClient in an ancestor component. */
export function getSyncClient(): SyncClient {
  const client = getContext<SyncClient | undefined>(SYNC_CLIENT_KEY);
  if (!client) {
    throw new Error(MISSING_CLIENT_MESSAGE);
  }
  return client;
}

/** Observe a query during component initialization, with fixed or store options. */
export function createSyncQuery<T, S = T>(
  options: ObserveOptions<T, S> | Readable<ObserveOptions<T, S>>
): readonly [
  <V>(select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V) => Readable<V>,
  QueryObserverControls<T>
];
export function createSyncQuery<T, S = T>(
  client: SyncClient,
  options: ObserveOptions<T, S> | Readable<ObserveOptions<T, S>>
): readonly [
  <V>(select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V) => Readable<V>,
  QueryObserverControls<T>
];
export function createSyncQuery<T, S = T>(
  clientOrOptions:
    | SyncClient
    | ObserveOptions<T, S>
    | Readable<ObserveOptions<T, S>>,
  maybeOptions?: ObserveOptions<T, S> | Readable<ObserveOptions<T, S>>
): readonly [
  <V>(select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V) => Readable<V>,
  QueryObserverControls<T>
] {
  const hasExplicitClient = arguments.length >= 2;
  const client = hasExplicitClient
    ? (clientOrOptions as SyncClient)
    : getSyncClient();
  const options = (hasExplicitClient ? maybeOptions : clientOrOptions) as
    | ObserveOptions<T, S>
    | Readable<ObserveOptions<T, S>>;
  if (!client) {
    throw new Error(MISSING_CLIENT_MESSAGE);
  }
  if (typeof client.observe !== 'function') {
    throw new Error(
      'This sync client has no observe(); align the @stateref/sync versions of the bundles on this page.'
    );
  }
  let observer: QueryObserver<T, S> | undefined;
  let initial!: ObserveOptions<T, S>;
  let stop: Unsubscriber | undefined;
  if (options && typeof options === 'object' && 'subscribe' in options) {
    // Svelte's store contract delivers its current value synchronously.
    // Use this same subscription for updates, so start/stop run only once.
    stop = options.subscribe(next => {
      initial = next;
      observer?.setOptions(next);
    });
  } else initial = options as ObserveOptions<T, S>;
  try {
    observer = client.observe(initial);
    if (stop) onDestroy(stop);
    return [connectSvelteView(observer.watch), observer.controls];
  } catch (error) {
    stop?.();
    throw error;
  }
}
