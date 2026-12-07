import type { AgentSdk, McpSdkServerConfigWithInstance } from './sdk';
import { annotationsOf, invokeTool, type ToolContext, type ToolDefinition } from './tool-registry';
import { MCP_SERVER_NAME } from './tool-names';

export const MCP_SERVER_VERSION = '1.0.0';

/**
 * Exposes a run's tools as an in-process MCP server:
 *   createSdkMcpServer({ name: 'agent', version, tools: [tool(name, description, shape, handler, { annotations })] })
 * Built per run because handlers close over the run's context (mode, actionId, dryRun).
 */
export function buildMcpServer(
  sdk: AgentSdk,
  tools: ToolDefinition<any>[],
  ctx: ToolContext,
): McpSdkServerConfigWithInstance {
  return sdk.createSdkMcpServer({
    name: MCP_SERVER_NAME,
    version: MCP_SERVER_VERSION,
    // 13 tools: keep full schemas in the prompt instead of deferring them behind tool search.
    alwaysLoad: true,
    tools: tools.map((t) =>
      sdk.tool(
        t.name,
        t.description,
        t.inputShape,
        // Handlers return fail() for expected failures; invokeTool also turns
        // anything unexpected into a failure (nothing throws to the SDK) and
        // enforces dry runs.
        (args) => invokeTool(t, args as Record<string, unknown>, ctx),
        { annotations: annotationsOf(t) },
      ),
    ),
  });
}
