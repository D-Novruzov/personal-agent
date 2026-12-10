/**
 * pnpm smoke — runs the agent against the REAL services through the real code
 * paths and prints a short, secret-free report.
 *
 * ALWAYS A DRY RUN: every run is built with `dryRun: true`, so tools that are
 * not read-only (add_deadline, update_watchlist, remember, save_brief,
 * notify_user, send_email drafts) only answer "DRY RUN: would …". Reads hit
 * Gmail, Finnhub and Postgres for real; nothing is written or notified.
 *
 *   a) a chat query (AgentOptions.build('chat') + query(), as ChatController does)
 *   b) the run-brief consumer's agent run for the enabled topics (NOT saved)
 *   0) watchlist check: get_quote (the real tool handler) for every watchlist
 *      ticker; lists the ones the market-data plan does not cover
 *   c) unknown-ticker probe: an unavailable symbol is reported, not a failure
 *   d) a pruner probe: get_quote with an extra outputPruner capped at 40 chars,
 *      to check that updatedToolOutput (a string) reaches the model
 *
 * Prints: tools called (arguments with email addresses masked), result subtype,
 * turns, duration and the final text / structured output. Never tokens, never
 * email bodies (tool results are reported by size and error line only).
 *
 * Needs Postgres reachable from the host. If DATABASE_URL points at the
 * compose service name "postgres", the script uses 127.0.0.1 instead, so
 * publish the port first with the dev overlay:
 *   docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres
 */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  AgentModule,
  TOOL,
  TOOL_REGISTRY,
  type ToolRegistry,
  AgentOptions,
  checkInit,
  invokeTool,
  loadSdk,
  observe,
  outputPrunerHook,
  type HookCallback,
  type RunObserver,
  type SdkMessage,
} from '@agent/agent';
import { agentEnvSchema, validateEnv } from '@agent/contracts';
import { DbModule } from '@agent/db';
import { WATCHLIST_REPOSITORY, type WatchlistRepository } from '@agent/core';
import { AdaptersModule } from '../src/adapters/adapters.module';
import { JobNotifier } from '../src/jobs/job-notifier';
import { RunBriefConsumer } from '../src/jobs/run-brief.consumer';

const CHAT_PROMPT =
  "What's NVDA's price today, and is there anything about deadlines in my university inbox this week?";
const PRUNER_PROBE_PROMPT =
  'Call get_quote for AAPL once and quote the raw tool output back to me verbatim, nothing else.';
const ERROR_PROBE_PROMPT =
  'Get the quote for the ticker ZZZZQX with the get_quote tool and tell me what the tool returned.';

// --- output hygiene ---------------------------------------------------------------

const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9-]+\.)*([A-Za-z]{2,})\b/g;
/** lindqvist@uni.example.edu -> l***@***.edu */
const mask = (text: string) =>
  text.replace(EMAIL, (_m, first: string, _d, tld: string) => `${first}***@***.${tld}`);
const short = (text: string, max = 160) => (text.length > max ? `${text.slice(0, max)}…` : text);

// --- what we record per run ---------------------------------------------------------

interface HookSeen {
  event: string;
  tool: string;
  responseShape?: string;
  isError?: boolean;
  /** PostToolUseFailure: shape and first line of `error`. */
  error?: string;
}

interface RunReport {
  init?: { model: string; tools: number; skills: string[]; mcp: string };
  calls: string[];
  results: string[];
  hooks: HookSeen[];
  result?: {
    subtype: string;
    turns: number;
    durationMs: number;
    text: string;
    structured?: unknown;
  };
}

/** Describes a value's shape without its content: string(123) / array[text] / object{content,…}. */
function shapeOf(v: unknown): string {
  if (typeof v === 'string') return `string(${v.length})`;
  if (Array.isArray(v)) {
    return `array[${v.map((x) => (x && typeof x === 'object' && 'type' in x ? String(x.type) : typeof x)).join(',')}]`;
  }
  if (v && typeof v === 'object') return `object{${Object.keys(v).join(',')}}`;
  return typeof v;
}

