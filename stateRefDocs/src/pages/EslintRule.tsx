import { mount } from 'lithent';
import { CodeBlock } from '@/components/CodeBlock';

export const EslintRule = mount(() => {
  return () => (
    <div>
      <h1>ESLint Rule</h1>
      <p>
        A stateRef is an object, so <code>if (ref.on)</code> is true even when{' '}
        <code>on</code> is <code>false</code>. TypeScript accepts it and nothing
        fails at run time. The rule <code>no-bare-ref</code> in{' '}
        <code>state-ref/eslint</code> reports a ref used where only its value
        makes sense.
      </p>
      <table>
        <thead>
          <tr>
            <th>Reported</th>
            <th>What it does without the rule</th>
            <th>Write instead</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>{'if (ref.on)'}</code>
            </td>
            <td>Always true</td>
            <td>
              <code>{'if (ref.on.value)'}</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>{'ref.nil === null'}</code>
            </td>
            <td>Always false</td>
            <td>
              <code>{'ref.nil.value === null'}</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>{"ref.name || 'x'"}</code>
            </td>
            <td>Never uses the fallback</td>
            <td>
              <code>{"ref.name.value || 'x'"}</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>{"typeof ref.name === 'string'"}</code>
            </td>
            <td>Always false</td>
            <td>
              <code>{"typeof ref.name.value === 'string'"}</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>{'[...ref.items].filter(item => item.done)'}</code>
            </td>
            <td>Keeps every item</td>
            <td>
              <code>{'item => item.done.value'}</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>{'`${ref.name}`'}</code>
            </td>
            <td>Throws</td>
            <td>
              <code>{'`${ref.name.value}`'}</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>{'<p>{ref.name}</p>'}</code>
            </td>
            <td>Blank or an error, by framework</td>
            <td>
              <code>{'<p>{ref.name.value}</p>'}</code>
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        Every message names the code to write, so a person or an AI agent can
        fix it without looking anything up. For <code>if (ref.on)</code> it
        says:
      </p>
      <blockquote>
        <code>ref.on</code> is a stateRef, which is truthy whatever its value
        is. Check <code>ref.on.value</code> instead.
      </blockquote>
      <h2>Setup</h2>
      <p>
        The rule reads types to tell a ref from any other object with a{' '}
        <code>value</code>, so it needs{' '}
        <a href="https://typescript-eslint.io">typescript-eslint</a> and a flat
        config.
      </p>
      <CodeBlock language="bash" code={`npm i -D eslint typescript-eslint`} />
      <CodeBlock
        language="javascript"
        code={`// eslint.config.mjs
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import stateRef from 'state-ref/eslint';

export default defineConfig({
  files: ['**/*.ts', '**/*.tsx'],
  extends: [tseslint.configs.base, stateRef.configs.recommended],
  languageOptions: { parserOptions: { projectService: true } },
});`}
      />
      <p>
        Add <code>stateRef.configs.recommended</code> to the{' '}
        <code>extends</code> of the config that sets <code>projectService</code>
        , as above, so the rule runs only on files that have types.{' '}
        <code>defineConfig</code> needs ESLint 9.22; before that,{' '}
        <code>tseslint.config</code> from typescript-eslint takes the same
        argument.
      </p>
      <p>
        Each report also carries an editor suggestion that adds{' '}
        <code>.value</code>. <code>eslint --fix</code> does not apply it,
        because it changes what the code does. Applications never load this
        entry point.
      </p>
      <h2>What It Leaves Alone</h2>
      <CodeBlock
        language="tsx"
        code={`<Field field={ref.name} />; // handing a ref over
if (props.field || refs[index]) {
  // asking whether there is a ref
}
prev.field === next.field; // comparing two refs`}
      />
      <h2>Requirements and Limits</h2>
      <ul>
        <li>Tested with ESLint 8.57, 9 and 10 and TypeScript 4.8 to 6.0.</li>
        <li>
          typescript-eslint does not support TypeScript 7 yet. A TypeScript 7
          project has to{' '}
          <a href="https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#running-side-by-side-with-typescript-60">
            install TypeScript 6 next to it
          </a>{' '}
          for linting.
        </li>
        <li>
          Without <code>strictNullChecks</code>, an optional ref and a ref have
          the same type. The rule then reports only paths under a ref (
          <code>ref.on</code>), not a variable that is a ref itself.
        </li>
        <li>
          A store imported from a built <code>.d.ts</code> file is recognized
          only if its type is written out by name. TypeScript spells an inferred
          type out in full there, so a shared store package should annotate what
          it exports:{' '}
          <code>
            {'export const watchUser: Watch<User> = createStore(user)'}
          </code>
          .
        </li>
        <li>
          A function that returns <code>refs[index]</code> needs{' '}
          <code>| undefined</code> in its return type, or the compiler option{' '}
          <code>noUncheckedIndexedAccess</code>. Otherwise its type says the ref
          is always there, and <code>if (find(id))</code> is reported.
        </li>
        <li>
          <code>.vue</code> and <code>.svelte</code> files are not checked, and
          neither are component props, such as Solid's{' '}
          <code>{'<Show when={ref.on}>'}</code>.
        </li>
      </ul>
    </div>
  );
});
