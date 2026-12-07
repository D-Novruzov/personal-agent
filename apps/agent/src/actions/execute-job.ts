import type { EnqueueOptions } from '@agent/core';

/**
 * Idempotency for execute-approved-action: one job per action per hour slot.
 * pg-boss dedupes a singletonKey only together with singletonSeconds (slots
 * aligned to the Unix epoch). A duplicate is harmless anyway: the consumer
 * skips anything not APPROVED and the sendGuard claim allows one send.
 */
export const EXECUTE_SINGLETON_SECONDS = 3600;

export const executeJobKey = (actionId: string) => `action:${actionId}`;

export const executeJobOptions = (actionId: string): EnqueueOptions => ({
  singletonKey: executeJobKey(actionId),
  singletonSeconds: EXECUTE_SINGLETON_SECONDS,
});
