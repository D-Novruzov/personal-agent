import { z, type ZodRawShape } from 'zod';
import type { AutonomyLevel, RunMode } from './modes';
import { RUN_PROFILES } from './run-profiles';
import { classifyError, ok, type ToolResult } from './tool-result';
import { mcpName, type McpToolName, type ToolName } from './tool-names';

/** Per-run context handed to every tool handler. */
export interface ToolContext {
  mode: RunMode;
  /** Set only in execute-action mode: the APPROVED action being executed. */
  actionId?: string;
  /**
   * Dry run (pnpm smoke): tools that are not read-only do not run; they
   * return "DRY RUN: would …" with their arguments. Enforced in invokeTool().
   */
  dryRun?: boolean;
}

/** MCP tool annotations (custom-tools docs). Metadata, not enforcement. */
export interface ToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

export interface ToolDefinition<S extends ZodRawShape = ZodRawShape> {
  name: ToolName;
  /** A prompt: what it does, when to use it, when not to, input, returns. */
  description: string;
  inputShape: S;
  autonomy: AutonomyLevel;
  /** Overrides on top of {@link defaultAnnotations}. Must match what the handler does. */
  annotations?: Partial<ToolAnnotations>;
  /** Returns ok()/data() on success, fail() on expected failures. Never throws for those. */
  handler: (args: z.infer<z.ZodObject<S>>, ctx: ToolContext) => Promise<ToolResult>;
}

/** Defaults by autonomy level; tools refine (e.g. idempotentHint) where it's true. */
export function defaultAnnotations(autonomy: AutonomyLevel): ToolAnnotations {
  switch (autonomy) {
    case 'read':
      return {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      };
    case 'write-reversible':
      return {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      };
    case 'gated':
      return {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      };
  }
}

export const annotationsOf = (def: ToolDefinition<any>): ToolAnnotations => ({
  ...defaultAnnotations(def.autonomy),
  ...def.annotations,
});

/**
 * The one way a tool handler is called (MCP server, dead-letter consumer, smoke).
 * In a dry run, anything not annotated read-only — add_deadline, update_watchlist,
 * remember, save_brief, notify_user, send_email — is described, never executed.
 * Unexpected exceptions become classified failures; nothing throws.
 */
export async function invokeTool(
  def: ToolDefinition<any>,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolResult> {
  if (ctx.dryRun && !annotationsOf(def).readOnlyHint) {
    return ok(
      `DRY RUN: would call ${def.name} with ${JSON.stringify(args)}. Nothing was written, sent or notified.`,
    );
  }
  try {
    return await def.handler(args as never, ctx);
  } catch (err) {
    return classifyError(err);
  }
}

/**
 * Registry of every tool the agent can have. Registration is data (name,
 * schema, description, autonomy, annotations); which tools a run sees is
 * decided by its mode's run profile, optionally narrowed by full names.
 */
export class ToolRegistry {
  private readonly tools = new Map<ToolName, ToolDefinition<any>>();

  register<S extends ZodRawShape>(def: ToolDefinition<S>): this {
    if (this.tools.has(def.name)) throw new Error(`tool already registered: ${def.name}`);
    this.tools.set(def.name, def);
    return this;
  }

  get(name: ToolName): ToolDefinition<any> | undefined {
    return this.tools.get(name);
  }

  list(): ToolDefinition<any>[] {
    return [...this.tools.values()];
  }

  /**
   * Tools visible in `mode`. `only` (full mcp__agent__* names) narrows the set
   * but can never widen it beyond the profile.
   */
  forMode(mode: RunMode, only?: readonly string[]): ToolDefinition<any>[] {
    const levels = RUN_PROFILES[mode];
    return this.list().filter(
      (t) => levels.includes(t.autonomy) && (only === undefined || only.includes(mcpName(t.name))),
    );
  }

  /** Full names for the SDK's allowedTools. */
  allowedToolNames(mode: RunMode, only?: readonly string[]): McpToolName[] {
    return this.forMode(mode, only).map((t) => mcpName(t.name));
  }
}
