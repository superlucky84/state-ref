/**
 * Regression & hardening tests for docs/perf-optimization
 * (`T-PERF-01`, `T-PERF-02`, `T-PERF-03`).
 */
import { create, lens } from '@/index';
import type { PathNode } from '@/path';
import { DEFERRED_CONNECT } from '@/internal/ref-connection-key';
import { observeStore } from '@/devtools';
import type { StoreEvent } from '@/devtools';

const countNodes = (node: PathNode): number => {
  let total = 1;
  node.children?.forEach(child => {
    total += countNodes(child);
  });
  return total;
};

if (import.meta.vitest) {
  const { describe, it, expect } = import.meta.vitest;

  describe('T-PERF-01 / T-PERF-02: Lens and read/write hot-path invariants', () => {
    it('does not materialize leaf PathNodes for callbackless .value reads (DC-14)', () => {
      const { watch, pathRoot } = create({
        items: Array.from({ length: 100 }, (_, i) => i),
      });
      const ref = watch();

      let sum = 0;
      for (let i = 0; i < 100; i += 1) {
        sum += ref.items[i].value;
      }

      expect(sum).toBe(4950);
      // Only pathRoot -> root -> items should exist; the 100 leaf indices are never subscribed.
      expect(countNodes(pathRoot)).toBe(3);
    });

    it('keeps public lens().get() and lens().set(v)(obj) semantics identical', () => {
      const data = { a: { b: [10, 20, 30] }, c: null as null | { d: number } };
      const b1 = lens<typeof data>().chain('a').chain('b').chain(1);
      expect(b1.get(data)).toBe(20);

      const updated = b1.set(99)(data);
      expect(updated.a.b).toEqual([10, 99, 30]);
      expect(data.a.b).toEqual([10, 20, 30]);
      expect(updated.c).toBe(data.c);

      const missing = lens<typeof data>().chain('c').chain('d');
      expect(missing.get(data)).toBeUndefined();
      expect(() => missing.set(1)(data)).toThrow(
        'Cannot write to "c.d": "c" is null, not an object.'
      );
    });

    it('preserves sibling length notification and non-numeric fast-path', () => {
      const { watch } = create({ items: [1, 2], count: 0 });
      const ref = watch();
      let len = -1;
      let lenRuns = 0;

      watch(s => {
        len = s.items.length.value;
        lenRuns += 1;
      });
      expect(len).toBe(2);
      expect(lenRuns).toBe(1);

      // Non-numeric sibling write does not wake length subscriber
      ref.count.value = 1;
      expect(lenRuns).toBe(1);

      // Numeric index write growing array wakes length subscriber
      ref.items[2].value = 3;
      expect(len).toBe(3);
      expect(lenRuns).toBe(2);
    });
  });

  describe('T-PERF-03: shared PROXY_HANDLER & ProxyTarget invariants', () => {
    it('never leaks internal ProxyTarget slots and allows state keys with the same names', () => {
      const { watch } = create({ onlyOther: 1 });
      const ref = watch();

      for (const slot of ['x', 'p', 'g', 'n', 'l', 'c']) {
        expect(slot in ref).toBe(false);
        expect(Object.getOwnPropertyDescriptor(ref, slot)).toBeUndefined();
      }
      expect(Object.keys(ref)).toEqual(['onlyOther']);
      expect(Object.keys({ ...ref })).toEqual(['onlyOther']);
      expect(JSON.stringify(ref)).toBe('{"onlyOther":1}');

      const colliding = create({ x: 10, p: 20, c: { n: 30 } }).watch();
      expect(colliding.x.value).toBe(10);
      expect(colliding.p.value).toBe(20);
      expect(colliding.c.n.value).toBe(30);
      expect(Object.keys(colliding)).toEqual(['x', 'p', 'c']);
      expect(colliding.c).toBe(colliding.c);
      colliding.c.n.value = 99;
      expect(colliding.c.n.value).toBe(99);
    });

    it('preserves NODE_INSPECT, NAVI, TYPE and Symbol.toStringTag via traps', () => {
      const { watch } = create({ user: { age: 42 } });
      const ref = watch();
      const inspectFn = (ref.user.age as any)[
        Symbol.for('nodejs.util.inspect.custom')
      ];
      expect(inspectFn()).toEqual({
        navi: 'root.user.age',
        type: 'number',
        value: 42,
      });
      expect(Object.prototype.toString.call(ref.user.age)).toBe(
        '[object root.user.age]'
      );
      expect((ref.user.age as any)[Symbol.for('state-ref.navi')]).toBe(
        'root.user.age'
      );
      expect((ref.user.age as any)[Symbol.for('state-ref.type')]).toBe(
        'number'
      );
    });
  });

  describe('T-PERF-07: DEFERRED_CONNECT seam hardening', () => {
    it('keeps zero leaf PathNodes before attach(), detects pre-attach writes, and stays dead after detach()', () => {
      const { watch, pathRoot } = create({
        a: 1,
        b: 2,
        items: Array.from({ length: 50 }, (_, i) => i),
      });
      const writer = watch();
      const factory = (watch as any)[DEFERRED_CONNECT] as () => {
        ref: ReturnType<typeof watch>;
        getRoot: () => unknown;
        attach: (onChange: () => void) => {
          changed: boolean;
          detach: () => void;
        };
      };

      // Pre-attach reads (SSR-like) must not materialize leaf PathNodes
      const ssrConn = factory();
      for (let i = 0; i < 50; i += 1) {
        expect(ssrConn.ref.items[i].value).toBe(i);
      }
      expect(countNodes(pathRoot)).toBe(3);

      // Unrelated pre-attach write -> changed === false
      const conn1 = factory();
      expect(conn1.ref.a.value).toBe(1);
      writer.b.value = 20;
      let notifications = 0;
      const attached1 = conn1.attach(() => {
        notifications += 1;
      });
      expect(attached1.changed).toBe(false);

      // Post-attach write -> notifies
      writer.a.value = 10;
      expect(notifications).toBe(1);

      // Detach stops future notifications and reading after detach cannot resurrect (CI-30)
      attached1.detach();
      expect(conn1.ref.a.value).toBe(10);
      writer.a.value = 11;
      expect(notifications).toBe(1);

      // Related pre-attach write -> changed === true
      const conn2 = factory();
      expect(conn2.ref.a.value).toBe(11);
      writer.a.value = 12;
      const attached2 = conn2.attach(() => {
        notifications += 1;
      });
      expect(attached2.changed).toBe(true);
      attached2.detach();
    });

    it('emits DevTools subscription lifecycle events for DEFERRED_CONNECT', async () => {
      const { watch } = create({ n: 0 });
      const writer = watch();
      const events: StoreEvent[] = [];
      const obs = observeStore(watch, event => events.push(event));

      const factory = (watch as any)[DEFERRED_CONNECT];
      const conn = factory();
      expect(conn.ref.n.value).toBe(0);
      const { detach } = conn.attach(() => {});

      await Promise.resolve();
      expect(events.some(e => e.type === 'subscription-run')).toBe(true);
      expect(events.some(e => e.type === 'subscription-changed')).toBe(true);
      expect(obs.subscriptions().length).toBe(1);

      writer.n.value = 1;
      detach();
      await Promise.resolve();

      expect(events.some(e => e.type === 'subscription-ended')).toBe(true);
      expect(obs.subscriptions().length).toBe(0);
      obs.disconnect();
    });

    it('cleans up partial subscriptions when attach() hits a throwing getter', () => {
      const { watch } = create<{ ok: number; bad: { v: number } }>({
        ok: 1,
        bad: { v: 2 },
      });
      const writer = watch();
      const conn = (watch as any)[DEFERRED_CONNECT]();

      expect(conn.ref.ok.value).toBe(1);
      expect(conn.ref.bad.v.value).toBe(2);

      // Replace `bad` with a throwing getter before attach()
      const broken = {};
      Object.defineProperty(broken, 'v', {
        enumerable: true,
        get() {
          throw new Error('boom-getter');
        },
      });
      writer.bad.value = broken as any;

      let calls = 0;
      expect(() =>
        conn.attach(() => {
          calls += 1;
        })
      ).toThrow('boom-getter');

      // Earlier `ok` path must have been rolled back and must not notify
      writer.ok.value = 99;
      expect(calls).toBe(0);
    });

    it('restores recorded deps if trackDeps onChange() throws', () => {
      const { watch } = create({ a: 1 }, { trackDeps: true });
      const writer = watch();
      const conn = (watch as any)[DEFERRED_CONNECT]();
      expect(conn.ref.a.value).toBe(1);

      let failOnce = true;
      let calls = 0;
      const errSpy = import.meta
        .vitest!.vi.spyOn(console, 'error')
        .mockImplementation(() => {});
      try {
        const first = conn.attach(() => {
          calls += 1;
          if (failOnce) {
            failOnce = false;
            throw new Error('boom-onchange');
          }
        });

        writer.a.value = 2;
        expect(calls).toBe(1);
        first.detach();

        // Re-attaching without a re-render must still have `a` recorded
        const second = conn.attach(() => {
          calls += 1;
        });
        expect(second.changed).toBe(true);
        writer.a.value = 3;
        expect(calls).toBe(2);
        second.detach();
      } finally {
        errSpy.mockRestore();
      }
    });
  });
}