function observer(report: RunReport): RunObserver {
  const record =
    (event: string): HookCallback =>
    async (input) => {
      const i = input as Record<string, unknown>;
      const response = i.tool_response;
      const isError =
        response && typeof response === 'object' && 'isError' in response
          ? Boolean((response as { isError?: unknown }).isError)
          : undefined;
      report.hooks.push({
        event,
        tool: String(i.tool_name),
        responseShape: event === 'PostToolUse' ? shapeOf(response) : undefined,
        isError,
        error:
          event === 'PostToolUseFailure'
            ? `${shapeOf(i.error)} "${mask(short(String(i.error ?? '').split('\n')[0] ?? '', 100))}"`
            : undefined,
      });
      return {};
    };
  return {
    hooks: {
      PostToolUse: [{ matcher: '^mcp__agent__', hooks: [record('PostToolUse')] }],
      PostToolUseFailure: [{ matcher: '^mcp__agent__', hooks: [record('PostToolUseFailure')] }],
    },
    onMessage: (m) => collect(report, m),
  };
}

function collect(report: RunReport, m: SdkMessage): void {
  if (m.type === 'system' && m.subtype === 'init') {
    const mcp = m.mcp_servers.find((s) => s.name === 'agent');
    report.init = {
      model: m.model,
      tools: m.tools.length,
      skills: m.skills,
      mcp: mcp?.status ?? 'missing',
    };
    return;
  }
  const sub =
    m.type !== 'result' && 'parent_tool_use_id' in m && m.parent_tool_use_id
      ? '  [researcher] '
      : '';
  if (m.type === 'assistant') {
    for (const b of m.message.content) {
      if (b.type === 'tool_use')
        report.calls.push(`${sub}${b.name} ${mask(JSON.stringify(b.input))}`);
    }
    return;
  }
  if (m.type === 'user' && Array.isArray(m.message.content)) {
    for (const b of m.message.content) {
      if (b.type !== 'tool_result') continue;
      const text = Array.isArray(b.content)
        ? b.content.map((c) => ('text' in c ? c.text : '')).join('')
        : String(b.content ?? '');
      report.results.push(
        b.is_error
          ? `${sub}ERROR ${mask(short(text.split('\n').slice(0, 2).join(' | ')))}`
          : `${sub}ok (${text.length} chars)`,
      );
    }
    return;
  }
  if (m.type === 'result') {
    report.result = {
      subtype: m.subtype,
      turns: m.num_turns,
      durationMs: m.duration_ms,
      text: m.subtype === 'success' ? m.result : m.errors.join('; '),
      structured: m.subtype === 'success' ? m.structured_output : undefined,
    };
  }
}

function print(title: string, r: RunReport, extra?: string): void {
  console.log(`\n=== ${title} ===`);
  if (r.init) {
    console.log(`init: model=${r.init.model} tools=${r.init.tools} mcp(agent)=${r.init.mcp}`);
    console.log(`skills: ${r.init.skills.join(', ')}`);
  }
  console.log('tools called:');
  for (const c of r.calls) console.log(`  - ${c}`);
  if (r.calls.length === 0) console.log('  (none)');
  console.log('tool results:');
  for (const x of r.results) console.log(`  - ${x}`);
  console.log('hooks seen (mcp__agent__*):');
  for (const h of r.hooks) {
    console.log(
      `  - ${h.event} ${h.tool}${h.responseShape ? ` tool_response=${h.responseShape}` : ''}${h.isError !== undefined ? ` isError=${h.isError}` : ''}${h.error ? ` error=${h.error}` : ''}`,
    );
  }
  if (r.result) {
    const { subtype, turns, durationMs } = r.result;
    console.log(`result: ${subtype}, turns=${turns}, duration=${(durationMs / 1000).toFixed(1)}s`);
    console.log('final:');
    console.log(mask(extra ?? r.result.text));
  } else {
    console.log('result: (none)');
  }
}

// --- wiring ---------------------------------------------------------------------------

@Module({
  imports: [DbModule, AdaptersModule, AgentModule],
  providers: [RunBriefConsumer, JobNotifier],
})
class SmokeModule {}

function useHostDatabase(): void {
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (url.hostname === 'postgres' && !existsSync('/.dockerenv')) {
    url.hostname = '127.0.0.1';
    process.env.DATABASE_URL = url.toString();
    console.log('db: compose host "postgres" -> 127.0.0.1 (needs docker-compose.dev.yml)');
  }
}

