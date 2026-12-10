import { JOB_NAMES, type JobName } from './job-names';

/**
 * Per-queue policy, applied with pg-boss createQueue + updateQueue (10.4.x:
 * createQueue is INSERT … ON CONFLICT DO NOTHING, so updateQueue is what
 * changes an existing queue). Jobs inherit these unless send() overrides them.
 *
 * - retryLimit:  retries after the first attempt (0 = never retried)
 * - retryDelay:  seconds before a retry
 * - expireInMinutes: an active job running longer than this fails (and may retry)
 * - deadLetter:  where a job goes after its last failed attempt
 */
export interface QueuePolicy {
  retryLimit: number;
  retryDelay?: number;
  expireInMinutes?: number;
  deadLetter?: JobName;
}

const AGENT_DEAD_LETTER = JOB_NAMES.JOB_FAILED;

export const QUEUE_POLICIES: Readonly<Record<JobName, QueuePolicy>> = {
  // Cron ticks only enqueue; a Postgres blip is worth two quick retries.
  [JOB_NAMES.MORNING_BRIEF_TICK]: { retryLimit: 2, retryDelay: 60 },
  [JOB_NAMES.DAILY_ALERTS_TICK]: { retryLimit: 2, retryDelay: 60 },
  // One retry 10 minutes later (e.g. an upstream outage); a run never takes 30 minutes.
  [JOB_NAMES.RUN_BRIEF]: {
    retryLimit: 1,
    retryDelay: 600,
    expireInMinutes: 30,
    deadLetter: AGENT_DEAD_LETTER,
  },
  // Alerts are for today: no retry, tomorrow's run covers the next day.
  [JOB_NAMES.RUN_ALERTS]: { retryLimit: 0, expireInMinutes: 20, deadLetter: AGENT_DEAD_LETTER },
  // Never retry a send: a retry could send the email twice.
  [JOB_NAMES.EXECUTE_APPROVED_ACTION]: {
    retryLimit: 0,
    expireInMinutes: 10,
    deadLetter: AGENT_DEAD_LETTER,
  },
  // The dead-letter consumer only notifies; a failed notification is not retried.
  [JOB_NAMES.JOB_FAILED]: { retryLimit: 0, expireInMinutes: 5 },
  // A failed tick's push (the scheduler has no push keys). Not dead-lettered:
  // if even this fails, the JobRun row still shows the tick's error.
  [JOB_NAMES.NOTIFY_FAILURE]: { retryLimit: 2, retryDelay: 60, expireInMinutes: 5 },
};

/** Policy for a queue name; unknown names get pg-boss defaults (no options). */
export function queuePolicy(name: string): QueuePolicy | undefined {
  return (QUEUE_POLICIES as Record<string, QueuePolicy>)[name];
}

/** A queue's policy as pg-boss createQueue/updateQueue options (10.4 stores expireInSeconds). */
export function pgBossQueueOptions(name: string): {
  retryLimit?: number;
  retryDelay?: number;
  expireInSeconds?: number;
  deadLetter?: string;
} {
  const policy = queuePolicy(name);
  if (!policy) return {};
  const options = {
    retryLimit: policy.retryLimit,
    retryDelay: policy.retryDelay,
    expireInSeconds: policy.expireInMinutes ? policy.expireInMinutes * 60 : undefined,
    deadLetter: policy.deadLetter,
  };
  return Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined));
}
