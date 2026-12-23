import type { StoreRenderList } from '@/types';
import { pathToString } from '@/path';
import type { PathNode } from '@/path';

/**
 * Matches a stack where `Symbol.iterator` was read by a React function that is
 * about to draw what it reads (React 18.0 - 19.3, client then server).
 *
 * React asks an object child for its iterator, either itself or through
 * `getIteratorFn`. So do React 18's element creation (`<Field>{ref}</Field>`
 * hands the ref over, which is fine), `React.Children`, and application code
 * with `[...ref.items]`. Who asks is the only difference, and reading the
 * stack is the only way to know. `createChild` and its siblings ask too, but
 * wrap the answer in a fragment that reaches `reconcileChildFibers` anyway.
 *
 * It misses rather than guesses. Nothing is reported when `React.Children`
 * has already flattened the ref away, for a React 19 `<title>`, or when the
 * stack is unusable: a renamed or minified React, a tiny
 * `Error.stackTraceLimit`, a custom `Error.prepareStackTrace`.
 */
const DRAWN =
  /(\bget[ @]|getIteratorFn).*\n.*(reconcileChildFibers|renderNodeDestructive|retryNode)/;

const reported = new WeakMap<StoreRenderList<any>, Set<string>>();

/**
 * Reports a stateRef that React is drawing instead of its value.
 *
 * React says nothing useful about `<p>{ref.name}</p>`: a ref answers
 * `Symbol.iterator` at every path, so a single value is taken for an empty
 * list and drawn as nothing. A ref to an array yields more refs, which some
 * React 19 builds go on to throw on, naming a path nobody wrote.
 *
 * Once per path and store. Numeric segments are left out of the comparison,
 * or a long list would report the same line of JSX once per row. Checking
 * that first also keeps a reported ref from paying for a stack every render.
 */
export function diagnosticRender(
  subscriptions: StoreRenderList<any>,
  parent: PathNode,
  segment: string | symbol | null
) {
  const path = pathToString(parent, segment);
  const place = path.replace(/\.\d+\b/g, '');
  const places = reported.get(subscriptions) || new Set();
  if (places.has(place) || !DRAWN.test(new Error().stack || '')) return;
  reported.set(subscriptions, places.add(place));

  console.warn(
    // Below the store itself, "root." is a prefix the application never spells.
    `Got a stateRef at "${
      path.slice(5) || path
    }" in JSX. React cannot draw it: read it with ".value".`
  );
}
