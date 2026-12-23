import { CodeBlock } from '@/components/CodeBlock';
import { ADDON_CODE } from '@/content/agent-addon';

export const AIAgentAddon = () => (
  <div class="prose prose-lg dark:prose-invert max-w-none">
    <h1 class="text-3xl md:text-4xl font-semibold text-gray-900 dark:text-white mb-6">
      AI Agent Role Add-on
    </h1>

    <p class="text-lg text-gray-600 dark:text-gray-400 mb-8">
      A reusable behavior module that conditionally guides state-ref patterns in
      AI coding agents
    </p>

    <div class="bg-purple-50 dark:bg-purple-900/20 p-6 rounded-lg border border-purple-200 dark:border-purple-800 mb-8">
      <h3 class="text-lg font-medium text-purple-900 dark:text-purple-200 mb-2">
        Experimental by Design
      </h3>
      <p class="text-sm text-purple-800 dark:text-purple-300">
        This specification explores how state-ref can be applied as a
        first-class behavioral constraint for AI coding agents.
      </p>
    </div>

    <hr class="border-t border-gray-200 dark:border-gray-700 my-10" />

    <h2 class="text-2xl md:text-3xl font-medium text-gray-900 dark:text-white mb-4">
      What is Agent Role Add-on?
    </h2>

    <p class="text-sm md:text-base text-gray-700 dark:text-gray-300 leading-relaxed mb-6">
      The state-ref Agent Role Add-on is a copy-paste ready behavior extension
      for AI coding agents (OpenCode, custom agents, IDE extensions, etc.).
      Unlike skills packages that are project-specific, this add-on is attached
      directly to your agent's system prompt, making it work across all your
      projects.
    </p>

    <div class="bg-blue-50 dark:bg-blue-900/20 p-6 rounded-lg border border-blue-200 dark:border-blue-800 mb-6">
      <p class="text-sm md:text-base text-blue-900 dark:text-blue-200 leading-relaxed">
        <span class="font-medium">Key Difference:</span> Skills files are
        per-project configurations. Agent add-ons are global agent behaviors
        that activate conditionally based on project context.
      </p>
    </div>

    <h3 class="text-xl md:text-2xl font-medium text-gray-900 dark:text-white mb-4 mt-8">
      Key Features
    </h3>

    <ul class="list-disc list-inside space-y-2 text-sm md:text-base text-gray-700 dark:text-gray-300 mb-6">
      <li>
        <strong>Conditional Activation:</strong> Only suggests state-ref
        patterns when state-ref is detected in the project
      </li>
      <li>
        <strong>Auto-Detection:</strong> Checks{' '}
        <code class="text-sm">package.json</code>,{' '}
        <code class="text-sm">node_modules</code>, and existing imports
      </li>
      <li>
        <strong>Respects Non-state-ref Projects:</strong> Uses standard coding
        practices when state-ref isn't installed
      </li>
      <li>
        <strong>Single Configuration:</strong> Works across multiple projects
        with different technology stacks
      </li>
      <li>
        <strong>Copy-Paste Ready:</strong> No complex setup, just paste into
        your agent's system prompt
      </li>
    </ul>

    <hr class="border-t border-gray-200 dark:border-gray-700 my-10" />

    <h2 class="text-2xl md:text-3xl font-medium text-gray-900 dark:text-white mb-4">
      When to Use This Add-on
    </h2>

    <h3 class="text-xl md:text-2xl font-medium text-gray-900 dark:text-white mb-4 mt-6">
      Use When:
    </h3>

    <ul class="list-disc list-inside space-y-2 text-sm md:text-base text-gray-700 dark:text-gray-300 mb-6">
      <li>
        You work across multiple projects, some using state-ref and others not
      </li>
      <li>You want automatic pattern guidance when state-ref is detected</li>
      <li>Your team adopts state-ref selectively per project</li>
      <li>
        You need a single agent configuration that adapts to project context
      </li>
    </ul>

    <h3 class="text-xl md:text-2xl font-medium text-gray-900 dark:text-white mb-4 mt-6">
      Don't Use When:
    </h3>

    <ul class="list-disc list-inside space-y-2 text-sm md:text-base text-gray-700 dark:text-gray-300 mb-6">
      <li>You exclusively work on projects that never use state-ref</li>
      <li>You prefer manual control over when to apply reactive patterns</li>
      <li>Your agent configuration is project-specific rather than global</li>
    </ul>

    <hr class="border-t border-gray-200 dark:border-gray-700 my-10" />

    <h2 class="text-2xl md:text-3xl font-medium text-gray-900 dark:text-white mb-4">
      How to Attach This Add-on
    </h2>

    <p class="text-sm md:text-base text-gray-700 dark:text-gray-300 leading-relaxed mb-6">
      Copy the behavioral constraints block below and paste it into your AI
      agent's system prompt or configuration.
    </p>

    <h3 class="text-xl md:text-2xl font-medium text-gray-900 dark:text-white mb-4 mt-6">
      Copy This Block
    </h3>

    <p class="text-sm md:text-base text-gray-700 dark:text-gray-300 leading-relaxed mb-4">
      Copy the entire add-on configuration below:
    </p>

    <CodeBlock language="bash" code={ADDON_CODE} />

    <hr class="border-t border-gray-200 dark:border-gray-700 my-10" />

    <h2 class="text-2xl md:text-3xl font-medium text-gray-900 dark:text-white mb-4">
      Integration Examples
    </h2>

    <h3 class="text-xl md:text-2xl font-medium text-gray-900 dark:text-white mb-4 mt-6">
      OpenCode (.opencode/config.yaml)
    </h3>

    <CodeBlock
      language="bash"
      code={`agent:
  role: "Your Agent Role"
  extensions:
    - type: "state-ref-addon"
      content: |
        [Paste the state-ref constraints block here]`}
    />

    <h3 class="text-xl md:text-2xl font-medium text-gray-900 dark:text-white mb-4 mt-6">
      Custom Agent System Prompt
    </h3>

    <CodeBlock
      language="bash"
      code={`<your-existing-agent-role>
  <identity>
    You are a [your agent description]...
  </identity>

  <capabilities>
    [your agent capabilities]...
  </capabilities>

  <!-- INSERT state-ref BEHAVIORAL CONSTRAINTS HERE -->
  <coding-constraints>
    [Paste the state-ref constraints block here]
  </coding-constraints>

  <workflow>
    [your agent workflow]...
  </workflow>
</your-existing-agent-role>`}
    />

    <hr class="border-t border-gray-200 dark:border-gray-700 my-10" />

    <h2 class="text-2xl md:text-3xl font-medium text-gray-900 dark:text-white mb-4">
      How It Works
    </h2>

    <p class="text-sm md:text-base text-gray-700 dark:text-gray-300 leading-relaxed mb-6">
      The add-on uses conditional logic to adapt its behavior based on the
      project context:
    </p>

    <div class="space-y-6 mb-6">
      <div class="bg-green-50 dark:bg-green-900/20 p-6 rounded-lg border border-green-200 dark:border-green-800">
        <h4 class="text-lg font-medium text-green-900 dark:text-green-200 mb-2">
          When state-ref is installed
        </h4>
        <p class="text-sm text-green-800 dark:text-green-300">
          The agent suggests state-ref patterns, explains benefits of reactive
          approaches, and respects user preferences while prioritizing
          fine-grained reactivity for clarity.
        </p>
      </div>

      <div class="bg-gray-50 dark:bg-gray-800/20 p-6 rounded-lg border border-gray-200 dark:border-gray-700">
        <h4 class="text-lg font-medium text-gray-900 dark:text-gray-200 mb-2">
          When state-ref is NOT installed
        </h4>
        <p class="text-sm text-gray-700 dark:text-gray-400">
          The agent uses standard coding practices appropriate for the project,
          never mentions state-ref, and respects existing conventions.
        </p>
      </div>
    </div>

    <h3 class="text-xl md:text-2xl font-medium text-gray-900 dark:text-white mb-4 mt-8">
      Detection Mechanism
    </h3>

    <p class="text-sm md:text-base text-gray-700 dark:text-gray-300 leading-relaxed mb-4">
      The agent verifies state-ref availability through:
    </p>

    <ul class="list-disc list-inside space-y-2 text-sm md:text-base text-gray-700 dark:text-gray-300 mb-6">
      <li>
        <code class="text-sm">package.json</code> dependency declarations (most
        reliable)
      </li>
      <li>
        <code class="text-sm">node_modules</code> directory presence
        (installation confirmation)
      </li>
      <li>Existing import statements (usage confirmation)</li>
    </ul>

    <hr class="border-t border-gray-200 dark:border-gray-700 my-10" />

    <h2 class="text-2xl md:text-3xl font-medium text-gray-900 dark:text-white mb-4">
      Full Documentation
    </h2>

    <p class="text-sm md:text-base text-gray-700 dark:text-gray-300 leading-relaxed mb-6">
      The complete add-on documentation is available at{' '}
      <code class="text-sm">
        node_modules/state-ref/dist/ai-addons/state-ref-agent-addon.md
      </code>{' '}
      after installation.
    </p>

    <p class="text-sm md:text-base text-gray-700 dark:text-gray-300 leading-relaxed mb-6">
      You can also view it in the{' '}
      <a
        href="https://github.com/superlucky84/state-ref/blob/main/state-ref-agent-addon.md"
        target="_blank"
        rel="noopener noreferrer"
        class="text-blue-600 dark:text-blue-400 hover:underline"
      >
        GitHub repository
      </a>
      .
    </p>

    <div class="bg-yellow-50 dark:bg-yellow-900/20 p-6 rounded-lg border border-yellow-200 dark:border-yellow-800 mt-6">
      <p class="text-sm md:text-base text-yellow-900 dark:text-yellow-200 leading-relaxed">
        <span class="font-medium">Important:</span> This add-on is designed for
        agents with system prompt support. For project-specific AI assistance
        (like Claude Code's skills), use the{' '}
        <a
          href="#/ai-agent-skills"
          class="text-yellow-700 dark:text-yellow-300 hover:underline"
        >
          AI Agent Skills
        </a>{' '}
        file instead.
      </p>
    </div>
  </div>
);
