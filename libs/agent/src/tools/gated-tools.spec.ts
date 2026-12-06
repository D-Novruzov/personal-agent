import { describe, expect, it } from 'vitest';
import type { MailSender } from '@agent/core';
import { FakeActions } from '../test-fakes';
import type { ToolDeps } from './deps';
import { gatedTools } from './gated-tools';

const args = {
  account: 'PERSONAL' as const,
  to: ['dana@acme-careers.com'],
  subject: 'Re: role',
  body: 'Tuesday works.',
};

class RecordingSender implements MailSender {
  sent: unknown[] = [];
  async send(_a: unknown, m: unknown) {
    this.sent.push(m);
    return { id: 'gmail-1' };
  }
}

describe('send_email handler', () => {
  it('in chat only creates a PENDING action and sends nothing', async () => {
    const actions = new FakeActions();
    const sender = new RecordingSender();
    const [tool] = gatedTools({ actions, sender } as unknown as ToolDeps);
    const out = await tool!.handler(args, { mode: 'chat' });
    expect(out).toMatch(/awaiting the user's approval/i);
    expect(sender.sent).toHaveLength(0);
    const pending = await actions.listByStatus('PENDING');
    expect(pending).toHaveLength(1);
    expect(pending[0]!.payload).toEqual({ to: args.to, subject: args.subject, body: args.body });
  });

  it('in execute-action re-checks the approved row before sending', async () => {
    const actions = new FakeActions();
    const { account: _a, ...payload } = args;
    actions.seed({ id: 'x', account: 'PERSONAL', payload });
    const sender = new RecordingSender();
    const [tool] = gatedTools({ actions, sender } as unknown as ToolDeps);
    await expect(
      tool!.handler({ ...args, body: 'changed' }, { mode: 'execute-action', actionId: 'x' }),
    ).rejects.toThrowError(/send refused/);
    expect(sender.sent).toHaveLength(0);
    await expect(tool!.handler(args, { mode: 'execute-action', actionId: 'x' })).resolves.toMatch(
      /Sent/,
    );
    expect(sender.sent).toHaveLength(1);
  });
});
