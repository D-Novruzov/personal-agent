import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import PgBoss from 'pg-boss';
import { isFinalAttempt, localDate, type JobRun } from '@agent/core';
import { PrismaJobRunRepository, PrismaService } from '@agent/db';
import {
  dailyJobOptions,
  JOB_NAMES,
  MorningBriefJob,
  pgBossOptions,
  PgBossQueue,
  QUEUE_POLICIES,
  queuePolicy,
  SEND_OPTION_SAMPLES,
  TickRunner,
  type TickConfig,
} from '@agent/queue';

/**
 * The scheduled path against a REAL Postgres and a REAL pg-boss 10 — what the
 * unit tests' fake queue could not catch (pg-boss rejected every daily
 * singleton slot: "throttling interval 86400s cannot exceed archive interval 43200s").
 */

const TZ = 'Asia/Tbilisi';
const config: TickConfig = {
  APP_TZ: TZ,
  MORNING_BRIEF_CRON: '30 7 * * *',
  DAILY_ALERTS_CRON: '0 21 * * *',
};

const url = inject('databaseUrl');
let boss: PgBoss;
let queue: PgBossQueue;
let prisma: PrismaService;
let jobRuns: PrismaJobRunRepository;

const jobsIn = async (name: string) =>
  (
    await boss
      .getDb()
      .executeSql(
        `SELECT id, data, singleton_key, extract(epoch FROM singleton_on)::bigint AS slot, state FROM pgboss.job WHERE name = $1`,
        [name],
      )
  ).rows as Array<{
    id: string;
    data: Record<string, unknown>;
    singleton_key: string | null;
    /** singleton_on as Unix seconds (a timestamp without time zone, in UTC). */
    slot: string | null;
    state: string;
  }>;

async function waitFor<T>(fn: () => Promise<T | undefined>, ms = 20_000): Promise<T> {
  const until = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > until) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 250));
  }
}

beforeAll(async () => {
  process.env.DATABASE_URL = url;
  prisma = new PrismaService();
  await prisma.$connect();
  jobRuns = new PrismaJobRunRepository(prisma);
  // Exactly what QueueModule builds in both containers (schedule: true like the scheduler).
  const options = pgBossOptions({ connectionString: url, schedule: true });
  boss = new PgBoss(options);
  queue = new PgBossQueue(boss, options);
  await queue.onModuleInit();
});

afterAll(async () => {
  await queue?.onModuleDestroy();
  await prisma?.$disconnect();
});

describe('pg-boss accepts our configuration', () => {
  it('the startup self-check passes against a real pg-boss', async () => {
    const result = await queue.selfCheck();
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('every queue policy (retry, expiry, dead letter) is stored as configured', async () => {
    for (const name of Object.keys(QUEUE_POLICIES)) {
      const stored = await boss.getQueue(name);
      const policy = queuePolicy(name)!;
      expect(stored, name).toMatchObject({
        name,
        retryLimit: policy.retryLimit,
        ...(policy.retryDelay !== undefined ? { retryDelay: policy.retryDelay } : {}),
        ...(policy.expireInMinutes ? { expireInSeconds: policy.expireInMinutes * 60 } : {}),
        ...(policy.deadLetter ? { deadLetter: policy.deadLetter } : {}),
      });
    }
  });

  it('every send-option shape in use is accepted by send()', async () => {
    for (const { queue: name, options } of SEND_OPTION_SAMPLES) {
      const key = options.singletonKey ? `${options.singletonKey}:probe` : undefined;
      await expect(
        boss.send(name, { probe: true }, { ...options, ...(key ? { singletonKey: key } : {}) }),
        `${name} ${JSON.stringify(options)}`,
      ).resolves.toEqual(expect.any(String));
    }
    // Leave no probe jobs behind for the tests below.
    await boss.getDb().executeSql(`DELETE FROM pgboss.job WHERE data->>'probe' = 'true'`, []);
  });

  it("regression: pg-boss's default archive interval (12 h) rejects the one-day slot", async () => {
    const defaults = new PgBoss({ connectionString: url });
    await expect(
      defaults.send(JOB_NAMES.RUN_BRIEF, {}, dailyJobOptions('brief:2026-01-01')),
    ).rejects.toThrow('throttling interval 86400s cannot exceed archive interval 43200s');
  });
});

describe('schedule + tick -> run-brief', () => {
  let runner: TickRunner;
  let job: MorningBriefJob;
  const today = () => localDate(new Date(), TZ);

  beforeAll(async () => {
    job = new MorningBriefJob(queue, jobRuns, config);
    runner = new TickRunner(queue, [job], config);
    // As SchedulerService does on startup.
    await queue.schedule(job.name, job.cron, {}, { tz: TZ });
    await queue.register({
      name: job.name,
      handle: async (_payload, meta) =>
        void (await runner.run(job, { final: isFinalAttempt(meta) })),
    });
  });

  it('the cron schedule is stored in pg-boss in APP_TZ', async () => {
    const schedules = await boss.getSchedules();
    expect(schedules.find((s) => s.name === 'morning-brief')).toMatchObject({
      cron: '30 7 * * *',
      timezone: TZ,
    });
  });

  it('a tick (as fired by the cron) enqueues run-brief with the one-day singleton key', async () => {
    // pg-boss's timekeeper fires a schedule by sending a job to the queue of the same name.
    await boss.send(job.name, {});
    const [brief] = await waitFor(async () => {
      const rows = await jobsIn(JOB_NAMES.RUN_BRIEF);
      return rows.length ? rows : undefined;
    });
    expect(brief).toMatchObject({
      singleton_key: `brief:${today()}`,
      state: 'created',
      data: { trigger: 'schedule' },
    });
    // singleton_on is set only when singletonSeconds was accepted: a slot of one day.
    expect(brief!.slot).not.toBeNull();
    expect(Number(brief!.slot) % 86_400).toBe(0);

    const run = await waitFor<JobRun>(async () => {
      const r = await jobRuns.lastRun(job.name);
      return r && r.status !== 'RUNNING' ? r : undefined;
    });
    expect(run).toMatchObject({ status: 'SUCCEEDED', error: null, outcome: 'enqueued run-brief' });
  });

  it('a second tick the same day is skipped by our own JobRun check', async () => {
    const result = await runner.run(job, { final: true });
    expect(result.status).toBe('skipped');
    expect(await jobsIn(JOB_NAMES.RUN_BRIEF)).toHaveLength(1);
  });

  it('a second enqueue the same day is also deduplicated by pg-boss', async () => {
    const again = await queue.enqueue(
      JOB_NAMES.RUN_BRIEF,
      { trigger: 'schedule', requestedAt: new Date().toISOString() },
      dailyJobOptions(`brief:${today()}`),
    );
    expect(again).toBeNull();
    expect(await jobsIn(JOB_NAMES.RUN_BRIEF)).toHaveLength(1);
  });
});
