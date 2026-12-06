import { z, type ZodRawShape } from 'zod';
import type { AutonomyLevel, RunMode } from './modes';
import { RUN_PROFILES } from './run-profiles';

/** Name of the in-process MCP server that exposes every registered tool. */
export const MCP_SERVER_NAME = 'personal';

/** Fully-qualified tool name as the SDK/permission system sees it. */
export const qualify = (name: string): string => `mcp__${MCP_SERVER_NAME}__${name}`;
/** Inverse of {@link qualify}; returns built-in names unchanged. */
export const unqualify = (name: string): string => name.replace(`mcp__${MCP_SERVER_NAME}__`, '');

/** Per-run context handed to every tool handler. */
export interface ToolContext {
  mode: RunMode;
  /** Set only in execute-action mode: the APPROVED action being executed. */
  actionId?: string;
}

export interface ToolDefinition<S extends ZodRawShape = ZodRawShape> {
  name: string;
  description: string;
  inputShape: S;
  autonomy: AutonomyLevel;
  /** Returns trimmed, model-ready text (never raw payloads). */
  handler: (args: z.infer<z.ZodObject<S>>, ctx: ToolContext) => Promise<string>;
}

/**
 * Registry of every tool the agent can have. Registration is data (name,
 * schema, description, autonomy); which tools a run actually sees is decided
 * by its mode's run profile (and optionally narrowed further, e.g. by a
 * topic's allowedTools).
 */
export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition<any>>();

  register<S extends ZodRawShape>(def: ToolDefinition<S>): this {
    if (this.tools.has(def.name)) throw new Error(`tool already registered: ${def.name}`);
    this.tools.set(def.name, def);
    return this;
  }

  get(name: string): ToolDefinition<any> | undefined {
    return this.tools.get(name);
  }

  list(): ToolDefinition<any>[] {
    return [...this.tools.values()];
  }

  /**
   * Tools visible in `mode`. `only` (short names) narrows the set further but
   * can never widen it beyond the profile.
   */
  forMode(mode: RunMode, only?: readonly string[]): ToolDefinition<any>[] {
    const levels = RUN_PROFILES[mode];
    return this.list().filter(
      (t) => levels.includes(t.autonomy) && (only === undefined || only.includes(t.name)),
    );
  }

  /** Qualified names for the SDK's allowedTools. */
  allowedToolNames(mode: RunMode, only?: readonly string[]): string[] {
    return this.forMode(mode, only).map((t) => qualify(t.name));
  }

  /** Validates raw args against a tool's schema (defence in depth beyond MCP). */
  parseArgs(name: string, args: unknown): Record<string, unknown> {
    const def = this.tools.get(name);
    if (!def) throw new Error(`unknown tool: ${name}`);
    return z.object(def.inputShape).parse(args);
  }
}
