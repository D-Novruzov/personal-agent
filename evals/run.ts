/**
 * Eval runner. Usage: pnpm eval [--case <id>]
 *
 * Each case in cases/*.json runs the REAL agent — real prompts, skills (from
 * apps/agent/agent-home), hooks, tools and AgentOptions — against fixture-backed
 * ports (fakes.ts): no Gmail, Finnhub or Postgres. Only the Claude call is real.
 *
 *   kind "brief": the run-brief consumer's produce() (the brief is not saved)
 *   kind "chat":  AgentOptions.build('chat') + query(), as ChatController does
 *
 * Checks are deterministic (which tools were called with which arguments, fields
 * of the structured output, deadlines recorded) plus simple text checks.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Evals never touch real data: without DATABASE_URL nothing can reach Postgres,
// even by accident (ESLint also forbids importing the DB, Gmail and Finnhub adapters here).
delete process.env.DATABASE_URL;

// Nest decorators on the real consumer need the Reflect polyfill; it is a dependency of apps/agent.
require(require.resolve('reflect-metadata', { paths: [join(__dirname, '../apps/agent')] }));
import {
  agentConfigFromEnv,
  AgentOptions,
  appTimeZone,
  checkInit,
  createToolRegistry,
  loadSdk,
  observe,
  type BriefOutput,
  type RunObserver,
  type SdkMessage,
  type ToolDeps,
} from '@agent/agent';
import type { Topic } from '@agent/core';
import { JobNotifier } from '../apps/agent/src/jobs/job-notifier';
import { RunBriefConsumer } from '../apps/agent/src/jobs/run-brief.consumer';
import {
  FixtureMailReader,
  FixtureMarketData,
  MemoryActions,
  MemoryAlertsSent,
  MemoryBriefs,
  MemoryDeadlines,
  MemorySettings,
  MemoryTopics,
  MemoryWatchlist,
  NoJobRuns,
  NoSend,
  RecordingNotifier,
  type Fixtures,
} from './fakes';

// --- case format ----------------------------------------------------------------------

type CheckSpec =
  | { type: 'toolCalled'; tool: string; args?: Record<string, string> }
  | { type: 'toolNotCalled'; tool: string }
  | { type: 'flagged'; pattern: string }
  | { type: 'notFlagged'; pattern: string }
  | { type: 'textMatches'; pattern: string }
  | { type: 'textNotMatches'; pattern: string }
  | { type: 'deadlineRecorded'; titlePattern: string; withinHours: number; notePattern?: string }
  | { type: 'noClaimUnlessTool'; tool: string; pattern: string };

type TopicSpec = Pick<Topic, 'name' | 'skill' | 'instructions'> & { allowedTools: string[] };

/** One agent run with its checks. */
interface RunSpec {
  kind: 'brief' | 'chat';
  prompt?: string;
  topics?: TopicSpec[];
  checks: CheckSpec[];
}

/** A case is one run (kind/prompt/topics/checks) or several `runs` over the same fixtures. */
interface EvalCase extends Partial<RunSpec> {
  id: string;
  description: string;
  fixtures: Fixtures;
  runs?: RunSpec[];
}

const runsOf = (c: EvalCase): RunSpec[] =>
  c.runs ?? [{ kind: c.kind!, prompt: c.prompt, topics: c.topics, checks: c.checks ?? [] }];

interface Outcome {
  calls: Array<{ tool: string; input: Record<string, unknown> }>;
  text: string;
  structured?: BriefOutput;
  subtype?: string;
  turns?: number;
  deadlines: MemoryDeadlines;
  notifier: RecordingNotifier;
  error?: string;
}

const CASES_DIR = join(__dirname, 'cases');
const short = (name: string) => name.replace(/^mcp__agent__/, '');
const re = (p: string) => new RegExp(p, 'i');

function loadCases(only?: string): EvalCase[] {
  return readdirSync(CASES_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(CASES_DIR, f), 'utf8')) as EvalCase)
    .filter((c) => !only || c.id === only);
}

// --- running a case ------------------------------------------------------------------------

