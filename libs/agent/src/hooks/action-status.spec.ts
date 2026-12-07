import { describe, expect, it } from 'vitest';
import { FakeActions } from '../test-fakes';
import { MCP } from '../tool-names';
import { actionStatusHook } from './action-status';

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

describe('send_email status hook', () => {
  it('marks the APPROVED action SENT on success', async () => {
    const actions = new FakeActions();
    actions.seed({ id: ID });
    await fire(actionStatusHook({ mode: 'execute-action', actionId: ID, actions }), 'PostToolUse', {
      tool_response: 'Sent. Gmail message id 18c',
    });
    expect((await actions.findById(ID))!.status).toBe('SENT');
  });

  it('marks it FAILED with the error on PostToolUseFailure (how an isError result arrives)', async () => {
    const actions = new FakeActions();
    actions.seed({ id: ID });
    await fire(
      actionStatusHook({ mode: 'execute-action', actionId: ID, actions }),
      'PostToolUseFailure',
      { error: '[upstream] Gmail HTTP 500\nretryable: yes' },
    );
    const row = (await actions.findById(ID))!;
    expect(row.status).toBe('FAILED');
    expect(row.error).toContain('Gmail HTTP 500');
  });

  it('does nothing outside execute-action mode', async () => {
    const actions = new FakeActions();
    actions.seed({ id: ID });
    await fire(actionStatusHook({ mode: 'chat', actionId: ID, actions }), 'PostToolUse');
    expect((await actions.findById(ID))!.status).toBe('APPROVED');
  });
});
