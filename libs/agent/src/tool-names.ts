/**
 * The single source of truth for tool names. The SDK addresses MCP tools as
 * `mcp__<server key>__<tool>`; everything outside the tool definitions
 * (allowedTools, disallowedTools, hook matchers, run profiles, topic config)
 * uses the full name.
 */
export const MCP_SERVER_NAME = 'agent';
export const MCP_TOOL_PREFIX = `mcp__${MCP_SERVER_NAME}__`;

/** Short names, as registered with tool(). */
export const TOOL = {
  SEARCH_EMAILS: 'search_emails',
  GET_EMAIL: 'get_email',
  GET_QUOTE: 'get_quote',
  GET_QUOTES: 'get_quotes',
  GET_COMPANY_NEWS: 'get_company_news',
  GET_EARNINGS: 'get_earnings',
  ADD_DEADLINE: 'add_deadline',
  UPDATE_WATCHLIST: 'update_watchlist',
  REMEMBER: 'remember',
  RECALL: 'recall',
  SAVE_BRIEF: 'save_brief',
  NOTIFY_USER: 'notify_user',
  SEND_EMAIL: 'send_email',
} as const;

export type ToolName = (typeof TOOL)[keyof typeof TOOL];
export type McpToolName = `mcp__agent__${ToolName}`;

export const mcpName = <T extends ToolName>(name: T): `mcp__agent__${T}` =>
  `${MCP_TOOL_PREFIX}${name}` as `mcp__agent__${T}`;

/** Full names. */
export const MCP = {
  SEARCH_EMAILS: mcpName(TOOL.SEARCH_EMAILS),
  GET_EMAIL: mcpName(TOOL.GET_EMAIL),
  GET_QUOTE: mcpName(TOOL.GET_QUOTE),
  GET_QUOTES: mcpName(TOOL.GET_QUOTES),
  GET_COMPANY_NEWS: mcpName(TOOL.GET_COMPANY_NEWS),
  GET_EARNINGS: mcpName(TOOL.GET_EARNINGS),
  ADD_DEADLINE: mcpName(TOOL.ADD_DEADLINE),
  UPDATE_WATCHLIST: mcpName(TOOL.UPDATE_WATCHLIST),
  REMEMBER: mcpName(TOOL.REMEMBER),
  RECALL: mcpName(TOOL.RECALL),
  SAVE_BRIEF: mcpName(TOOL.SAVE_BRIEF),
  NOTIFY_USER: mcpName(TOOL.NOTIFY_USER),
  SEND_EMAIL: mcpName(TOOL.SEND_EMAIL),
} as const;

/** Short name for display (chat SSE events); built-ins are returned unchanged. */
export const shortName = (name: string): string =>
  name.startsWith(MCP_TOOL_PREFIX) ? name.slice(MCP_TOOL_PREFIX.length) : name;

/** Built-in tools this app ever enables. */
export const BUILTIN = {
  SKILL: 'Skill',
  AGENT: 'Agent',
  WEB_SEARCH: 'WebSearch',
  WEB_FETCH: 'WebFetch',
  /** Added by the SDK itself when outputFormat is set. */
  STRUCTURED_OUTPUT: 'StructuredOutput',
} as const;