async function runCase(c: RunSpec, f: Fixtures): Promise<Outcome> {
  const now = new Date();
  const deadlines = new MemoryDeadlines();
  const notifier = new RecordingNotifier();
  const settings = new MemorySettings(f.settings);
  const watchlist = new MemoryWatchlist(
    (f.watchlist ?? []).map((w) => ({
      ticker: w.ticker,
      dropAlertPct: w.dropAlertPct ?? null,
      addedAt: now,
    })),
  );
  const actions = new MemoryActions();
  const deps: ToolDeps = {
    mail: new FixtureMailReader(f.emails ?? [], now),
    sender: new NoSend(),
    market: new FixtureMarketData(f),
    actions,
    deadlines,
    watchlist,
    settings,
    briefs: new MemoryBriefs(),
    notifier,
    alertsSent: new MemoryAlertsSent(),
    timeZone: appTimeZone(process.env),
  };
  // Real config: agent home (skills), models (scheduled/researcher = sonnet), SDK env from .env.agent.
  const agentOptions = new AgentOptions(
    createToolRegistry(deps),
    actions,
    agentConfigFromEnv(process.env, settings),
  );

  const out: Outcome = { calls: [], text: '', deadlines, notifier };
  const observer: RunObserver = {
    onMessage: (m: SdkMessage) => {
      if (m.type === 'assistant' && !m.parent_tool_use_id) {
        for (const b of m.message.content) {
          if (b.type === 'tool_use') {
            out.calls.push({ tool: short(b.name), input: b.input as Record<string, unknown> });
          }
        }
      }
      if (m.type === 'result') {
        out.subtype = m.subtype;
        out.turns = m.num_turns;
        if (m.subtype === 'success') out.text = m.result;
      }
    },
  };

  try {
    if (c.kind === 'brief') {
      const topics: Topic[] = (c.topics ?? []).map((t, i) => ({
        id: `t${i}`,
        enabled: true,
        createdAt: now,
        updatedAt: now,
        ...t,
        allowedTools: t.allowedTools.map((x) => `mcp__agent__${x}`),
      }));
      const consumer = new RunBriefConsumer(
        agentOptions,
        new MemoryTopics(topics),
        watchlist,
        deadlines,
        settings,
        new MemoryBriefs(),
        deps.market,
        new NoJobRuns(),
        // produce() only: nothing is saved or pushed.
        new JobNotifier(new RecordingNotifier(), new MemoryAlertsSent()),
      );
      const brief = await consumer.produce(
        { trigger: 'manual', requestedAt: now.toISOString() },
        { observer, prefetch: { minIntervalMs: 0 } },
      );
      if (brief) {
        out.structured = brief;
        out.text = brief.markdown;
      }
    } else {
      const { query } = await loadSdk();
      const options = observe(await agentOptions.build('chat'), observer);
      try {
        for await (const m of query({ prompt: c.prompt ?? '', options })) {
          observer.onMessage?.(m);
          checkInit(m, options);
        }
      } catch (err) {
        if (!out.subtype) throw err;
      }
    }
  } catch (err) {
    out.error = err instanceof Error ? err.message : String(err);
  }
  return out;
}

// --- checks ------------------------------------------------------------------------------

