/**
 * The published `state-ref/eslint` against the published types.
 *
 * Fixtures mark the reports they expect at the end of a line, and a line
 * without a marker expects none. Each fixture is compiled first: a module that
 * fails to resolve would turn every ref into `any`, and the rule would pass by
 * reporting nothing.
 *
 * A project set up like the README says is linted next, from a folder that is
 * not called `state-ref`. Last come the examples, as real code that must stay
 * clean, and must not once `.value` is taken out of it.
 */
import assert from 'node:assert/strict';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const { Linter, loadESLint } = require('eslint');
const parser = require('@typescript-eslint/parser');

const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const root = join(packageRoot, '../..');
const fixtures = join(packageRoot, 'test/eslint');

const esm = await import('state-ref/eslint');
const plugin = esm.default;
const cjs = require('state-ref/eslint');
const { version } = require('../package.json');
for (const built of [plugin, cjs, cjs.default]) {
  assert.deepEqual(Object.keys(built.rules), ['no-bare-ref']);
  assert.deepEqual(built.meta, { name: 'state-ref', version });
}
assert.equal(
  plugin.configs.recommended.plugins['state-ref'].rules,
  plugin.rules
);
// ESLint and TypeScript reach the rule through ESLint's context.
for (const file of ['eslint.mjs', 'eslint.cjs'])
  assert.deepEqual(
    [
      ...readFileSync(join(packageRoot, 'dist', file), 'utf8').matchAll(
        /(?:\brequire\(|\bfrom\s*)["']([^"']+)/g
      ),
    ]
      .map(match => match[1])
      .sort(),
    ['node:fs', 'node:path'],
    `${file} must import nothing but Node's own modules`
  );

const dist = file => [join(packageRoot, 'dist', file)];
const compile = (name, options, text) => {
  const file = join(fixtures, name);
  const source = text ?? readFileSync(file, 'utf8');
  const compilerOptions = {
    noEmit: true,
    skipLibCheck: true,
    jsx: ts.JsxEmit.Preserve,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
    strict: true,
    paths: {
      'state-ref': dist('index.d.ts'),
      'state-ref/draft': dist('draft/index.d.ts'),
      'state-ref/shared': dist('shared/index.d.ts'),
      'state-ref/eslint': dist('eslint/index.d.ts'),
      '@stateref/sync': [join(root, 'packages/sync/dist/index.d.ts')],
    },
    ...options,
  };
  const host = ts.createCompilerHost(compilerOptions, true);
  const { readFile } = host;
  host.readFile = path => (path === file ? source : readFile(path));
  const { getSourceFile } = host;
  host.getSourceFile = (path, target) =>
    path === file
      ? ts.createSourceFile(path, source, target, true)
      : getSourceFile.call(host, path, target);
  const program = ts.createProgram(
    [file, join(fixtures, 'jsx.d.ts')],
    compilerOptions,
    host
  );
  assert.deepEqual(
    ts
      .getPreEmitDiagnostics(program)
      .map(({ messageText }) =>
        ts.flattenDiagnosticMessageText(messageText, ' ')
      ),
    [],
    `${name} must compile`
  );
  return { file, source, program };
};
const lint = (name, options, text) => {
  const { file, source, program } = compile(name, options, text);
  const messages = new Linter({ configType: 'flat' }).verify(
    source,
    [
      { ...plugin.configs.recommended, files: ['**/*.tsx'] },
      {
        files: ['**/*.tsx'],
        languageOptions: { parser, parserOptions: { programs: [program] } },
      },
    ],
    { filename: file }
  );
  return { source, messages };
};

let reports = 0;
for (const [name, options] of [
  ['mistakes.tsx', {}],
  ['correct.tsx', {}],
  // Indexing adds `undefined` to every element here.
  ['correct.tsx', { noUncheckedIndexedAccess: true }],
  ['mistakes.tsx', { noUncheckedIndexedAccess: true }],
  ['loose.tsx', { strict: false }],
]) {
  const { source, messages } = lint(name, options);
  const actual = source.split('\n').map((_, index) =>
    messages
      .filter(message => message.line === index + 1)
      .map(message => message.messageId ?? message.message)
      .join(', ')
  );
  const expected = source
    .split('\n')
    .map(
      line =>
        line.match(/ \/\/ ((?:condition|compare|text|draw)\b.*)$/)?.[1] ?? ''
    );
  source.split('\n').forEach((line, index) => {
    assert.equal(
      actual[index],
      expected[index],
      `${name}:${index + 1} ${line.trim()}`
    );
  });
  reports += messages.length;
}

// Taking every suggestion leaves code the rule accepts.
{
  let { source, messages } = lint('mistakes.tsx', {});
  assert.equal(
    messages[0].message,
    '`ref.on` is a stateRef, which is truthy whatever its value is. Check `ref.on.value` instead.'
  );
  const fixes = messages.map(message => {
    assert.equal(message.suggestions.length, 1);
    return message.suggestions[0].fix;
  });
  for (const { range, text } of fixes.sort((a, b) => b.range[0] - a.range[0]))
    source = source.slice(0, range[0]) + text + source.slice(range[1]);
  assert.ok(source.includes('(show ? ref.name : ref.nil).value'));
  source = source.replace(/^\s*\/\/ @ts-expect-error.*$/m, '');
  assert.deepEqual(lint('mistakes.tsx', {}, source).messages, []);
}

// Without types the rule says what to configure instead of passing.
assert.throws(
  () =>
    new Linter({ configType: 'flat' }).verify(
      'if (a) b;',
      [{ ...plugin.configs.recommended, languageOptions: { parser } }],
      { filename: 'a.ts' }
    ),
  /needs type information.*projectService/
);
console.log(`fixtures: ${reports} reports, all expected: PASS`);

compile(
  'config.ts',
  {},
  `import stateRef from 'state-ref/eslint';
   import type { TSESLint } from '@typescript-eslint/utils';
   export const plugin: TSESLint.FlatConfig.Plugin = stateRef;
   export const config: TSESLint.FlatConfig.Config =
     stateRef.configs.recommended;`
);

const FlatESLint = await loadESLint({ useFlatConfig: true });
const ours = ({ filePath, messages }) =>
  messages
    .filter(({ ruleId, fatal }) => fatal || ruleId === 'state-ref/no-bare-ref')
    .map(({ line, message }) => `${filePath}:${line} ${message}`);

// The README's config, with stand-ins for the two packages this repository does
// not install. `extends` puts a config behind the `files` of the one around it.
const setup = readFileSync(join(packageRoot, 'README.md'), 'utf8').match(
  /```js\n(\/\/ eslint\.config\.mjs\n[^]*?)```/
)[1];
for (const page of ['EslintRule', 'EslintRule_ko'])
  assert.ok(
    readFileSync(
      join(root, `stateRefDocs/src/pages/${page}.tsx`),
      'utf8'
    ).includes(setup.trim()),
    `${page}.tsx must show the README's config`
  );
const modules = {
  'eslint/config': {
    defineConfig: ({ extends: parts, ...own }) => [
      ...parts.map(part => ({ ...part, files: own.files })),
      own,
    ],
  },
  'typescript-eslint': {
    default: { configs: { base: { languageOptions: { parser } } } },
  },
  'state-ref/eslint': esm,
};
const config = new Function(
  'modules',
  setup
    .replace(
      /import (\w+) from ('.*?')/g,
      'const { default: $1 } = modules[$2]'
    )
    .replace(/import (\{.*?\}) from ('.*?')/g, 'const $1 = modules[$2]')
    .replace('export default', 'return')
)(modules);
const project = realpathSync(mkdtempSync(join(tmpdir(), 'stateref-eslint-')));
try {
  // Where Yarn's `nodeLinker: pnpm` puts a package.
  const installed = 'node_modules/.store/state-ref-npm-1/package';
  for (const part of ['package.json', 'dist'])
    cpSync(join(packageRoot, part), join(project, installed, part), {
      recursive: true,
    });
  symlinkSync(
    join(project, installed),
    join(project, 'node_modules/state-ref'),
    'junction'
  );
  mkdirSync(join(project, 'src'));
  for (const [file, text] of Object.entries({
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        strict: true,
        module: 'esnext',
        moduleResolution: 'bundler',
        types: [],
      },
      include: ['src'],
    }),
    'package.json': JSON.stringify({ name: 'app' }),
    'vite.config.mts': 'export default {};\n',
    'src/app.ts': `import { createStore } from 'state-ref';
const ref = createStore({ on: false })();
export const label = ref.on ? 'on' : 'off';
// Named like one of ours, but written here.
type PresentNode<T> = { value: T };
declare const own: PresentNode<string>;
export const kept = own ? 1 : 2;
`,
  }))
    writeFileSync(join(project, file), text);
  const results = await new FlatESLint({
    cwd: project,
    overrideConfigFile: true,
    overrideConfig: config,
  }).lintFiles(['.']);
  assert.deepEqual(results.flatMap(ours), [
    `${join(
      project,
      'src/app.ts'
    )}:3 \`ref.on\` is a stateRef, which is truthy whatever its value is. Check \`ref.on.value\` instead.`,
  ]);
} finally {
  rmSync(project, { recursive: true, force: true });
}
console.log('README setup: PASS');

