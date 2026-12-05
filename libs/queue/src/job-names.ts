/** Canonical job names. Both producers (api) and consumers (worker) use these. */
export const JOB_NAMES = {
  PING: 'ping',
  HEARTBEAT: 'heartbeat',
} as const;

export type JobName = (typeof JOB_NAMES)[keyof typeof JOB_NAMES];
