import { inject, provide, watch } from 'vue';
import type { App, InjectionKey, Ref } from 'vue';
import type {
  ObserveOptions,
  QueryDisplayRef,
  QueryDisplayState,
  QueryObserverControls,
  SyncClient,
} from '@stateref/sync';
import { connectVueView } from './index';

const SYNC_CLIENT_KEY = Symbol.for(
  '@stateref/connect-vue/sync-client'
) as InjectionKey<SyncClient>;
const MISSING_CLIENT_MESSAGE =
  'No SyncClient found in Vue context. Call provideSyncClient(client), install SyncClientPlugin with app.use(SyncClientPlugin, { client }), or pass a client to useSyncQuery(client, options).';

export type SyncClientPluginOptions = Readonly<{
  client: SyncClient;
}>;

/** Vue plugin that provides a SyncClient to an app instance (SPA or SSR). */
export const SyncClientPlugin = {
  install(app: App, options: SyncClientPluginOptions): void {
    if (!options?.client) {
      throw new Error(
        'SyncClientPlugin requires { client }: app.use(SyncClientPlugin, { client }).'
      );
    }
    app.provide(SYNC_CLIENT_KEY, options.client);
  },
};

/** Provide a SyncClient to descendant components from a component setup(). */
export function provideSyncClient(client: SyncClient): void {
  provide(SYNC_CLIENT_KEY, client);
}

/** Read the nearest SyncClient provided via provideSyncClient or SyncClientPlugin. */
export function useSyncClient(): SyncClient {
  const client = inject(SYNC_CLIENT_KEY, undefined);
  if (!client) {
    throw new Error(MISSING_CLIENT_MESSAGE);
  }
  return client;
}

/** Observe a query in the current Vue scope. Read reactive options in a getter. */
export function useSyncQuery<T, S = T>(
  options: ObserveOptions<T, S> | (() => ObserveOptions<T, S>)
): readonly [
  <V>(
    select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V
  ) => Readonly<Ref<V>>,
  QueryObserverControls<T>
];
export function useSyncQuery<T, S = T>(
  client: SyncClient,
  options: ObserveOptions<T, S> | (() => ObserveOptions<T, S>)
): readonly [
  <V>(
    select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V
  ) => Readonly<Ref<V>>,
  QueryObserverControls<T>
];
export function useSyncQuery<T, S = T>(
  clientOrOptions:
    | SyncClient
    | ObserveOptions<T, S>
    | (() => ObserveOptions<T, S>),
  maybeOptions?: ObserveOptions<T, S> | (() => ObserveOptions<T, S>)
): readonly [
  <V>(
    select: (ref: QueryDisplayRef<QueryDisplayState<S>>) => V
  ) => Readonly<Ref<V>>,
  QueryObserverControls<T>
] {
  const hasExplicitClient = arguments.length >= 2;
  const client = hasExplicitClient
    ? (clientOrOptions as SyncClient)
    : useSyncClient();
  const options = (hasExplicitClient ? maybeOptions : clientOrOptions) as
    | ObserveOptions<T, S>
    | (() => ObserveOptions<T, S>);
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
    watch(options, next => observer.setOptions(next), { flush: 'pre' });
  }
  return [connectVueView(observer.watch), observer.controls];
}