const linter = new FlatESLint({
  cwd: root,
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ['**/*.ts', '**/*.tsx'],
      languageOptions: {
        parser,
        parserOptions: { projectService: true, tsconfigRootDir: root },
      },
    },
    plugin.configs.recommended,
  ],
});
const sources = readdirSync(join(root, 'examples'))
  .map(name => `examples/${name}/src`)
  .filter(dir => existsSync(join(root, dir)));
const results = await linter.lintFiles(
  sources.map(dir => `${dir}/**/*.{ts,tsx}`)
);
assert.deepEqual(results.flatMap(ours), []);
assert.ok(results.length > 30, `only ${results.length} example files linted`);
console.log(`examples: ${results.length} files, no reports: PASS`);

// Clean could also mean that a connector's refs are not recognized.
const expected = ['bundles', 'lithent', 'preact', 'react', 'shared', 'solid'];
const recognized = new Set();
for (const { filePath } of results) {
  const [, example] = relative(root, filePath).split(sep);
  if (!expected.includes(example) || recognized.has(example)) continue;
  const bare = readFileSync(filePath, 'utf8').replace(/\??\.value\b/g, '');
  const [result] = await linter.lintText(bare, { filePath });
  if (result.messages.some(({ ruleId }) => ruleId === 'state-ref/no-bare-ref'))
    recognized.add(example);
}
assert.deepEqual([...recognized].sort(), expected);
console.log('examples without `.value`: reported in each: PASS');
