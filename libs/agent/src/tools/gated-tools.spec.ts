import { describe, expect, it } from 'vitest';
import type { AccountKind, MailSender } from '@agent/core';
import { FakeActions } from '../test-fakes';
import type { ToolDeps } from './deps';
import { gatedTools } from './gated-tools';

const args = {
  account: 'PERSONAL' as const,
  to: ['dana@acme-careers.com'],
  subject: 'Re: role',
  body: 'Tuesday works.',
};
const text = (r: { content: Array<{ text: string }> }) => r.content[0]!.text;

class RecordingSender implements MailSender {
  sent: unknown[] = [];
  canSend(account: AccountKind) {
    return account === 'PERSONAL';
  }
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
    expect(out.isError).toBeUndefined();
    expect(text(out)).toMatch(
      /waiting for approval \(under Pending drafts on the Dashboard and in Approvals\); nothing has been sent/,
    );
    expect(sender.sent).toHaveLength(0);
    const pending = await actions.listByStatus('PENDING');
    expect(pending).toHaveLength(1);
    expect(pending[0]!.payload).toEqual({ to: args.to, subject: args.subject, body: args.body });
  });

  it('an account without a send grant: clear isError, no draft, nothing sent', async () => {
    const actions = new FakeActions();
    const sender = new RecordingSender();
    const [tool] = gatedTools({ actions, sender } as unknown as ToolDeps);
    for (const mode of ['chat', 'execute-action'] as const) {
      const out = await tool!.handler({ ...args, account: 'UNIVERSITY' }, { mode, actionId: 'x' });
      expect(out.isError).toBe(true);
      expect(text(out)).toMatch(/^\[auth\] university sending not configured/);
    }
    expect(actions.rows.size).toBe(0);
    expect(sender.sent).toHaveLength(0);
  });

  it('in execute-action it sends only an action the sendGuard claimed (SENDING)', async () => {
    const actions = new FakeActions();
    const { account: _a, ...payload } = args;
    actions.seed({ id: 'x', account: 'PERSONAL', payload, status: 'APPROVED' });
    const sender = new RecordingSender();
    const [tool] = gatedTools({ actions, sender } as unknown as ToolDeps);
    const out = await tool!.handler(args, { mode: 'execute-action', actionId: 'x' });
    expect(out.isError).toBe(true);
    expect(text(out)).toMatch(/action is APPROVED, not claimed/);
    expect(sender.sent).toHaveLength(0);
  });

  it('in execute-action re-checks the approved row: mismatch is an isError result, not a throw', async () => {
    const actions = new FakeActions();
    const { account: _a, ...payload } = args;
    actions.seed({ id: 'x', account: 'PERSONAL', payload, status: 'SENDING' });
    const sender = new RecordingSender();
    const [tool] = gatedTools({ actions, sender } as unknown as ToolDeps);

    const refused = await tool!.handler(
      { ...args, body: 'changed' },
      { mode: 'execute-action', actionId: 'x' },
    );
    expect(refused.isError).toBe(true);
    expect(text(refused)).toMatch(/^\[validation\] send refused: .*body/);
    expect(text(refused)).toContain('retryable: no');
    expect(sender.sent).toHaveLength(0);

    const sent = await tool!.handler(args, { mode: 'execute-action', actionId: 'x' });
    expect(sent.structuredContent).toEqual({
      status: 'sent',
      gmailMessageId: 'gmail-1',
      message: 'Sent.',
    });
    expect(sender.sent).toHaveLength(1);
  });

  it('in scheduled mode it refuses', async () => {
    const sender = new RecordingSender();
    const [tool] = gatedTools({ actions: new FakeActions(), sender } as unknown as ToolDeps);
    const r = await tool!.handler(args, { mode: 'scheduled' });
    expect(r.isError).toBe(true);
    expect(sender.sent).toHaveLength(0);
  });
});
