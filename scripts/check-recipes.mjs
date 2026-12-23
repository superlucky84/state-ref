/**
 * Keep the adoption recipes equal to code that runs.
 *
 * `skills/state-ref/examples/adoption-recipes.md` tells a reader, often a
 * coding agent, to copy whole files. Those files live in
 * `examples/recipes/src`, where they are type-checked, linted and tested in
 * React, Vue and Svelte. This compares the two, so a fix in one place cannot
 * leave the other behind.
 *
 * A block names its file in its first line (`// account-form.ts` or
 * `<!-- AccountEditor.vue -->`); the rest must be that file, byte for byte.
 * Every file in `src` must be shown, except the ones a reader already has.
 *
 * Usage:  node scripts/check-recipes.mjs           compare
 *         node scripts/check-recipes.mjs --write   copy the files into the document;
 *                                                  fails on what it cannot fix
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DOCUMENT = 'skills/state-ref/examples/adoption-recipes.md';
const SOURCE = 'examples/recipes/src';
/** Stands for a module of the reader's app; the recipe says so. */
const NOT_SHOWN = new Set(['query-client.ts']);
const LANGUAGES = new Set(['ts', 'tsx', 'vue', 'svelte']);

const block = /^```(\w+)\n([\s\S]*?)^```$/gm;
const firstLine = /^(?:\/\/ (\S+)|<!-- (\S+) -->)$/;
const path = join(root, DOCUMENT);
const text = readFileSync(path, 'utf8');
const files = readdirSync(join(root, SOURCE));
const shown = new Set();
const problems = [];
/** Files whose block is out of date: the only thing `--write` repairs. */
const outdated = [];

const updated = text.replace(block, (whole, language, content) => {
  if (!LANGUAGES.has(language)) return whole;
  const end = content.indexOf('\n');
  const first = content.slice(0, end);
  const [, slashes, tag] = firstLine.exec(first) ?? [];
  const name = slashes ?? tag;
  if (!files.includes(name)) {
    problems.push(`"${first}" does not name a file of ${SOURCE}`);
    return whole;
  }
  if (!name.endsWith(`.${language}`))
    problems.push(`${name} is shown as ${language}`);
  if (shown.has(name)) problems.push(`${name} is shown twice`);
  shown.add(name);
  const code = readFileSync(join(root, SOURCE, name), 'utf8');
  if (content.slice(end + 1) !== code)
    outdated.push(`${name} differs from ${SOURCE}/${name}`);
  return `\`\`\`${language}\n${first}\n${code}\`\`\``;
});

for (const name of files)
  if (!shown.has(name) && !NOT_SHOWN.has(name))
    problems.push(`${name} is not shown`);

if (process.argv.includes('--write')) {
  writeFileSync(path, updated);
  console.log(`Updated ${outdated.length} files in ${DOCUMENT}.`);
} else if (outdated.length > 0) {
  problems.push(...outdated);
  console.error('Edit the file under src, then run this with --write.');
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`RECIPES: ${problem}`);
  process.exitCode = 1;
} else {
  console.log(`${DOCUMENT}: ${shown.size} files equal to ${SOURCE}.`);
}
