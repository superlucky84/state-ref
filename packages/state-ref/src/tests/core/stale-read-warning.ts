/**
 * Which stacks count as a component reading an unsubscribed ref while it is
 * drawn (issue #32), and how many are taken.
 *
 * `connect-react` and `connect-vue` check the warning against the real
 * frameworks, but only the versions the workspace pins. The stacks here follow
 * the others, so a change to the match cannot drop them unnoticed. The Firefox
 * and Safari ones are written from the format alone.
 */
import { createStore } from '@/index';

if (import.meta.vitest) {
  const { describe, it, expect, beforeEach, afterEach, vi } = import.meta
    .vitest;

  const v8 = (...names: string[]) =>
    ['component', 'diagnosticRead', 'Object.get', ...names].map(name =>
      name.startsWith('/')
        ? `    at ${name}:3:7`
        : `    at ${name} (http://localhost/src/App.tsx?t=1:3:7)`
    );
  const gecko = (...names: string[]) =>
    ['component', 'diagnosticRead', 'get', ...names].map(
      name => `${name}@http://localhost/src/App.tsx:3:7`
    );
  const drawnNames = ['App', 'renderWithHooks', 'updateFunctionComponent'];
  const drawn = v8(...drawnNames);

  let warn: ReturnType<typeof vi.spyOn>;
  let stacks = 0;
  let limits: unknown[] = [];

  /** Reads `.value` of `ref` as if from `stack`. */
  const readFrom = (
    stack: string[],
    ref: { value: unknown },
    server = false
  ) => {
    class Stack {
      static stackTraceLimit = 10;
      stack = ['Error', ...stack].join('\n');
      constructor() {
        stacks += 1;
        limits.push(Stack.stackTraceLimit);
      }
    }
    vi.stubGlobal('Error', Stack);
    vi.stubGlobal('window', server ? undefined : {});
    void ref.value;
    limits.push(Stack.stackTraceLimit);
    vi.unstubAllGlobals();
    vi.stubGlobal('window', {});
  };
  const make = () => createStore({ user: { name: 'Lee', age: 38 } });
  /** The component of every report. */
  const reports = () =>
    warn.mock.calls.map((call: unknown[]) => String(call[0]).split('\n')[1]);

  beforeEach(() => {
    stacks = 0;
    limits = [];
    vi.useFakeTimers();
    vi.stubGlobal('window', {});
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    warn.mockRestore();
  });

  describe('a component that read an unsubscribed ref and was not drawn again', () => {
    it.each([
      ['React 18', drawn, 'App'],
      [
        'React 19.0',
        v8('App', 'Object.react-stack-bottom-frame', 'renderWithHooks'),
        'App',
      ],
      [
        'React 19.3',
        v8('App', 'Object.react_stack_bottom_frame', 'renderWithHooks'),
        'App',
      ],
      [
        'a helper and a custom hook',
        v8('read', 'Array.map', 'useName', 'App', 'renderWithHooks'),
        'App',
      ],
      [
        'a component without a name',
        v8('/src/createPost.tsx', 'renderWithHooks'),
        '/src/createPost.tsx',
      ],
      ['Vue', v8('Proxy.render', 'renderComponentRoot'), 'Proxy.render'],
      [
        'Firefox and Safari',
        gecko('App', 'react_stack_bottom_frame', 'renderWithHooks'),
        'App',
      ],
    ])('is reported: %s', (_, stack, component) => {
      const watch = make();
      readFrom(stack, watch().user.name);
      watch().user.name.value = 'Kim';
      expect(warn).not.toHaveBeenCalled();
      vi.runAllTimers();

      expect(reports()).toHaveLength(1);
      expect(reports()[0].replace(/^\s*at |[ @:].*$/g, '')).toBe(component);
    });

    /** An error tracker may freeze `Error`, or return the frames as a list. */
    it('is not, and nothing fails, when the stack is not a text', () => {
      const watch = make();
      vi.stubGlobal(
        'Error',
        Object.freeze(
          class {
            stack = drawn;
          }
        )
      );
      expect(watch().user.name.value).toBe('Lee');
      vi.unstubAllGlobals();
    });

    /** What a draft and a query hand out: subscribed, but only to be ended. */
    it('is through the ref of a subscription without parameters', () => {
      const watch = make();
      const { signal } = new AbortController();
      readFrom(drawn, watch(() => signal).user.name);
      watch().user.name.value = 'Kim';
      vi.runAllTimers();

      expect(reports()).toHaveLength(1);
    });

    it.each([
      ['before the change', 0],
      ['right after the change', 1],
    ])('is not, when that subscription ended %s', (_, late) => {
      const watch = make();
      const controller = new AbortController();
      const change = () => (watch().user.name.value += '!');
      readFrom(drawn, watch(() => controller.signal).user.name);
      if (late) change();
      controller.abort();
      if (!late) change();
      vi.runAllTimers();
      expect(warn).not.toHaveBeenCalled();

      // It makes room for the next component that reads the path.
      change();
      vi.runAllTimers();
      readFrom(drawn, watch().user.name);
      change();
      vi.runAllTimers();
      expect(reports()).toHaveLength(1);
    });

    it('is after it had the time to be drawn', () => {
      const watch = make();
      readFrom(drawn, watch().user.name);
      watch().user.name.value = 'Kim';
      vi.advanceTimersByTime(90);
      expect(warn).not.toHaveBeenCalled();
      vi.advanceTimersByTime(20);
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('is once for a path, and for the rows of a list', () => {
      const watch = createStore({ rows: [{ n: 1 }, { n: 2 }] });
      const change = () => {
        for (const row of watch().rows) {
          readFrom(drawn, row.n);
          row.n.value += 1;
        }
        vi.runAllTimers();
      };
      change();
      change();

      expect(warn.mock.calls.map(([text]: unknown[]) => text)).toEqual([
        expect.stringMatching(/^"rows\.0\.n" changed/),
      ]);
    });

    it('is not when the value came back, or is gone', () => {
      const watch = make();
      readFrom(drawn, watch().user.name);
      watch().user.name.value = 'Kim';
      watch().user.name.value = 'Lee';
      vi.runAllTimers();
      watch().user.value = null as never;
      vi.runAllTimers();
      expect(warn).not.toHaveBeenCalled();

      watch().user.value = { name: 'Kim', age: 1 };
      vi.runAllTimers();
      expect(warn).toHaveBeenCalledTimes(1);
    });
  });

  describe('a read that is not a missing subscription', () => {
    it.each([
      ['an effect', v8('App.useEffect', 'commitHookEffectListMount')],
      [
        'a first value',
        v8(
          'App.useState',
          'mountState',
          'Object.useState',
          'App',
          'renderWithHooks'
        ),
      ],
      [
        'a snapshot',
        v8(
          'mountSyncExternalStore',
          'exports.useSyncExternalStore',
          'App',
          'renderWithHooks'
        ),
      ],
      ['the source of a draft', v8('createDraft', 'App', 'renderWithHooks')],
      ['no usable stack', []],
    ])('is not reported: %s', (_, stack) => {
      const watch = make();
      readFrom(stack, watch().user.name);
      watch().user.name.value = 'Kim';
      vi.runAllTimers();

      expect(warn).not.toHaveBeenCalled();
    });

    it.each([
      ['a hot reload', drawn, drawn.map(line => line.replace('t=1', 't=2'))],
      [
        'another line',
        gecko('App', 'renderWithHooks'),
        gecko('App', 'renderWithHooks').map(line => line.replace('3:7', '9:1')),
      ],
    ])(
      'is not reported once the component followed a change: %s',
      (_, first, second) => {
        const watch = make();
        const { name } = watch().user;
        readFrom(first, name);
        readFrom(first, name);
        name.value = 'Kim';
        readFrom(second, name);
        readFrom(second, name);
        vi.runAllTimers();
        // It is not on the screen any more.
        name.value = 'Park';
        vi.runAllTimers();

        expect(warn).not.toHaveBeenCalled();
      }
    );

    /** A connector takes a snapshot, and may never subscribe if it suspends. */
    it('is not reported for a component that has a way to follow', () => {
      const watch = make();
      readFrom(drawn, watch().user.name);
      readFrom(v8('useSyncExternalStore', ...drawnNames), watch());
      watch().user.name.value = 'Kim';
      vi.runAllTimers();

      expect(warn).not.toHaveBeenCalled();
    });

    it('is not reported once the component read through a subscription', () => {
      const watch = make();
      let live!: ReturnType<typeof watch>;
      watch(ref => {
        live = ref;
      });
      readFrom(drawn, watch().user.name);
      readFrom(drawn, live.user.name);
      watch().user.name.value = 'Kim';
      vi.runAllTimers();

      expect(warn).not.toHaveBeenCalled();
    });

    it('is, when only another component reads through a subscription', () => {
      const watch = make();
      let live!: ReturnType<typeof watch>;
      watch(ref => {
        live = ref;
      });
      readFrom(drawn, watch().user.name);
      readFrom(v8('Other', 'renderWithHooks'), live.user.name);
      watch().user.name.value = 'Kim';
      vi.runAllTimers();

      expect(reports()).toHaveLength(1);
    });
  });

  describe('the cost', () => {
    it('is no stack for a subscribed ref, and none on a server', () => {
      const watch = make();
      watch(ref => readFrom(drawn, ref.user.name));
      readFrom(drawn, watch().user.name, true);
      expect(stacks).toBe(0);
    });

    it('is one stack for a component, however often it is drawn', () => {
      const watch = make();
      for (let i = 0; i < 10; i += 1) readFrom(drawn, watch().user.name);
      expect(stacks).toBe(1);
      // Deep enough to reach the component, and put back afterwards.
      expect(limits.slice(0, 2)).toEqual([50, 10]);
    });

    it('is five stacks for a path read outside of components', () => {
      const watch = make();
      const { name } = watch().user;
      for (let i = 0; i < 10; i += 1) readFrom([], name);
      for (let i = 0; i < 10; i += 1) readFrom([], watch().user.name);
      expect(stacks).toBe(5);
    });

    it('is one stack for each subscribed ref beside a noted component', () => {
      const watch = make();
      let live!: ReturnType<typeof watch>;
      watch(ref => {
        live = ref;
      });
      readFrom(drawn, watch().user.name);
      for (let i = 0; i < 10; i += 1)
        readFrom(v8('Other', 'renderWithHooks'), live.user.name);
      expect(stacks).toBe(2);
    });

    it('is about 100 stacks for a path of components that follow', () => {
      const watch = make();
      for (let i = 0; i < 500; i += 1) {
        watch().user.name.value = `Kim ${i}`;
        readFrom(drawn, watch().user.name);
      }
      expect(stacks).toBeGreaterThan(90);
      expect(stacks).toBeLessThan(110);
    });

    it('is 2,000 stacks for a store, after which nothing is reported', () => {
      const watch = createStore({
        rows: Array.from({ length: 2100 }, () => 0),
      });
      const { rows } = watch();
      for (let i = 0; i < 2100; i += 1) readFrom(drawn, rows[i]);
      expect(stacks).toBe(2000);
      rows[0].value = 1;
      vi.runAllTimers();

      expect(warn).not.toHaveBeenCalled();
    });
  });
}
