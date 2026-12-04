import {
  Fragment,
  getComponentKey,
  getComponentSubInfo,
  h,
  mount,
  mountCallback,
  mountReadyCallback,
  updateCallback,
  useRenew,
} from 'lithent';
import type {
  CompKey,
  Component,
  FragmentFunction,
  MiddleStateWDomChildren,
  Props,
  WDom,
} from 'lithent';
import { createStore } from 'state-ref';
import type {
  ObserveOptions,
  QueryDisplayRef,
  QueryDisplayState,
  QueryObserver,
  QueryObserverControls,
  SyncClient,
} from '@stateref/sync';
import { connectLithentView } from './index';
import { followDisplayRef } from './display-ref';

const PROVIDER_PROP_SYMBOL = Symbol.for(
  '@stateref/connect-lithent/sync-client-provider'
);
const CLIENT_STACK_SYMBOL = Symbol.for(
  '@stateref/connect-lithent/sync-client-stack'
);
const MISSING_CLIENT_MESSAGE =
  'No SyncClient found in Lithent context. Wrap your tree in <SyncClientProvider client={client}> (or use withSyncClient(client, () => ...) for SSR), or pass a client to createSyncQuery(client, options).';

let pendingDisplayRef: QueryDisplayRef<QueryDisplayState<unknown>> | undefined;

function getPendingDisplayRef<S>(): QueryDisplayRef<QueryDisplayState<S>> {
  if (!pendingDisplayRef) {
    const watch = createStore<QueryDisplayState<unknown>>({
      status: 'pending',
      fetchStatus: 'idle',
      loaded: false,
      error: null,
      updatedAt: null,
      invalidated: false,
      dirty: false,
      conflicts: 0,
      version: 0,
      pending: 0,
      unconfirmed: false,
      data: undefined,
      isPlaceholder: false,
      errorSource: null,
      queryKey: null,
      enabled: true,
    });
    pendingDisplayRef = watch() as unknown as QueryDisplayRef<
      QueryDisplayState<unknown>
    >;
  }
  return pendingDisplayRef as QueryDisplayRef<QueryDisplayState<S>>;
}

function getClientStack(): SyncClient[] {
  const globalStore = globalThis as Record<PropertyKey, unknown>;
  let stack = globalStore[CLIENT_STACK_SYMBOL] as SyncClient[] | undefined;
  if (!stack) {
    stack = [];
    globalStore[CLIENT_STACK_SYMBOL] = stack;
  }
  return stack;
}

function findSyncClientInTree(compKey: CompKey | null): SyncClient | null {
  if (!compKey) return null;
  const vdRef = getComponentSubInfo(compKey, 'vd') as { value?: WDom } | null;
  let current = vdRef?.value;
  const visited = new Set<WDom>();
  while (current && !visited.has(current)) {
    visited.add(current);
    const compProps = current.compProps as
      | Record<PropertyKey, unknown>
      | undefined;
    if (compProps && PROVIDER_PROP_SYMBOL in compProps) {
      return (compProps[PROVIDER_PROP_SYMBOL] as SyncClient) ?? null;
    }
    current = current.getParent?.();
  }
  return null;
}

export type SyncClientProviderProps = Readonly<{
  client: SyncClient;
}>;

export type SyncClientProviderComponent = {
  (
    props: SyncClientProviderProps,
    children?: MiddleStateWDomChildren
  ): Component<SyncClientProviderProps>;
  (props: Props, children?: MiddleStateWDomChildren): Component<Props>;
};

/** Provide a SyncClient to descendant Lithent components in this tree. */
export const SyncClientProvider: SyncClientProviderComponent =
  mount<SyncClientProviderProps>((_renew, props, children) => {
    (props as Record<PropertyKey, unknown>)[PROVIDER_PROP_SYMBOL] =
      props.client;
    return () => {
      (props as Record<PropertyKey, unknown>)[PROVIDER_PROP_SYMBOL] =
        props.client;
      return h(Fragment as FragmentFunction, {}, ...(children ?? []));
    };
  }) as unknown as SyncClientProviderComponent;

const PRE_MOUNT_CLIENT_MESSAGE =
  'SyncClient from <SyncClientProvider> is not ready before mount. Call the accessor returned by useSyncClient() inside mountCallback or event handlers, or wrap rendering in withSyncClient(client, () => ...).';

/** Run a synchronous render scope (such as SSR renderToString) with a SyncClient. */
export function withSyncClient<R>(client: SyncClient, render: () => R): R {
  if (!client) {
    throw new Error(MISSING_CLIENT_MESSAGE);
  }
  const stack = getClientStack();
  stack.push(client);
  try {
    return render();
  } finally {
    stack.pop();
  }
}

