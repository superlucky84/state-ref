/**
 * Which readers of `Symbol.iterator` count as React drawing a ref (issue #32).
 *
 * `connect-react` checks this against the real React, but only the version the
 * workspace pins. The stacks here follow the readers of the others, so a
 * change to the match cannot drop them unnoticed. The Firefox and Safari ones
 * are written from the format alone, not taken from those browsers.
 */
import { createStore } from '@/index';

if (import.meta.vitest) {
  const { describe, it, expect, beforeEach, afterEach, vi } = import.meta
    .vitest;

  /** The frames above the reader, in V8's format. */
  const trap = [
    'Error',
    '    at diagnosticRender (state-ref.development.mjs:1:1)',
    '    at Object.get (state-ref.development.mjs:1:1)',
  ];
  /** A draft or sync ref adds the trap of its own proxy. */
  const wrapped = [
    ...trap,
    '    at Reflect.get (<anonymous>)',
    '    at Object.get (index.mjs:1:1)',
  ];
  const v8 = (...names: string[]) =>
    names.map(name => `    at ${name} (react-dom.js:1:1)`);
  const gecko = (...names: string[]) =>
    names.map(name => `${name}@http://localhost/react-dom.js:1:1`);

  let warn: ReturnType<typeof vi.spyOn>;
  let stacks = 0;

  /** Reads the iterator of `ref` as if from `stack`. */
  const readFrom = (stack: string[], ref: any, key: any = Symbol.iterator) => {
    vi.stubGlobal(
      'Error',
      class {
        stack = stack.join('\n');
        constructor() {
          stacks += 1;
        }
      }
    );
    void ref[key];
    vi.unstubAllGlobals();
  };
  const name = () => createStore({ user: { name: 'Lee' } })().user.name;

  beforeEach(() => {
    stacks = 0;
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    warn.mockRestore();
  });

  describe('a ref read by the part of React that draws', () => {
    it.each([
      ['client 18', [...trap, ...v8('getIteratorFn', 'reconcileChildFibers')]],
      [
        'client 19',
        [...trap, ...v8('getIteratorFn', 'reconcileChildFibersImpl')],
      ],
      [
        'server 18.0',
        [...trap, ...v8('getIteratorFn', 'renderNodeDestructive')],
      ],
      [
        'server 18.2',
        [...trap, ...v8('getIteratorFn', 'renderNodeDestructiveImpl')],
      ],
      ['server 19.0', [...trap, ...v8('retryNode', 'renderNodeDestructive')]],
      ['server 19.3', [...trap, ...v8('getIteratorFn', 'retryNode')]],
      [
        'a wrapped ref',
        [...wrapped, ...v8('getIteratorFn', 'reconcileChildFibersImpl')],
      ],
      ['a wrapped ref, server 19.0', [...wrapped, ...v8('retryNode')]],
      [
        'Firefox and Safari',
        gecko(
          'diagnosticRender',
          'get',
          'getIteratorFn',
          'reconcileChildFibers'
        ),
      ],
      [
        'Firefox and Safari, no helper',
        gecko('diagnosticRender', 'get', 'retryNode'),
      ],
    ])('is reported: %s', (_, stack) => {
      readFrom(stack, name());

      expect(warn.mock.calls).toEqual([
        [
          'Got a stateRef at "user.name" in JSX. React cannot draw it: read it with ".value".',
        ],
      ]);
    });
  });

  describe('a ref read by anything else', () => {
    it.each([
      [
        'element creation, React 18',
        [...trap, ...v8('getIteratorFn', 'validateChildKeys', 'jsxDEV')],
      ],
      [
        'React.Children',
        [...trap, ...v8('getIteratorFn', 'mapIntoArray', 'mapChildren')],
      ],
      [
        'a component spreading a list while the server renders it',
        [...trap, ...v8('App', 'renderWithHooks', 'renderNodeDestructive')],
      ],
      ['no usable stack', []],
    ])('is not: %s', (_, stack) => {
      readFrom(stack, name());

      expect(warn).not.toHaveBeenCalled();
    });

    /**
     * React asks every object child for `$$typeof` at least twice while
     * creating an element. Taking a stack there made correct code that passes
     * refs as children seven times slower to render.
     */
    it('takes no stack for $$typeof, which correct code answers constantly', () => {
      const drawing = [...trap, ...v8('reconcileChildFibersImpl')];
      readFrom(drawing, name(), '$$typeof');

      expect(stacks).toBe(0);
      expect(warn).not.toHaveBeenCalled();
    });

    it('takes one stack for a ref it has reported', () => {
      const drawing = [
        ...trap,
        ...v8('getIteratorFn', 'reconcileChildFibersImpl'),
      ];
      const ref = name();
      readFrom(drawing, ref);
      readFrom(drawing, ref);

      expect(stacks).toBe(1);
      expect(warn).toHaveBeenCalledTimes(1);
    });
  });
}
