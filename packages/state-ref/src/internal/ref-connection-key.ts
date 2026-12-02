/** Shared across the core and optional entry points, including separate UMDs. */
export const REF_CONNECTION = Symbol.for('state-ref.ref-link');

/** Identity only: helpers and pending shared refs have no core connection. */
export const REF_IDENTITY = Symbol.for('state-ref.ref');

/** Internal mount-deferred subscription seam for framework connectors (DC-PERF-03). */
export const DEFERRED_CONNECT = Symbol.for('state-ref.deferred-connect');
