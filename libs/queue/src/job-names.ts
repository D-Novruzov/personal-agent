/**
 * Canonical pg-boss queue names.
 *
 *   scheduler (cron tick)        agent (consumer, calls query())
 *   morning-brief  --enqueue-->  run-brief
 *   daily-alerts   --enqueue-->  run-alerts
 *   POST /actions/:id/approve -> execute-approved-action
 *   a job of the three above that finally fails -> job-failed (dead letter)
 *   a tick that finally fails (scheduler)  -> notify-failure (agent sends the push)
 */
export const JOB_NAMES = {
  MORNING_BRIEF_TICK: 'morning-brief',
  DAILY_ALERTS_TICK: 'daily-alerts',
  RUN_BRIEF: 'run-brief',
  RUN_ALERTS: 'run-alerts',
  EXECUTE_APPROVED_ACTION: 'execute-approved-action',
  JOB_FAILED: 'job-failed',
  NOTIFY_FAILURE: 'notify-failure',
} as const;

export type JobName = (typeof JOB_NAMES)[keyof typeof JOB_NAMES];
