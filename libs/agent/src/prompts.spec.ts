import { describe, expect, it } from 'vitest';
import { RUN_MODES } from './modes';
import { PromptLoader } from './prompts';

describe('PromptLoader', () => {
  const prompts = new PromptLoader();

  it('has a system prompt file for every run mode', () => {
    for (const mode of RUN_MODES) expect(prompts.system(mode).length).toBeGreaterThan(50);
  });

  it('renders task templates and rejects missing variables', () => {
    const out = prompts.render('execute-action.task.md', { actionId: 'a1', args: '{}' });
    expect(out).toContain('action a1');
    expect(() => prompts.render('execute-action.task.md', { actionId: 'a1' })).toThrowError(/args/);
  });
});
