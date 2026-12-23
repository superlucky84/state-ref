import { readFileSync } from 'fs';
import { resolve } from 'path';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';

const { version } = JSON.parse(
  readFileSync(resolve(__dirname, 'package.json'), 'utf8')
);

// Runs in the linter, never in an application. It imports neither ESLint nor
// TypeScript: both reach the rule through ESLint's context.
export default defineConfig({
  define: { __STATE_REF_VERSION__: JSON.stringify(version) },
  plugins: [dts({ outputDir: 'dist' })],
  resolve: { alias: { '@': resolve(__dirname, './src') } },
  build: {
    emptyOutDir: false,
    lib: {
      entry: resolve(__dirname, 'src/eslint/index.ts'),
      formats: ['es', 'cjs'],
      fileName: format => (format === 'cjs' ? 'eslint.cjs' : 'eslint.mjs'),
    },
    rollupOptions: {
      external: ['node:fs', 'node:path'],
      output: { exports: 'named' },
    },
  },
});
