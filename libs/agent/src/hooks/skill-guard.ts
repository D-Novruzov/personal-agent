import type { HookCallback, HookJSONOutput } from '../sdk';
import { BUILTIN } from '../tool-names';

/** Hook matcher: the built-in Skill tool only. */
export const SKILL_MATCHER = `^${BUILTIN.SKILL}$`;

/** True when `requested` is one of `allowed` (exact, or the ":name" suffix of a plugin skill). */
export function isAllowedSkill(requested: string, allowed: readonly string[]): boolean {
  const name = requested.trim();
  return allowed.some((a) => name === a || name.endsWith(`:${a}`));
}

/**
 * PreToolUse guard on the Skill tool. The `skills` option only limits which
 * skills are described in the system prompt; Claude Code's bundled skills
 * (code-review, simplify, …) are still discovered and appear in system/init.
 * This hook guarantees that only the run's explicit skill list can be invoked.
 */
export function skillGuardHook(allowed: readonly string[]): HookCallback {
  return async (input, _toolUseID, _opts): Promise<HookJSONOutput> => {
    const event = input as { tool_name?: string; tool_input?: { skill?: unknown } };
    if (event.tool_name !== BUILTIN.SKILL) return {};
    const requested = typeof event.tool_input?.skill === 'string' ? event.tool_input.skill : '';
    if (requested && isAllowedSkill(requested, allowed)) return {};
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `Skill "${requested}" is not available in this run. Available: ${allowed.join(', ') || 'none'}.`,
      },
    };
  };
}
