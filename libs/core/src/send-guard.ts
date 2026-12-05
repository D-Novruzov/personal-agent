import type { Account } from './accounts';
import type { Action } from './domain';
import type { OutboundEmail } from './mail';

/** The concrete send about to happen, paired with its originating action. */
export interface SendCall {
  account: Account;
  email: OutboundEmail;
}

export type GuardResult = { allowed: true } | { allowed: false; reason: string };

export const allow = (): GuardResult => ({ allowed: true });
export const deny = (reason: string): GuardResult => ({ allowed: false, reason });

/**
 * Chain of Responsibility: each guard inspects a pending send and either
 * allows it or denies with a reason. The sender runs every guard and aborts
 * on the first denial. Guards are added in later milestones (rate limits,
 * recipient allow-lists, business hours, ...).
 */
export interface SendGuard {
  check(call: SendCall, action: Action): GuardResult | Promise<GuardResult>;
}

/** Runs guards in order; returns the first denial, or allow if all pass. */
export async function runGuards(
  guards: readonly SendGuard[],
  call: SendCall,
  action: Action,
): Promise<GuardResult> {
  for (const guard of guards) {
    const result = await guard.check(call, action);
    if (!result.allowed) return result;
  }
  return allow();
}
