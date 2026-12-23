import { flushSync, mount, unmount } from 'svelte';
import SvelteHost from './SvelteHost.svelte';
import { host, testRecipes } from './suite';

testRecipes('Svelte', id => {
  const root = host();
  const app = mount(SvelteHost, { target: root, props: { first: id } });
  return {
    root,
    setId: next => flushSync(() => app.setId(next)),
    close: () => void unmount(app),
  };
});