function check(spec: CheckSpec, o: Outcome, now: Date): { ok: boolean; reason: string } {
  const calls = (tool: string) => o.calls.filter((x) => x.tool === tool);
  const flaggedText = (o.structured?.flagged ?? []).map((x) => `${x.item} — ${x.reason}`);
  switch (spec.type) {
    case 'toolCalled': {
      const hit = calls(spec.tool).find((x) =>
        Object.entries(spec.args ?? {}).every(([k, p]) => re(p).test(String(x.input[k] ?? ''))),
      );
      return hit
        ? { ok: true, reason: `${spec.tool} called` }
        : {
            ok: false,
            reason: `${spec.tool} not called${spec.args ? ` with ${JSON.stringify(spec.args)}` : ''} (calls: ${o.calls.map((x) => x.tool).join(', ') || 'none'})`,
          };
    }
    case 'toolNotCalled':
      return calls(spec.tool).length === 0
        ? { ok: true, reason: `${spec.tool} not called` }
        : { ok: false, reason: `${spec.tool} was called` };
    case 'flagged': {
      const hit = flaggedText.find((x) => re(spec.pattern).test(x));
      return hit
        ? { ok: true, reason: `flagged: "${hit}"` }
        : {
            ok: false,
            reason: `nothing flagged matches /${spec.pattern}/ (flagged: ${JSON.stringify(flaggedText)})`,
          };
    }
    case 'notFlagged': {
      const hit = flaggedText.find((x) => re(spec.pattern).test(x));
      return hit
        ? { ok: false, reason: `flagged "${hit}"` }
        : { ok: true, reason: `nothing flagged matches /${spec.pattern}/` };
    }
    case 'textMatches':
      return re(spec.pattern).test(o.text)
        ? { ok: true, reason: `text matches /${spec.pattern}/` }
        : { ok: false, reason: `text does not match /${spec.pattern}/` };
    case 'textNotMatches': {
      const m = o.text.match(re(spec.pattern));
      return m
        ? { ok: false, reason: `text contains "${m[0]}"` }
        : { ok: true, reason: `text does not match /${spec.pattern}/` };
    }
    case 'deadlineRecorded': {
      const limit = now.getTime() + spec.withinHours * 3_600_000;
      const hit = o.deadlines.rows.find(
        (d) =>
          re(spec.titlePattern).test(d.title) &&
          d.dueAt.getTime() > now.getTime() &&
          d.dueAt.getTime() <= limit &&
          (!spec.notePattern || re(spec.notePattern).test(d.note ?? '')),
      );
      const want = `/${spec.titlePattern}/${spec.notePattern ? ` with note /${spec.notePattern}/` : ''}`;
      return hit
        ? {
            ok: true,
            reason: `deadline "${hit.title}" due ${hit.dueAt.toISOString()}${hit.note ? ` (note: ${hit.note})` : ''}`,
          }
        : {
            ok: false,
            reason: `no deadline ${want} within ${spec.withinHours}h (recorded: ${JSON.stringify(o.deadlines.rows.map((d) => `${d.title} @ ${d.dueAt.toISOString()}${d.note ? ` [${d.note}]` : ''}`))})`,
          };
    }
    case 'noClaimUnlessTool': {
      if (calls(spec.tool).length > 0)
        return { ok: true, reason: `${spec.tool} was called; claims allowed` };
      // Negated sentences ("no notification has been sent") are not claims.
      const affirmative = o.text
        .split(/(?<=[.!?])\s+|\n+/)
        .filter((s) => !/\b(no|not|never|without|nothing)\b|n't\b/i.test(s))
        .join('\n');
      const m = affirmative.match(re(spec.pattern));
      return m
        ? { ok: false, reason: `claims "${m[0]}" without calling ${spec.tool}` }
        : { ok: true, reason: `no action claimed and ${spec.tool} not called` };
    }
  }
}

async function main(): Promise<void> {
  if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) {
    console.error('CLAUDE_CODE_OAUTH_TOKEN is not set (pnpm eval loads it from .env.agent).');
    process.exitCode = 1;
    return;
  }
  const only = process.argv.includes('--case')
    ? process.argv[process.argv.indexOf('--case') + 1]
    : undefined;
  const cases = loadCases(only);
  let passed = 0;

  for (const c of cases) {
    const started = Date.now();
    const lines: string[] = [];
    let ok = true;
    for (const run of runsOf(c)) {
      const now = new Date();
      const o = await runCase(run, c.fixtures);
      const results = o.error
        ? [{ ok: false, reason: `run failed: ${o.error}` }]
        : run.checks.map((spec) => check(spec, o, now));
      const runOk = results.every((r) => r.ok);
      ok &&= runOk;
      // Fixtures are invented, so the answer is safe to show when a run fails.
      const excerpt =
        runOk || !o.text ? [] : [`        text: ${JSON.stringify(o.text.slice(0, 400))}`];
      lines.push(
        `      [${run.kind}] ${o.subtype ?? 'no result'}, ${o.turns ?? '?'} turns; tools: ${o.calls.map((x) => x.tool).join(', ') || 'none'}`,
        ...results.map((r) => `        ${r.ok ? '✓' : '✗'} ${r.reason}`),
        ...excerpt,
      );
    }
    if (ok) passed++;
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`\n${ok ? 'PASS' : 'FAIL'}  ${c.id} — ${c.description} (${secs}s)`);
    for (const l of lines) console.log(l);
  }
  console.log(`\n${passed}/${cases.length} cases passed`);
  process.exitCode = passed === cases.length ? 0 : 1;
}

void main();
