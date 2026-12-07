import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AGENT_NAME } from '@agent/contracts';
import type { RunMode } from './modes';
import { PROMPTS_DIR } from './paths';

/**
 * Loads prompt files from libs/agent/prompts (prompts are never inlined in code).
 * {{agentName}} is filled in for every file, so the name lives only in @agent/contracts.
 */
export class PromptLoader {
  private readonly cache = new Map<string, string>();

  constructor(private readonly dir: string = PROMPTS_DIR) {}

  /** prompts/<mode>.system.md */
  system(mode: RunMode): string {
    return this.load(`${mode}.system.md`);
  }

  /** Loads a template and replaces {{name}} placeholders. Unknown names throw. */
  render(file: string, vars: Record<string, string>): string {
    return this.load(file).replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
      const value = vars[name];
      if (value === undefined) throw new Error(`prompt ${file}: missing variable "${name}"`);
      return value;
    });
  }

  load(file: string): string {
    let text = this.cache.get(file);
    if (text === undefined) {
      text = readFileSync(join(this.dir, file), 'utf8')
        .trim()
        .replaceAll('{{agentName}}', AGENT_NAME);
      this.cache.set(file, text);
    }
    return text;
  }
}
