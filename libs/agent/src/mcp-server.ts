import type { AgentSdk, McpSdkServerConfigWithInstance } from './sdk';
import { annotationsOf, type ToolContext, type ToolDefinition } from './tool-registry';
import { classifyError } from './tool-result';
import { MCP_SERVER_NAME } from './tool-names';

export const MCP_SERVER_VERSION = '1.0.0';

/**
 * Exposes a run's tools as an in-process MCP server:
 *   createSdkMcpServer({ name: 'agent', version, tools: [tool(name, description, shape, handler, { annotations })] })
 * Built per run because handlers close over the run's context (mode, actionId).
 */
export function buildMcpServer(
  sdk: AgentSdk,
  tools: ToolDefinition<any>[],
  ctx: ToolContext,
): McpSdkServerConfigWithInstance {
  return sdk.createSdkMcpServer({
    name: MCP_SERVER_NAME,
    version: MCP_SERVER_VERSION,
    // 12 tools: keep full schemas in the prompt instead of deferring them behind tool search.
    alwaysLoad: true,
    tools: tools.map((t) =>
      sdk.tool(
        t.name,
        t.description,
        t.inputShape,
        async (args) => {
          // Handlers return fail() for expected failures; this catch is the
          // safety net for anything unexpected, so nothing ever throws to the SDK.
          try {
            return await t.handler(args as never, ctx);
          } catch (err) {
            return classifyError(err);
          }
        },
        { annotations: annotationsOf(t) },
      ),
    ),
  });
}
