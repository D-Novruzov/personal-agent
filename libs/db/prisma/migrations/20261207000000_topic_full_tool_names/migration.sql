-- Tools are addressed everywhere by their full MCP name (mcp__agent__<tool>),
-- matching the Agent SDK's naming for in-process MCP tools.
UPDATE "topics"
SET "allowed_tools" = ARRAY(
  SELECT CASE WHEN t LIKE 'mcp\_\_%' THEN t ELSE 'mcp__agent__' || t END
  FROM unnest("allowed_tools") AS t
);
