import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_SKILLS } from '@agent/agent';

const SKILLS_DIR = join(__dirname, '..', 'agent-home', '.claude', 'skills');

describe('agent home skills (.claude/skills/<name>/SKILL.md)', () => {
  it.each(ALL_SKILLS)('%s has frontmatter name + description and the required sections', (name) => {
    const text = readFileSync(join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? '';
    expect(front).toMatch(new RegExp(`^name: ${name}$`, 'm'));
    expect(front).toMatch(/^description: .{40,}$/m);
    for (const section of ['## Goal', '## Tools', '## Steps', '## Output format', '## Example']) {
      expect(text, `${name}: ${section}`).toContain(section);
    }
  });
});
