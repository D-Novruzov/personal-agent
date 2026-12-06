import { resolve } from 'node:path';

/** Root of this package (works from src/ in tests/dev and from dist/ when built). */
export const AGENT_PACKAGE_ROOT = resolve(__dirname, '..');
export const PROMPTS_DIR = resolve(AGENT_PACKAGE_ROOT, 'prompts');
