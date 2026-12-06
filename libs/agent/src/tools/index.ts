import { ToolRegistry } from '../tool-registry';
import type { ToolDeps } from './deps';
import { gatedTools } from './gated-tools';
import { readTools } from './read-tools';
import { writeTools } from './write-tools';

export * from './deps';

/** The full tool catalogue. Adding a tool = adding one definition here. */
export function createToolRegistry(deps: ToolDeps): ToolRegistry {
  const registry = new ToolRegistry();
  for (const t of [...readTools(deps), ...writeTools(deps), ...gatedTools(deps)])
    registry.register(t);
  return registry;
}
