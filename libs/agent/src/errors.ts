/** Why an agent run did not produce a usable result. */
export type AgentRunErrorCode =
  'max_turns' | 'max_budget' | 'structured_output' | 'execution' | 'aborted' | 'sdk';

/** Typed app error for a failed run (mapped from the SDK result subtype). */
export class AgentRunError extends Error {
  constructor(
    public readonly code: AgentRunErrorCode,
    message: string,
    public readonly sessionId?: string,
  ) {
    super(message);
    this.name = 'AgentRunError';
  }
}

/** Result subtype -> error code (typescript docs: SDKResultError subtypes). */
export function errorCodeFor(subtype: string): AgentRunErrorCode {
  switch (subtype) {
    case 'error_max_turns':
      return 'max_turns';
    case 'error_max_budget_usd':
      return 'max_budget';
    case 'error_max_structured_output_retries':
      return 'structured_output';
    case 'error_during_execution':
      return 'execution';
    default:
      return 'sdk';
  }
}
