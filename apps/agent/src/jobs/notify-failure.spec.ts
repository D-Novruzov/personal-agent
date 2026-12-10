import { describe, expect, it } from 'vitest';
import { JobNotifier } from './job-notifier';
import { NotifyFailureConsumer } from './notify-failure.consumer';
import { FakeAlertsSent, FakeNotifier, FakeRuns } from './test-fakes';

const setup = () => {
  const notifier = new FakeNotifier();
  const runs = new FakeRuns();
  const consumer = new NotifyFailureConsumer(new JobNotifier(notifier, new FakeAlertsSent()), runs);
  return { notifier, runs, consumer };
};

const payload = {
  job: 'morning-brief',
  reason: 'throttling interval 86400s cannot exceed archive interval 43200s',
  failedAt: '2026-12-08T03:32:00.000Z',
};

describe('notify-failure: a scheduler tick failed for good', () => {
  it('pushes "Scheduled morning brief failed" with the reason, and records the outcome', async () => {
    const { notifier, runs, consumer } = setup();
    await consumer.handle(payload);
    expect(notifier.sent).toEqual([
      { title: 'Scheduled morning brief failed', body: payload.reason, screen: 'dashboard' },
    ]);
    expect(runs.last).toMatchObject({
      jobName: 'notify-failure',
      status: 'SUCCEEDED',
      outcome: 'sent to 1 device(s)',
    });
  });

  it('pushes once per tick per local day', async () => {
    const { notifier, runs, consumer } = setup();
    await consumer.handle(payload);
    await consumer.handle(payload);
    expect(notifier.sent).toHaveLength(1);
    expect(runs.last.outcome).toMatch(/^already notified today/);
  });

  it('a push nobody received is reported, and not counted as sent (a later failure retries)', async () => {
    const { notifier, runs, consumer } = setup();
    notifier.devices = 0;
    await consumer.handle(payload);
    expect(runs.last.outcome).toBe('push failed: no devices subscribed');
    notifier.devices = 1;
    await consumer.handle(payload);
    expect(runs.last.outcome).toBe('sent to 1 device(s)');
  });
});
