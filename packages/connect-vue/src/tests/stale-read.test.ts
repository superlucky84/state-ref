/**
 * A component that reads an unsubscribed ref, such as `watch().name.value`
 * (issue #32). It draws the first value and never follows. The development
 * build of `state-ref` reports it once the value has changed and the component
 * was not drawn again. React has the same file with more cases.
 */
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  ref as vueRef,
  watchEffect,
} from 'vue';
import type { Component } from 'vue';
import { createStore } from 'state-ref';
import { createDraft } from 'state-ref/draft';
import { connectVue, connectVueView } from '@/index';

if (import.meta.vitest) {
  const { describe, it, expect, beforeEach, afterEach, vi } = import.meta
    .vitest;

  const make = () => createStore({ user: { name: 'Lee', age: 38 } });
  const wait = () => new Promise(resolve => setTimeout(resolve, 130));

  let warn: ReturnType<typeof vi.spyOn>;
  let unmount = () => {};
  const mount = (component: Component) => {
    const app = createApp(component);
    const host = document.createElement('div');
    app.mount(host);
    unmount = () => app.unmount();
    return host;
  };

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    unmount();
    warn.mockRestore();
  });

  const Slotted = defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('div', slots.default?.()),
  });

  describe('a component that shows an old value is reported', () => {
    it.each<[string, (read: () => string) => Component]>([
      ['a render function', read => ({ setup: () => () => h('p', read()) })],
      [
        'a slot',
        read => ({ setup: () => () => h(Slotted, null, { default: read }) }),
      ],
      [
        'a computed value',
        read => ({
          setup() {
            const name = computed(read);
            return () => h('p', name.value);
          },
        }),
      ],
    ])('through %s', async (_, component) => {
      const watch = make();
      const host = mount(component(() => watch().user.name.value));
      expect(host.textContent).toBe('Lee');
      await wait();
      expect(warn).not.toHaveBeenCalled();

      watch().user.name.value = 'Kim';
      await wait();
      expect(host.textContent).toBe('Lee');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatch(
        /^"user\.name" changed, but the component that read it was not drawn again:\n\s+at .*stale-read\.test\.ts/
      );
    });
  });

  describe('correct code stays silent', () => {
    it('a connected store, a draft and its status', async () => {
      const watch = make();
      const draft = createDraft(watch().user);
      const host = mount({
        setup() {
          const name = connectVue(watch)(ref => ref.user.name);
          const edited = connectVue(draft.watch)(ref => ref.name);
          const dirty = connectVueView(draft.watchStatus)(
            ref => ref.dirty.value
          );
          return () => h('p', `${name.value} ${edited.value} ${dirty.value}`);
        },
      });
      for (const name of ['Kim', 'Park']) {
        draft.watch().name.value = name;
        await wait();
        watch().user.age.value += 1;
        watch().user.name.value = `Lee ${name}`;
        await wait();
      }

      expect(host.textContent).toBe('Lee Park Park true');
      expect(warn.mock.calls).toEqual([]);
    });

    it('reads in setup, effects, hooks and events', async () => {
      const watch = make();
      const read = () => watch().user.name.value;
      const host = mount({
        setup() {
          const first = read();
          watchEffect(() => void read());
          onMounted(read);
          return () => h('p', { onClick: read }, first);
        },
      });
      host.querySelector('p')!.click();
      watch().user.name.value = 'Kim';
      await wait();

      expect(warn.mock.calls).toEqual([]);
    });

    it('a component that is drawn again by something else', async () => {
      const watch = make();
      const tick = vueRef(0);
      const host = mount({
        setup: () => () => h('p', `${tick.value} ${watch().user.name.value}`),
      });
      for (const name of ['Kim', 'Park']) {
        watch().user.name.value = name;
        tick.value += 1;
        await nextTick();
        await wait();
      }

      expect(host.textContent).toBe('2 Park');
      expect(warn.mock.calls).toEqual([]);
    });
  });
}
