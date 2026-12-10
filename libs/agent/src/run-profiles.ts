import type { AutonomyLevel, RunMode } from './modes';
import { BUILTIN, MCP } from './tool-names';

/**
 * Run profiles = the permission model (permissions docs).
 *
 * - chat:           read + write-reversible + gated. send_email only DRAFTS here
 *                   (creates a PENDING action, returns "awaiting approval").
 * - scheduled:      read + write-reversible. send_email is also in disallowedTools.
 * - execute-action: gated only (send_email, checked by the sendGuard hook).
 */
export const RUN_PROFILES: Readonly<Record<RunMode, readonly AutonomyLevel[]>> = {
  chat: ['read', 'write-reversible', 'gated'],
  scheduled: ['read', 'write-reversible'],
  'execute-action': ['gated'],
};

/**
 * Built-ins added back on top of `tools: []` (which removes them all).
 * - Skill: required in an explicit tools list for skills to be invocable.
 * - Agent: only where delegation to the researcher is allowed.
 * - WebSearch/WebFetch: the researcher's tools; a subagent's `tools` doesn't
 *   pre-approve, so they must be allowed for the run.
 */
export const BUILTIN_TOOLS: Readonly<Record<RunMode, readonly string[]>> = {
  chat: [BUILTIN.SKILL, BUILTIN.AGENT, BUILTIN.WEB_SEARCH, BUILTIN.WEB_FETCH],
  scheduled: [BUILTIN.SKILL, BUILTIN.AGENT, BUILTIN.WEB_SEARCH, BUILTIN.WEB_FETCH],
  'execute-action': [],
};

/**
 * Deny rules. A forked subagent would copy the whole conversation; never allowed.
 * scheduled: notifications are sent by the job consumers in code (the agent
 * only writes wording), so notify_user is denied there — no duplicate pushes.
 */
export const DISALLOWED_TOOLS: Readonly<Record<RunMode, readonly string[]>> = {
  chat: ['Agent(fork)'],
  scheduled: ['Agent(fork)', MCP.SEND_EMAIL, MCP.NOTIFY_USER],
  'execute-action': ['Agent(fork)'],
};

/** Skills enabled per mode. Scheduled runs pass the ones they need per request. */
export const ALL_SKILLS = [
  'morning-brief',
  'inbox-triage',
  'deadline-extraction',
  'email-reply',
  'stock-research',
] as const;
export type SkillName = (typeof ALL_SKILLS)[number];

/**
 * The explicit skill list per mode — always a list, never "all". Passing a
 * list to the SDK's `skills` option keeps Claude Code's bundled skills out of
 * the system prompt, and the skillGuard hook denies invoking anything else.
 * Scheduled runs narrow this further per request (e.g. the topics' skills).
 */
export const SKILLS: Readonly<Record<RunMode, readonly SkillName[]>> = {
  chat: ALL_SKILLS,
  scheduled: ['morning-brief', 'inbox-triage', 'deadline-extraction', 'stock-research'],
  'execute-action': [],
};

export const MAX_TURNS: Readonly<Record<RunMode, number>> = {
  chat: 20,
  scheduled: 40,
  'execute-action': 3,
};

/** Spend cap per run (USD, the SDK's estimate, subagents included). */
export const MAX_BUDGET_USD: Readonly<Record<RunMode, number>> = {
  chat: 1,
  scheduled: 2,
  'execute-action': 0.25,
};