/** Return an accessor for the nearest SyncClient provided via SyncClientProvider or withSyncClient. */
export function useSyncClient(): () => SyncClient {
  const stack = getClientStack();
  let resolved: SyncClient | null = stack.length
    ? stack[stack.length - 1]
    : null;
  let mounted = resolved !== null;
  if (!resolved) {
    if (typeof window === 'undefined') {
      throw new Error(MISSING_CLIENT_MESSAGE);
    }
    const myCompKey = getComponentKey();
    mountReadyCallback(() => {
      mounted = true;
      const found = findSyncClientInTree(myCompKey);
      if (!found) {
        throw new Error(MISSING_CLIENT_MESSAGE);
      }
      resolved = found;
    });
  }
  return () => {
    if (!resolved) {
      throw new Error(
        mounted ? MISSING_CLIENT_MESSAGE : PRE_MOUNT_CLIENT_MESSAGE
      );
    }
    return resolved;
  };
}

function assertObservableClient(client: SyncClient): void {
  if (typeof client.observe !== 'function') {
    throw new Error(
      'This sync client has no observe(); align the @stateref/sync versions of the bundles on this page.'
    );
  }
}

/** Create once in a mounter; a getter follows live props, then commits options. */
export function createSyncQuery<T, S = T>(
  options: ObserveOptions<T, S> | (() => ObserveOptions<T, S>)
): readonly [QueryDisplayRef<QueryDisplayState<S>>, QueryObserverControls<T>];
export function createSyncQuery<T, S = T>(
  client: SyncClient,
  options: ObserveOptions<T, S> | (() => ObserveOptions<T, S>)
): readonly [QueryDisplayRef<QueryDisplayState<S>>, QueryObserverControls<T>];
export function createSyncQuery<T, S = T>(
  clientOrOptions:
    | SyncClient
    | ObserveOptions<T, S>
    | (() => ObserveOptions<T, S>),
  maybeOptions?: ObserveOptions<T, S> | (() => ObserveOptions<T, S>)
): readonly [QueryDisplayRef<QueryDisplayState<S>>, QueryObserverControls<T>] {
  const hasExplicitClient = arguments.length >= 2;
  const options = (hasExplicitClient ? maybeOptions : clientOrOptions) as
    | ObserveOptions<T, S>
    | (() => ObserveOptions<T, S>);

  let initialClient: SyncClient | null = null;
  if (hasExplicitClient) {
    if (!clientOrOptions) {
      throw new Error(MISSING_CLIENT_MESSAGE);
    }
    initialClient = clientOrOptions as SyncClient;
  } else {
    const stack = getClientStack();
    const stackClient = stack.length ? stack[stack.length - 1] : null;
    if (stackClient) {
      initialClient = stackClient;
    } else if (typeof window === 'undefined') {
      throw new Error(MISSING_CLIENT_MESSAGE);
    }
  }

  const getter = typeof options === 'function' ? options : null;
  let rendered = getter ? getter() : (options as ObserveOptions<T, S>);
  const renew = useRenew();

  if (initialClient) {
    assertObservableClient(initialClient);
    const observer = initialClient.observe(rendered);
    // Confirm before the connector subscribes, including props changed before mount.
    mountCallback(() => {
      observer.setOptions(getter ? getter() : rendered);
    });
    if (getter) {
      updateCallback(
        () => {
          const next = rendered;
          return () => {
            if (observer.setOptions(next)) queueMicrotask(renew);
          };
        },
        () => {
          rendered = getter();
          return [];
        }
      );
    }
    const view = connectLithentView(observer.watch);
    return [
      followDisplayRef(() =>
        observer.matches(rendered) ? view() : observer.peek(rendered)
      ),
      observer.controls,
    ];
  }

  // Browser CSR under <SyncClientProvider>: child mounters execute before their
  // parent Provider in Lithent, so bind once the WDom parent chain is ready.
  const myCompKey = getComponentKey();
  let observer: QueryObserver<T, S> | null = null;
  let view: (() => QueryDisplayRef<QueryDisplayState<S>>) | null = null;
  const controls: QueryObserverControls<T> = {
    refetch: () =>
      observer
        ? observer.controls.refetch()
        : Promise.reject(new Error('This query observer is not attached.')),
    invalidate: () => {
      observer?.controls.invalidate();
    },
    handle: () => (observer ? observer.controls.handle() : null),
  };

  mountReadyCallback(() => {
    const found = findSyncClientInTree(myCompKey);
    if (!found) {
      throw new Error(MISSING_CLIENT_MESSAGE);
    }
    assertObservableClient(found);
    if (getter) rendered = getter();
    observer = found.observe(rendered);
    mountCallback(() => {
      observer!.setOptions(getter ? getter() : rendered);
    });
    view = connectLithentView(observer.watch);
  });

  if (getter) {
    updateCallback(
      () => {
        const next = rendered;
        return () => {
          if (observer?.setOptions(next)) queueMicrotask(renew);
        };
      },
      () => {
        rendered = getter();
        return [];
      }
    );
  }

  return [
    followDisplayRef(() =>
      observer && view
        ? observer.matches(rendered)
          ? view()
          : observer.peek(rendered)
        : getPendingDisplayRef<S>()
    ),
    controls,
  ];
}
