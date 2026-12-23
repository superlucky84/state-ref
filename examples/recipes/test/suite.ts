import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { client } from '../src/account-form';
import { queryDefaults } from './query-defaults';
import { startServer } from './server';

export type Mounted = Readonly<{
  root: HTMLElement;
  setId: (id: number) => void;
  close: () => void;
}>;

export function host() {
  const root = document.createElement('div');
  document.body.append(root);
  return root;
}

/**
 * The recipes of `skills/state-ref/examples/adoption-recipes.md`, run the way a
 * user meets them. `scripts/check-recipes.mjs` keeps the document equal to the
 * files under `src/`, so what passes here is what the document says to copy.
 */
export function testRecipes(name: string, mount: (id: number) => Mounted) {
  Object.defineProperty(document, 'visibilityState', { value: 'visible' });

  let server: ReturnType<typeof startServer>;
  let id = 0;
  const open: Mounted[] = [];
  const errors: unknown[] = [];
  const collect = (event: unknown) => errors.push(event);

  beforeEach(() => {
    server = startServer();
    server.add(++id);
    errors.length = 0;
    process.on('unhandledRejection', collect);
    window.addEventListener('error', collect);
    vi.spyOn(console, 'error').mockImplementation((...args) => {
      errors.push(args);
    });
    vi.spyOn(console, 'warn').mockImplementation((...args) => {
      errors.push(args);
    });
  });

  afterEach(async () => {
    delete queryDefaults.staleTime;
    open.splice(0).forEach(app => app.close());
    await new Promise(done => setTimeout(done, 5));
    document.body.replaceChildren();
    process.off('unhandledRejection', collect);
    window.removeEventListener('error', collect);
    vi.restoreAllMocks();
    expect(errors).toEqual([]);
  });

  describe(name, () => {
    let app: Mounted;
    const input = (label: string) =>
      [...app.root.querySelectorAll('label')]
        .find(item => item.textContent!.trim().startsWith(label))!
        .querySelector('input')!;
    const button = (label: string) =>
      [...app.root.querySelectorAll('button')].find(
        item => item.textContent!.trim() === label
      );
    const text = () => app.root.textContent!.replace(/\s+/g, ' ').trim();
    const status = () =>
      app.root.querySelector('[role=status]')!.textContent!.trim();
    const locked = () => app.root.querySelector('fieldset')!.disabled;
    const wait = (check: () => void) => vi.waitFor(check, { interval: 2 });
    /** A user's keystroke: the DOM value, then the event. */
    const type = (label: string, value: string) => {
      const field = input(label);
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      )!.set!.call(field, value);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const typed = async (label: string, value: string) => {
      type(label, value);
      await wait(() => expect(button('Save')!.disabled).toBe(false));
      expect(input(label).value).toBe(value);
    };
    /** The user comes back to the tab: the client reads in the background. */
    const refocus = async () => {
      const before = server.reads.length;
      window.dispatchEvent(new Event('focus'));
      await wait(() => expect(server.reads.length).toBeGreaterThan(before));
      await new Promise(done => setTimeout(done, 5));
    };
    const ready = async (mounted = mount(id)) => {
      app = mounted;
      if (!open.includes(app)) open.push(app);
      await wait(() => expect(input('Name')).toBeTruthy());
    };

    it('keeps what the user typed when a background read arrives', async () => {
      await ready();
      expect(input('Name').value).toBe('Kim');
      expect(button('Save')!.disabled).toBe(true);

      await typed('Name', 'Lee');
      server.change(id, { address: { city: 'Busan' } });
      await refocus();
      await wait(() => expect(input('City').value).toBe('Busan'));
      expect(input('Name').value).toBe('Lee');
      expect(app.root.querySelector('ul')).toBeNull();

      button('Cancel')!.click();
      await wait(() => expect(input('Name').value).toBe('Kim'));
      expect(status()).toBe('');
      expect(input('City').value).toBe('Busan');
      expect(button('Save')!.disabled).toBe(true);
    });

    it('sends only the changed fields and locks the form until it is read back', async () => {
      await ready();
      await typed('City', 'Busan');
      server.change(id, { name: 'Park' }); // not known to this form yet
      let release!: () => void;
      server.hold = new Promise(done => (release = done));
      button('Save')!.click();
      await wait(() => expect(locked()).toBe(true));
      expect(status()).toBe('Saving...');
      release();
      await wait(() => expect(status()).toBe('Saved.'));
      expect(server.patches).toEqual([{ address: { city: 'Busan' } }]);
      expect(server.get(id).address).toEqual({ city: 'Busan', zip: '01' });
      expect(input('Name').value).toBe('Park');
      expect(locked()).toBe(false);
      expect(button('Save')!.disabled).toBe(true);
      await typed('City', 'Daegu');
      await wait(() => expect(status()).toBe(''));
    });

    it('shows what the server kept, not a conflict with the own save', async () => {
      server.normalize = account => ({ ...account, name: account.name.trim() });
      await ready();
      await typed('Name', '  Lee ');
      button('Save')!.click();
      await wait(() => expect(status()).toBe('Saved.'));
      expect(input('Name').value).toBe('Lee');
      expect(app.root.querySelector('ul')).toBeNull();
      expect(button('Save')!.disabled).toBe(true);
    });

    it('keeps refused edits and sends the same patch again', async () => {
      server.mode = 'refuse';
      await ready();
      await typed('Name', 'Lee');
      button('Save')!.click();
      await wait(() => expect(status()).toContain('refused'));
      expect(input('Name').value).toBe('Lee');
      expect(button('Save')!.disabled).toBe(false);

      server.mode = 'ok';
      button('Save')!.click();
      await wait(() => expect(status()).toBe('Saved.'));
      expect(server.patches).toEqual([{ name: 'Lee' }, { name: 'Lee' }]);

      server.mode = 'refuse';
      await typed('Name', 'Park');
      button('Save')!.click();
      await wait(() => expect(status()).toContain('refused'));
      button('Cancel')!.click();
      await wait(() => expect(status()).toBe(''));
      expect(input('Name').value).toBe('Lee');
    });

    it('settles a save whose answer was lost by reading', async () => {
      server.mode = 'answer-lost';
      await ready();
      await typed('Name', 'Lee');
      button('Save')!.click();
      await wait(() => expect(status()).toBe('Saved.'));
      expect(server.patches).toHaveLength(1);
      expect(button('Save')!.disabled).toBe(true);
    });

    /** Waits of a second or more (the client's retry delays) pass 100x faster. */
    const hurry = () => {
      const real = globalThis.setTimeout;
      vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
        run: () => void,
        ms = 0
      ) => real(run, ms >= 1000 ? ms / 100 : ms)) as typeof setTimeout);
    };

    it('keeps the edits while offline and saves them later', async () => {
      await ready();
      await typed('Name', 'Lee');
      server.mode = 'offline';
      server.readable = false;
      hurry();
      button('Save')!.click();
      await wait(() => expect(status()).toContain('Could not confirm'));
      expect(input('Name').value).toBe('Lee');
      server.mode = 'ok';
      server.readable = true;
      button('Save')!.click();
      await wait(() => expect(status()).toBe('Saved.'));
      expect(server.get(id).name).toBe('Lee');
    });

    it('settles a save that could not be read back at once', async () => {
      server.normalize = account => ({ ...account, name: account.name.trim() });
      await ready();
      await typed('Name', ' Lee ');
      server.readable = false;
      hurry();
      button('Save')!.click();
      await wait(() => expect(server.patches).toHaveLength(1));
      const before = server.reads.length;
      // The read of the save gives up after 4 tries; the next one succeeds.
      await wait(() => expect(server.reads.length).toBeGreaterThan(before + 3));
      server.readable = true;
      await wait(() => expect(status()).toBe('Saved.'));
      expect(input('Name').value).toBe('Lee');
      expect(app.root.querySelector('ul')).toBeNull();
      expect(button('Save')!.disabled).toBe(true);
    });

    it('lets the user settle a field both sides changed', async () => {
      await ready();
      await typed('Name', 'Lee');
      await typed('City', 'Busan');
      server.change(id, { name: 'Park', address: { city: 'Daegu' } });
      await refocus();
      await wait(() => expect(text()).toContain('name is now Park.'));
      expect(text()).toContain('address.city is now Daegu.');
      expect(input('Name').value).toBe('Lee');
      expect(button('Save')!.disabled).toBe(true);

      server.change(id, { name: 'Choi' }); // while the choice is on screen
      await refocus();
      await wait(() => expect(text()).toContain('name is now Choi.'));

      const pick = (field: string, choice: string) =>
        [...app.root.querySelectorAll('li')]
          .find(item => item.textContent!.trim().startsWith(field))!
          .querySelectorAll('button')
          [choice === 'theirs' ? 0 : 1].click();
      pick('name', 'theirs');
      await wait(() => expect(input('Name').value).toBe('Choi'));
      pick('address.city', 'mine');
      await wait(() => expect(button('Save')!.disabled).toBe(false));
      expect(app.root.querySelector('ul')).toBeNull();
      button('Save')!.click();
      await wait(() => expect(status()).toBe('Saved.'));
      expect(server.patches).toEqual([{ address: { city: 'Busan' } }]);
      expect(server.get(id).name).toBe('Choi');
    });

    it('fills a nested object the server left out', async () => {
      server.change(id, { address: null });
      await ready();
      expect(input('City').value).toBe('');
      await typed('City', 'Busan');
      button('Save')!.click();
      await wait(() => expect(status()).toBe('Saved.'));
      expect(server.get(id).address).toEqual({ city: 'Busan' });

      await typed('City', 'Daegu');
      server.change(id, { address: null });
      await refocus();
      await wait(() => expect(text()).toContain('address.city is now (empty)'));
      button('Keep mine')!.click();
      await wait(() => expect(button('Save')!.disabled).toBe(false));
      button('Save')!.click();
      await wait(() => expect(status()).toBe('Saved.'));
      expect(server.get(id).address).toEqual({ city: 'Daegu' });
    });

    it('turns a 412 into a conflict the user can settle', async () => {
      await ready();
      await typed('Name', 'Lee');
      server.change(id, { name: 'Park' });
      server.mode = 'stale';
      button('Save')!.click();
      await wait(() => expect(text()).toContain('name is now Park.'));
      expect(input('Name').value).toBe('Lee');
      expect(server.get(id).name).toBe('Park');
    });

    it('opens the other record when the id changes and closes on unmount', async () => {
      server.add(id + 1, { name: 'Other' });
      await ready();
      await typed('Name', 'Lee');
      app.setId(id + 1);
      await wait(() => expect(input('Name')?.value).toBe('Other'));
      expect(button('Save')!.disabled).toBe(true);
      await typed('Name', 'New');
      app.setId(id);
      await wait(() => expect(input('Name')?.value).toBe('Kim'));

      app.close();
      open.splice(0);
      await new Promise(done => setTimeout(done, 5));
      const before = server.reads.length;
      window.dispatchEvent(new Event('focus'));
      await new Promise(done => setTimeout(done, 5));
      expect(server.reads).toHaveLength(before);
      id += 1;
    });

    it('switches between records that are fresh in the cache', async () => {
      queryDefaults.staleTime = 60_000;
      server.add(id + 1, { name: 'Other' });
      await ready();
      app.setId(id + 1);
      await wait(() => expect(input('Name')?.value).toBe('Other'));
      app.setId(id); // both are cached now, so nothing waits for the network
      await wait(() => expect(input('Name')?.value).toBe('Kim'));
      await typed('Name', 'Lee');
      button('Save')!.click();
      await wait(() => expect(status()).toBe('Saved.'));
      expect(server.get(id).name).toBe('Lee');
      expect(server.get(id + 1).name).toBe('Other');
      id += 1;
    });

    it('keeps the edits of a second form while the first one saves', async () => {
      await ready();
      const first = app;
      await typed('Name', 'Lee');
      await ready(mount(id));
      await typed('Name', 'Park');
      let release!: () => void;
      server.hold = new Promise(done => (release = done));
      first.root.querySelector('button')!.click();
      await wait(() => expect(server.patches).toHaveLength(1));
      button('Save')!.click();
      await wait(() => expect(status()).toContain('Another form is saving'));
      expect(locked()).toBe(false);
      expect(server.patches).toHaveLength(1);
      expect(input('Name').value).toBe('Park');
      release();
      await wait(() => expect(text()).toContain('name is now Lee.'));
    });

    it('may be closed while loading and while saving', async () => {
      app = mount(id);
      app.close();
      await new Promise(done => setTimeout(done, 5));

      server.mode = 'refuse';
      await ready();
      await typed('Name', 'Lee');
      let release!: () => void;
      server.hold = new Promise(done => (release = done));
      button('Save')!.click();
      await wait(() => expect(server.patches).toHaveLength(1));
      app.close();
      open.splice(0);
      release();
      await wait(() => expect(client.inspectMutations()).toEqual([]));
    });

    it('opens again while its own save is still running', async () => {
      await ready();
      await typed('Name', 'Lee');
      let release!: () => void;
      server.hold = new Promise(done => (release = done));
      button('Save')!.click();
      await wait(() => expect(server.patches).toHaveLength(1));
      app.close();
      open.splice(0);

      app = mount(id); // closed again before the save ends
      await new Promise(done => setTimeout(done, 5));
      expect(text()).toBe('Loading...');
      app.close();
      app = mount(id);
      open.push(app);
      await new Promise(done => setTimeout(done, 5));
      expect(text()).toBe('Loading...');
      release();
      await wait(() => expect(input('Name')?.value).toBe('Lee'));
      expect(button('Save')!.disabled).toBe(true);
      server.hold = null;
      await typed('Name', 'Park');
      button('Save')!.click();
      await wait(() => expect(status()).toBe('Saved.'));
      expect(server.get(id).name).toBe('Park');
    });

    it('says so when the account cannot be read, and tries again', async () => {
      hurry();
      server.readable = false;
      app = mount(id);
      open.push(app);
      await wait(() => expect(text()).toContain('Could not load'));
      button('Try again')!.click();
      await wait(() => expect(text()).toBe('Loading...'));
      await wait(() => expect(text()).toContain('Could not load'));
      server.readable = true;
      button('Try again')!.click();
      await wait(() => expect(input('Name')?.value).toBe('Kim'));
      await typed('Name', 'Lee');
    });
  });
}
