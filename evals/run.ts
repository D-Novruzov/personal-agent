/**
 * Eval runner (stub). Usage: pnpm evals [--case <id>]
 *
 * For each case in cases/*.jsonl it:
 *   1. builds the fixtures (watchlist, quotes, emails, ...)          TODO: in-memory adapters
 *   2. runs AgentRunner in scheduled mode with the morning-brief skill TODO: wire runner
 *   3. extracts which items the brief flagged                         (scored below)
 *   4. prints a per-case pass/fail breakdown
 *
 * Until step 2 is wired, `produceBrief` returns an empty brief, so cases that
 * expect flags fail — the scoring and report are real.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

interface EvalCase {
  id: string;
  description: string;
  topics: string[];
  fixtures: Record<string, unknown>;
  expected: {
    flagged: string[];
    notFlagged: string[];
    mustMention?: string[];
    deadlines?: string[];
  };
}

interface Check {
  name: string;
  pass: boolean;
}

const CASES_DIR = join(__dirname, 'cases');

function loadCases(only?: string): EvalCase[] {
  return readdirSync(CASES_DIR)
    .filter((f) => f.endsWith('.jsonl'))
    .flatMap((f) =>
      readFileSync(join(CASES_DIR, f), 'utf8')
        .split('\n')
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l) as EvalCase),
    )
    .filter((c) => !only || c.id === only);
}

/** TODO: run the real agent against fixture-backed adapters and return the saved brief. */
async function produceBrief(_c: EvalCase): Promise<string> {
  return '';
}

/** An item counts as flagged when it appears in a bold span or a line containing "**". */
function flaggedItems(brief: string, candidates: string[]): string[] {
  const hot = brief
    .split('\n')
    .filter((l) => l.includes('**'))
    .join('\n');
  return candidates.filter((c) => hot.includes(c));
}

function score(c: EvalCase, brief: string): Check[] {
  const candidates = [...c.expected.flagged, ...c.expected.notFlagged];
  const flagged = flaggedItems(brief, candidates);
  return [
    ...c.expected.flagged.map((id) => ({ name: `flags ${id}`, pass: flagged.includes(id) })),
    ...c.expected.notFlagged.map((id) => ({
      name: `does not flag ${id}`,
      pass: !flagged.includes(id),
    })),
    ...(c.expected.mustMention ?? []).map((t) => ({
      name: `mentions "${t}"`,
      pass: brief.toLowerCase().includes(t.toLowerCase()),
    })),
  ];
}

async function main(): Promise<void> {
  const only = process.argv.includes('--case')
    ? process.argv[process.argv.indexOf('--case') + 1]
    : undefined;
  const cases = loadCases(only);
  let passed = 0;

  for (const c of cases) {
    const checks = score(c, await produceBrief(c));
    const ok = checks.every((ch) => ch.pass);
    if (ok) passed++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${c.id} — ${c.description}`);
    for (const ch of checks) console.log(`        ${ch.pass ? '✓' : '✗'} ${ch.name}`);
  }
  console.log(`\n${passed}/${cases.length} cases passed`);
  process.exitCode = passed === cases.length ? 0 : 1;
}

void main();
