import addon from '../../../state-ref-agent-addon.md?raw';

const block = /^## state-ref Coding Behavior.*\n+```\n([\s\S]*?)\n```$/m.exec(
  addon
);
if (!block) throw new Error('state-ref-agent-addon.md has no block to copy.');

/** The block of `state-ref-agent-addon.md` that a reader copies. */
export const ADDON_CODE = block[1];