/** get_quote through the real tool handler for every watchlist ticker. False if any call errors. */
async function watchlistCheck(registry: ToolRegistry, watchlist: WatchlistRepository) {
  const tickers = (await watchlist.list()).map((i) => i.ticker);
  const tool = registry.get(TOOL.GET_QUOTE)!;
  const ctx = { mode: 'chat' as const, dryRun: true };
  console.log(`\n=== 0) watchlist check: get_quote for ${tickers.length} tickers ===`);
  const unavailable: string[] = [];
  let errors = 0;
  for (const symbol of tickers) {
    const r = await invokeTool(tool, { symbol }, ctx);
    const s = r.structuredContent as
      | { available: boolean; changePct?: number; crossesDropThreshold?: boolean; stale?: boolean }
      | undefined;
    if (r.isError) {
      errors++;
      console.log(`  ${symbol.padEnd(6)} ERROR ${short(r.content[0]?.text.split('\n')[0] ?? '')}`);
    } else if (!s?.available) {
      unavailable.push(symbol);
      console.log(`  ${symbol.padEnd(6)} unavailable (plan does not cover it)`);
    } else {
      const flag = s.stale
        ? '  stale (markets closed)'
        : s.crossesDropThreshold
          ? '  crosses drop threshold'
          : '';
      console.log(`  ${symbol.padEnd(6)} ok ${s.changePct}%${flag}`);
    }
  }
  console.log(`unavailable on the current plan: ${unavailable.join(', ') || 'none'}`);
  return errors === 0;
}

async function chat(
  agentOptions: AgentOptions,
  prompt: string,
  extra: RunObserver['hooks'] = {},
): Promise<RunReport> {
  const report: RunReport = { calls: [], results: [], hooks: [] };
  const obs = observer(report);
  const { query } = await loadSdk();
  const options = observe(observe(await agentOptions.build('chat', { dryRun: true }), obs), {
    hooks: extra,
  });
  try {
    for await (const m of query({ prompt, options })) {
      obs.onMessage?.(m);
      checkInit(m, options);
    }
  } catch (err) {
    if (!report.result) throw err;
  }
  return report;
}

const BRIEF_TURN_GOAL = 12;

async function main(): Promise<void> {
  validateEnv(agentEnvSchema, process.env); // fail fast; messages name variables only
  useHostDatabase();
  console.log('DRY RUN: write tools only describe what they would do; nothing is saved or sent.');

  const app = await NestFactory.createApplicationContext(SmokeModule, {
    logger: ['error', 'warn', 'log'],
  });
  let failed = false;
  try {
    const agentOptions = app.get(AgentOptions);

    failed ||= !(await watchlistCheck(app.get(TOOL_REGISTRY), app.get(WATCHLIST_REPOSITORY)));

    const a = await chat(agentOptions, CHAT_PROMPT);
    print(`a) chat: "${CHAT_PROMPT}"`, a);
    failed ||= a.result?.subtype !== 'success';

    const b: RunReport = { calls: [], results: [], hooks: [] };
    let briefText: string | undefined;
    try {
      const brief = await app
        .get(RunBriefConsumer)
        .produce(
          { trigger: 'manual', requestedAt: new Date().toISOString() },
          { observer: observer(b), dryRun: true },
        );
      briefText = brief
        ? `${brief.markdown}\n\nflagged: ${JSON.stringify(brief.flagged)}`
        : '(no enabled topics)';
    } catch (err) {
      failed = true;
      briefText = `brief failed: ${err instanceof Error ? err.message : String(err)}`;
    }
    print('b) run-brief (enabled topics, dry run, not saved)', b, briefText);
    failed ||= b.result?.subtype !== 'success';
    const briefTurns = b.result?.turns;
    console.log(
      `brief turns: ${briefTurns ?? '?'} (goal ≤ ${BRIEF_TURN_GOAL}${briefTurns !== undefined && briefTurns > BRIEF_TURN_GOAL ? ' — OVER GOAL' : ''})`,
    );

    const c = await chat(agentOptions, ERROR_PROBE_PROMPT);
    print('c) unknown-ticker probe', c);

    const d = await chat(agentOptions, PRUNER_PROBE_PROMPT, {
      PostToolUse: [{ matcher: '^mcp__agent__get_quote$', hooks: [outputPrunerHook(40)] }],
    });
    print('d) pruner probe: get_quote output cut to 40 chars', d);
  } finally {
    await app.close();
  }
  process.exitCode = failed ? 1 : 0;
}

main().catch((err: unknown) => {
  console.error(`smoke failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
