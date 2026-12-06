import { resolve } from 'node:path';

/**
 * Root of this package (works from src/ under tests/dev and from dist/ when
 * built). prompts/, skills/ and .claude-plugin/ ship next to dist/.
 */
export const AGENT_PACKAGE_ROOT = resolve(__dirname, '..');
export const PROMPTS_DIR = resolve(AGENT_PACKAGE_ROOT, 'prompts');

/** Skills are loaded as a local Claude Code plugin rooted at this package. */
export const SKILLS_PLUGIN_NAME = 'personal-agent';
