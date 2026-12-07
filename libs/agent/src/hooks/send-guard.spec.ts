import { describe, expect, it } from 'vitest';
import type { HookJSONOutput } from '../sdk';
import { FakeActions } from '../test-fakes';
import { MCP } from '../tool-names';
import {
  evaluateSendGuard,
  mismatchedFields,
  SEND_EMAIL_MATCHER,
  sendGuardHook,
  verifyClaimedSend,
  type SendGuardContext,
} from './send-guard';

const ID = '11111111-1111-4111-8111-111111111111';
const payload = {
  to: ['a.lindqvist@uni.example.edu'],
  cc: ['teammate@uni.example.edu'],
  subject: 'Distributed Systems project',
  body: 'Dear Prof. Lindqvist,\n\nDraft attached.\n\nDavit',
  replyThreadId: 'thread_ds_project',
};
const args = { account: 'UNIVERSITY', ...payload };

function setup(status: 'APPROVED' | 'PENDING' | 'SENDING' | 'SENT' = 'APPROVED') {
  const actions = new FakeActions();
  actions.seed({ id: ID, account: 'UNIVERSITY', payload, status });
  return actions;
}

const callHook = (ctx: SendGuardContext, tool_input: unknown) =>
  sendGuardHook(ctx)(
    {
      hook_event_name: 'PreToolUse',
      tool_name: MCP.SEND_EMAIL,
      tool_input,
      tool_use_id: 't',
      session_id: 's',
      transcript_path: '',
      cwd: '',
    },
    't',
    { signal: new AbortController().signal },
  );

const decision = (out: HookJSONOutput) =>
  (
    out as {
      hookSpecificOutput?: { permissionDecision?: string; permissionDecisionReason?: string };
    }
  ).hookSpecificOutput;

describe('sendGuard decision', () => {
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

  it('denies when the action is not APPROVED, missing or not bound', async () => {
    for (const status of ['PENDING', 'SENDING', 'SENT'] as const) {
      const d = await evaluateSendGuard(
        { mode: 'execute-action', actionId: ID, actions: setup(status) },
        args,
      );
      expect(d.kind).toBe('deny');
    }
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
});

describe('sendGuard PreToolUse hook', () => {
  it('matches the full tool name', () => {
    expect(SEND_EMAIL_MATCHER).toBe('mcp__agent__send_email');
  });

  it('exact match → claims the action (APPROVED → SENDING), then "allow"', async () => {
    const actions = setup();
    const out = await callHook({ mode: 'execute-action', actionId: ID, actions }, args);
    expect(decision(out)).toMatchObject({ permissionDecision: 'allow' });
    expect((await actions.findById(ID))!.status).toBe('SENDING');
  });

  it('a second call for the same approval is denied: at most one send', async () => {
    const actions = setup();
    await callHook({ mode: 'execute-action', actionId: ID, actions }, args);
    const again = await callHook({ mode: 'execute-action', actionId: ID, actions }, args);
    expect(decision(again)).toMatchObject({ permissionDecision: 'deny' });
    expect((await actions.findById(ID))!.status).toBe('SENDING');
  });

  it('losing the claim race → "deny"', async () => {
    const actions = setup();
    // Another run claims it between the check and the claim.
    const racing = {
      findById: (id: string) => actions.findById(id),
      transition: async () => null,
    };
    const out = await callHook({ mode: 'execute-action', actionId: ID, actions: racing }, args);
    expect(decision(out)).toMatchObject({ permissionDecision: 'deny' });
    expect(decision(out)!.permissionDecisionReason).toMatch(/already claimed/);
  });

  it('a mismatch never claims', async () => {
    const actions = setup();
    await callHook({ mode: 'execute-action', actionId: ID, actions }, { ...args, subject: 'x' });
    expect((await actions.findById(ID))!.status).toBe('APPROVED');
  });

  it('mismatch → "deny" with a reason naming the field', async () => {
    const out = await callHook(
      { mode: 'execute-action', actionId: ID, actions: setup() },
      {
        ...args,
        to: ['x@evil.example'],
      },
    );
    expect(decision(out)).toMatchObject({ permissionDecision: 'deny' });
    expect(decision(out)!.permissionDecisionReason).toMatch(/to/);
  });

  it('scheduled → "deny"; chat → no opinion (the call only drafts)', async () => {
    expect(decision(await callHook({ mode: 'scheduled', actions: setup() }, args))).toMatchObject({
      permissionDecision: 'deny',
    });
    expect(await callHook({ mode: 'chat', actions: setup() }, args)).toEqual({});
  });

  it('crash → the callback throws (never allows), so onFailure: "block" blocks the send', async () => {
    const broken = {
      findById: async () => Promise.reject(new Error('db down')),
      transition: async () => null,
    };
    await expect(
      callHook({ mode: 'execute-action', actionId: ID, actions: broken }, args),
    ).rejects.toThrow('db down');
  });
});

describe('verifyClaimedSend (the handler re-check)', () => {
  it('needs the SENDING claim and an exact match', async () => {
    const ctx = (status: 'APPROVED' | 'SENDING') => ({
      mode: 'execute-action' as const,
      actionId: ID,
      actions: setup(status),
    });
    expect(await verifyClaimedSend(ctx('SENDING'), args)).toEqual({ ok: true });
    expect(await verifyClaimedSend(ctx('APPROVED'), args)).toMatchObject({ ok: false });
    expect(await verifyClaimedSend(ctx('SENDING'), { ...args, to: ['x@evil.example'] })).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/to/),
    });
    expect(
      await verifyClaimedSend({ ...ctx('SENDING'), mode: 'chat' }, args),
    ).toMatchObject({ ok: false });
  });
});
