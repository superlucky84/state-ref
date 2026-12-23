import { useState } from 'react';
import { connectReact } from '@stateref/connect-react';
import type { StateRefStore, Watch } from 'state-ref';

/** Reads a watch that exists only at run time. It keeps the first one. */
export function useWatch<T>(watch: Watch<T>) {
  const [useBound] = useState(() => connectReact(watch));
  return useBound();
}

/**
 * `ref.value = value`, outside the component: the React hooks lint rules
 * report an assignment inside one as a mutation.
 */
export function write<T>(ref: StateRefStore<T>, value: T) {
  ref.value = value;
}
