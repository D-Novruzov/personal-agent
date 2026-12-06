/**
 * Canonical pg-boss queue names.
 *
 *   scheduler (cron tick)        agent (consumer, runs AgentRunner)
 *   morning-brief  --enqueue-->  run-brief
 *   daily-alerts   --enqueue-->  run-alerts
 *   POST /actions/:id/approve -> execute-approved-action
 */
export const JOB_NAMES = {
  MORNING_BRIEF_TICK: 'morning-brief',
  DAILY_ALERTS_TICK: 'daily-alerts',
  RUN_BRIEF: 'run-brief',
  RUN_ALERTS: 'run-alerts',
  EXECUTE_APPROVED_ACTION: 'execute-approved-action',
} as const;

export type JobName = (typeof JOB_NAMES)[keyof typeof JOB_NAMES];
