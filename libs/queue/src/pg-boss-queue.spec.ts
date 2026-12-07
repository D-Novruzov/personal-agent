import { describe, expect, it } from 'vitest';
import { previousRun } from './cron';
import { JOB_NAMES } from './job-names';
import { PgBossQueue, type PgBossLike } from './pg-boss-queue';
import { QUEUE_POLICIES } from './queue-policies';

/** Hand-written pg-boss stand-in: records queue definitions and sends. */
class FakeBoss {
  created: Array<{ name: string; options: Record<string, unknown> }> = [];
  updated: Array<{ name: string; options: Record<string, unknown> }> = [];
  sent: Array<{ name: string; data: object; options: object }> = [];
  schedules = ['morning-brief', 'old-weekly-digest'];
  unscheduled: string[] = [];
  on() {}
  async createQueue(name: string, options: Record<string, unknown>) {
    this.created.push({ name, options });
  }
  async updateQueue(name: string, options: Record<string, unknown>) {
    this.updated.push({ name, options });
  }
  async send(name: string, data: object, options: object) {
    this.sent.push({ name, data, options });
    return 'job-1';
  }
  async getSchedules() {
    return this.schedules.map((name) => ({ name }));
  }
  async unschedule(name: string) {
    this.unscheduled.push(name);
  }
  sql: Array<{ text: string; values: unknown[] }> = [];
  liveKeys = new Set<string>();
  getDb() {
    return {
      executeSql: async (text: string, values: unknown[]) => {
        this.sql.push({ text, values });
        return { rows: this.liveKeys.has(String(values[1])) ? [{ '?column?': 1 }] : [] };
      },
    };
  }
}

const setup = () => {
  const boss = new FakeBoss();
  return { boss, queue: new PgBossQueue(boss as unknown as PgBossLike) };
};

describe('queue policies (pg-boss 10.4 createQueue + updateQueue)', () => {
  it('the policy table matches the spec', () => {
    expect(QUEUE_POLICIES).toEqual({
      'morning-brief': { retryLimit: 2, retryDelay: 60 },
      'daily-alerts': { retryLimit: 2, retryDelay: 60 },
      'run-brief': {
        retryLimit: 1,
        retryDelay: 600,
        expireInMinutes: 30,
        deadLetter: 'job-failed',
      },
      'run-alerts': { retryLimit: 0, expireInMinutes: 20, deadLetter: 'job-failed' },
      'execute-approved-action': {
        retryLimit: 0,
        expireInMinutes: 10,
        deadLetter: 'job-failed',
      },
      'job-failed': { retryLimit: 0, expireInMinutes: 5 },
    });
  });

  it('creates the dead letter first, then the queue, and updates existing queues', async () => {
    const { boss, queue } = setup();
    await queue.enqueue(JOB_NAMES.RUN_BRIEF, { trigger: 'manual' });
    expect(boss.created.map((c) => c.name)).toEqual(['job-failed', 'run-brief']);
    const runBrief = {
      name: 'run-brief',
      retryLimit: 1,
      retryDelay: 600,
      // pg-boss stores expireInSeconds for queues (not the minute alias).
      expireInSeconds: 1800,
      deadLetter: 'job-failed',
    };
    expect(boss.created[1]!.options).toEqual(runBrief);
    expect(boss.updated.find((u) => u.name === 'run-brief')!.options).toEqual(runBrief);
  });

  it('each queue is set up once per process', async () => {
    const { boss, queue } = setup();
    await queue.enqueue(JOB_NAMES.RUN_ALERTS, {});
    await queue.enqueue(JOB_NAMES.RUN_ALERTS, {});
    await queue.enqueue(JOB_NAMES.EXECUTE_APPROVED_ACTION, {});
    expect(boss.created.map((c) => c.name)).toEqual([
      'job-failed',
      'run-alerts',
      'execute-approved-action',
    ]);
    expect(boss.created[1]!.options).toEqual({
      name: 'run-alerts',
      retryLimit: 0,
      expireInSeconds: 1200,
      deadLetter: 'job-failed',
    });
  });

  it('passes idempotency keys through to send()', async () => {
    const { boss, queue } = setup();
    await queue.enqueue(
      'run-brief',
      { x: 1 },
      { singletonKey: 'brief:manual', singletonSeconds: 120 },
    );
    expect(boss.sent).toEqual([
      {
        name: 'run-brief',
        data: { x: 1 },
        options: { singletonKey: 'brief:manual', singletonSeconds: 120 },
      },
    ]);
  });

  it('lists and removes schedules', async () => {
    const { boss, queue } = setup();
    expect(await queue.scheduleNames()).toEqual(['morning-brief', 'old-weekly-digest']);
    await queue.unschedule('old-weekly-digest');
    expect(boss.unscheduled).toEqual(['old-weekly-digest']);
  });
});

describe('previousRun (cron in APP_TZ)', () => {
  it('07:30 Tbilisi is 03:30 UTC', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    expect(previousRun('30 7 * * *', 'Asia/Tbilisi', now).toISOString()).toBe(
      '2026-12-08T03:30:00.000Z',
    );
  });

  it("before today's time it returns yesterday's run; exactly at the time it returns now", () => {
    expect(
      previousRun('30 7 * * *', 'Asia/Tbilisi', new Date('2026-12-08T03:00:00Z')).toISOString(),
    ).toBe('2026-12-07T03:30:00.000Z');
    expect(
      previousRun('30 7 * * *', 'Asia/Tbilisi', new Date('2026-12-08T03:30:00Z')).toISOString(),
    ).toBe('2026-12-08T03:30:00.000Z');
  });
});

describe('hasLiveJob (re-enqueue sweep)', () => {
  it('asks pg-boss for a created/retry/active job with the singleton key', async () => {
    const { boss, queue } = setup();
    boss.liveKeys.add('action:a1');
    expect(await queue.hasLiveJob(JOB_NAMES.EXECUTE_APPROVED_ACTION, 'action:a1')).toBe(true);
    expect(await queue.hasLiveJob(JOB_NAMES.EXECUTE_APPROVED_ACTION, 'action:a2')).toBe(false);
    expect(boss.sql[0]!.text).toMatch(
      /FROM pgboss\.job WHERE name = \$1 AND singleton_key = \$2 AND state < 'completed'/,
    );
    expect(boss.sql[0]!.values).toEqual([JOB_NAMES.EXECUTE_APPROVED_ACTION, 'action:a1']);
  });
});
