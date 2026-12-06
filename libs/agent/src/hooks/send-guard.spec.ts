import { describe, expect, it } from 'vitest';
import { FakeActions } from '../test-fakes';
import { qualify } from '../tool-registry';
import { evaluateSendGuard, mismatchedFields, sendGuardHook } from './send-guard';

const ID = '11111111-1111-4111-8111-111111111111';
const payload = {
  to: ['a.lindqvist@uni.example.edu'],
  cc: ['teammate@uni.example.edu'],
  subject: 'Distributed Systems project',
  body: 'Dear Prof. Lindqvist,\n\nDraft attached.\n\nDavit',
  replyThreadId: 'thread_ds_project',
};
const args = { account: 'UNIVERSITY', ...payload };

function setup(status: 'APPROVED' | 'PENDING' | 'SENT' = 'APPROVED') {
  const actions = new FakeActions();
  actions.seed({ id: ID, account: 'UNIVERSITY', payload, status });
  return actions;
}

describe('sendGuard', () => {
  it('allows the send when every argument exactly matches the APPROVED action', async () => {
    const d = await evaluateSendGuard(
      { mode: 'execute-action', actionId: ID, actions: setup() },
      args,
    );
    expect(d).toEqual({ kind: 'allow-send' });
  });

  it.each([
    ['account', { account: 'PERSONAL' }],
    ['to', { to: ['someone.else@example.com'] }],
    ['to', { to: [...payload.to, 'extra@example.com'] }],
    ['cc', { cc: [] }],
    ['subject', { subject: 'Distributed Systems project ' }],
    ['body', { body: payload.body.replace('Draft', 'draft') }],
    ['replyThreadId', { replyThreadId: 'other_thread' }],
    ['replyThreadId', { replyThreadId: undefined }],
  ])('denies when %s differs', async (field, override) => {
    const actions = setup();
    const changed = { ...args, ...override };
    const d = await evaluateSendGuard({ mode: 'execute-action', actionId: ID, actions }, changed);
    expect(d.kind).toBe('deny');
    expect(mismatchedFields((await actions.findById(ID))!, changed)).toContain(field);
  });

  it('treats a missing cc and an empty cc as equal (and nothing else)', async () => {
    const actions = new FakeActions();
    const { cc: _cc, ...noCc } = payload;
    actions.seed({ id: ID, payload: noCc });
    const d = await evaluateSendGuard(
      { mode: 'execute-action', actionId: ID, actions },
      { ...args, cc: [] },
    );
    expect(d).toEqual({ kind: 'allow-send' });
  });

  it('denies in execute-action mode when the action is not APPROVED', async () => {
    for (const status of ['PENDING', 'SENT'] as const) {
      const d = await evaluateSendGuard(
        { mode: 'execute-action', actionId: ID, actions: setup(status) },
        args,
      );
      expect(d.kind).toBe('deny');
    }
  });

  it('denies in execute-action mode without a bound or existing action', async () => {
    expect((await evaluateSendGuard({ mode: 'execute-action', actions: setup() }, args)).kind).toBe(
      'deny',
    );
    expect(
      (
        await evaluateSendGuard(
          { mode: 'execute-action', actionId: 'nope', actions: setup() },
          args,
        )
      ).kind,
    ).toBe('deny');
  });

  it('denies in the wrong mode: scheduled runs can never send', async () => {
    const d = await evaluateSendGuard({ mode: 'scheduled', actionId: ID, actions: setup() }, args);
    expect(d.kind).toBe('deny');
  });

  it('never allows a real send in chat mode — only a draft', async () => {
    const d = await evaluateSendGuard({ mode: 'chat', actionId: ID, actions: setup() }, args);
    expect(d).toEqual({ kind: 'allow-draft' });
  });

  it('the PreToolUse hook emits a deny decision on mismatch and nothing on match', async () => {
    const hook = sendGuardHook({ mode: 'execute-action', actionId: ID, actions: setup() });
    const call = (tool_input: unknown) =>
      hook(
        {
          hook_event_name: 'PreToolUse',
          tool_name: qualify('send_email'),
          tool_input,
          tool_use_id: 't',
          session_id: 's',
          transcript_path: '',
          cwd: '',
        },
        't',
        { signal: new AbortController().signal },
      );
    expect(await call(args)).toEqual({});
    const denied = (await call({ ...args, to: ['x@evil.example'] })) as {
      hookSpecificOutput: { permissionDecision: string };
    };
    expect(denied.hookSpecificOutput.permissionDecision).toBe('deny');
  });
});
