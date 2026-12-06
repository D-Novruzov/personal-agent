import type { AgentSdk, McpSdkServerConfigWithInstance } from './sdk';
import { LIMITS, truncate } from './text';
import { MCP_SERVER_NAME, type ToolContext, type ToolDefinition } from './tool-registry';

/**
 * Exposes a run's tools as an in-process MCP server (createSdkMcpServer).
 * Built per run because handlers close over the run's context (mode, actionId).
 */
export function buildMcpServer(
  sdk: AgentSdk,
  tools: ToolDefinition<any>[],
  ctx: ToolContext,
): McpSdkServerConfigWithInstance {
  return sdk.createSdkMcpServer({
    name: MCP_SERVER_NAME,
    version: '1.0.0',
    alwaysLoad: true,
    tools: tools.map((t) =>
      sdk.tool(t.name, t.description, t.inputShape, async (args) => {
        try {
          const text = await t.handler(args as never, ctx);
          return { content: [{ type: 'text' as const, text: truncate(text, LIMITS.toolResult) }] };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return { content: [{ type: 'text' as const, text: `Error: ${message}` }], isError: true };
        }
      }),
    ),
  });
}
