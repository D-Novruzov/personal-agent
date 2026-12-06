import type { AutonomyLevel, RunMode } from './modes';

/**
 * Run profiles = the permission model. A tool is visible to a run only if its
 * autonomy level is in the run's profile.
 *
 * - chat:           read + write-reversible + gated (send_email only DRAFTS here:
 *                   it creates a PENDING action and returns "awaiting approval")
 * - scheduled:      read + write-reversible (no send_email at all)
 * - execute-action: gated only (send_email, checked by the sendGuard hook)
 */
export const RUN_PROFILES: Readonly<Record<RunMode, readonly AutonomyLevel[]>> = {
  chat: ['read', 'write-reversible', 'gated'],
  scheduled: ['read', 'write-reversible'],
  'execute-action': ['gated'],
};

/**
 * Built-in Claude Code tools per mode. Everything else (Bash, Edit, Write, …)
 * is unavailable. `Agent` lets the main loop delegate to the researcher subagent.
 */
export const BUILTIN_TOOLS: Readonly<Record<RunMode, readonly string[]>> = {
  chat: ['Agent', 'WebSearch', 'WebFetch'],
  scheduled: ['Agent', 'WebSearch', 'WebFetch'],
  'execute-action': [],
};

/** Modes that may delegate to subagents and use skills. */
export const USES_SKILLS_AND_SUBAGENTS: Readonly<Record<RunMode, boolean>> = {
  chat: true,
  scheduled: true,
  'execute-action': false,
};
