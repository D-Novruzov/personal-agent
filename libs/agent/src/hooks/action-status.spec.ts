import { describe, expect, it } from 'vitest';
import { FakeActions } from '../test-fakes';
import { qualify } from '../tool-registry';
import { actionStatusHook } from './action-status';

const ID = 'act-1';
const fire = (hook: ReturnType<typeof actionStatusHook>, event: string, tool_response: unknown) =>
  hook(
    {
      hook_event_name: event,
      tool_name: qualify('send_email'),
      tool_input: {},
      tool_response,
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
      content: [{ type: 'text', text: 'Sent' }],
    });
    expect((await actions.findById(ID))!.status).toBe('SENT');
  });

  it('marks it FAILED with the error on an error result', async () => {
    const actions = new FakeActions();
    actions.seed({ id: ID });
    await fire(actionStatusHook({ mode: 'execute-action', actionId: ID, actions }), 'PostToolUse', {
      content: [{ type: 'text', text: 'Error: gmail 500' }],
      isError: true,
    });
    const row = (await actions.findById(ID))!;
    expect(row.status).toBe('FAILED');
    expect(row.error).toContain('gmail 500');
  });

  it('does nothing outside execute-action mode', async () => {
    const actions = new FakeActions();
    actions.seed({ id: ID });
    await fire(actionStatusHook({ mode: 'chat', actionId: ID, actions }), 'PostToolUse', {});
    expect((await actions.findById(ID))!.status).toBe('APPROVED');
  });
});
