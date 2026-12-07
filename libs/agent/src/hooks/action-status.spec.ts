import { describe, expect, it } from 'vitest';
import { FakeActions } from '../test-fakes';
import { MCP } from '../tool-names';
import { actionStatusHook, gmailMessageId } from './action-status';

const ID = 'act-1';
const fire = (
  hook: ReturnType<typeof actionStatusHook>,
  event: string,
  extra: Record<string, unknown> = {},
) =>
  hook(
    {
      hook_event_name: event,
      tool_name: MCP.SEND_EMAIL,
      tool_input: {},
      ...extra,
      tool_use_id: 't',
      session_id: 's',
      transcript_path: '',
      cwd: '',
    } as never,
    't',
    { signal: new AbortController().signal },
  );

const SENT_RESPONSE = [
  { type: 'text', text: '{"status":"sent","gmailMessageId":"18c9f0a1b2","message":"Sent."}' },
];

describe('send_email status hook', () => {
  it('marks the claimed (SENDING) action SENT with the Gmail message id', async () => {
    const actions = new FakeActions();
    actions.seed({ id: ID, status: 'SENDING' });
    await fire(actionStatusHook({ mode: 'execute-action', actionId: ID, actions }), 'PostToolUse', {
      tool_response: SENT_RESPONSE,
    });
    expect(await actions.findById(ID)).toMatchObject({
      status: 'SENT',
      sentMessageId: '18c9f0a1b2',
    });
  });

  it('marks it FAILED with the error on PostToolUseFailure (how an isError result arrives)', async () => {
    const actions = new FakeActions();
    actions.seed({ id: ID, status: 'SENDING' });
    await fire(
      actionStatusHook({ mode: 'execute-action', actionId: ID, actions }),
      'PostToolUseFailure',
      { error: '[upstream] Gmail HTTP 500\nretryable: yes' },
    );
    const row = (await actions.findById(ID))!;
    expect(row.status).toBe('FAILED');
    expect(row.error).toContain('Gmail HTTP 500');
  });

  it('leaves an unclaimed (APPROVED) or final row alone', async () => {
    for (const status of ['APPROVED', 'SENT', 'FAILED'] as const) {
      const actions = new FakeActions();
      actions.seed({ id: ID, status });
      await fire(
        actionStatusHook({ mode: 'execute-action', actionId: ID, actions }),
        'PostToolUseFailure',
        { error: 'x' },
      );
      expect((await actions.findById(ID))!.status).toBe(status);
    }
  });

  it('does nothing outside execute-action mode', async () => {
    const actions = new FakeActions();
    actions.seed({ id: ID, status: 'SENDING' });
    await fire(actionStatusHook({ mode: 'chat', actionId: ID, actions }), 'PostToolUse');
    expect((await actions.findById(ID))!.status).toBe('SENDING');
  });
});

describe('gmailMessageId', () => {
  it('finds the id in structured, text-wrapped or plain responses', () => {
    expect(gmailMessageId(SENT_RESPONSE)).toBe('18c9f0a1b2');
    expect(gmailMessageId({ structuredContent: { gmailMessageId: 'abc' } })).toBe('abc');
    expect(gmailMessageId('nothing here')).toBeNull();
    expect(gmailMessageId(undefined)).toBeNull();
  });
});
