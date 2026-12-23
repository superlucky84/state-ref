import { noBareRef } from './no-bare-ref';

declare const __STATE_REF_VERSION__: string;

export const meta = { name: 'state-ref', version: __STATE_REF_VERSION__ };

export const rules = { 'no-bare-ref': noBareRef };

const plugin = { meta, rules };

/**
 * Flat config only. It covers TypeScript files because the rule reads types;
 * the parser and its `projectService` come from the project's own config.
 */
export const configs = {
  recommended: {
    name: 'state-ref/recommended',
    files: ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'],
    plugins: { 'state-ref': plugin },
    rules: { 'state-ref/no-bare-ref': 'error' as const },
  },
};

export default { ...plugin, configs };
