import { createApp, h, shallowRef } from 'vue';
import AccountEditor from '../src/AccountEditor.vue';
import { host, testRecipes } from './suite';

testRecipes('Vue', id => {
  const root = host();
  const current = shallowRef(id);
  const app = createApp({
    render: () => h(AccountEditor, { id: current.value }),
  });
  app.mount(root);
  return {
    root,
    setId: next => (current.value = next),
    close: () => app.unmount(),
  };
});
