/** The three ways an agent run can be started. Each maps to a run profile. */
export type RunMode = 'chat' | 'scheduled' | 'execute-action';

/**
 * How much a tool may change the world:
 * - read:             no side effects
 * - write-reversible: writes our own DB state (undoable), never leaves the system
 * - gated:            irreversible external effect; needs explicit human approval
 */
export type AutonomyLevel = 'read' | 'write-reversible' | 'gated';

export const RUN_MODES: readonly RunMode[] = ['chat', 'scheduled', 'execute-action'];
