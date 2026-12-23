import { svelte } from '@sveltejs/vite-plugin-svelte';
import react from '@vitejs/plugin-react';
import vue from '@vitejs/plugin-vue';
import { defineWorkspace } from 'vitest/config';

const plugins = () => [vue(), svelte({ hot: false })];
const browser = { conditions: ['browser'] };
const setupFiles = './test/setup.ts';

export default defineWorkspace([
  {
    plugins: plugins(),
    resolve: browser,
    test: {
      name: 'browser',
      include: ['test/*.test.{ts,tsx}'],
      exclude: ['test/ssr.test.tsx'],
      setupFiles,
      environment: 'jsdom',
    },
  },
  {
    // The same React recipes, built with React Compiler.
    plugins: [react({ babel: { plugins: ['babel-plugin-react-compiler'] } })],
    resolve: browser,
    test: {
      name: 'compiler',
      include: ['test/react.test.tsx'],
      setupFiles,
      environment: 'jsdom',
      env: { REACT_COMPILER: '1' },
    },
  },
  {
    plugins: plugins(),
    test: {
      name: 'server',
      include: ['test/ssr.test.tsx'],
      setupFiles,
      environment: 'node',
    },
  },
]);
