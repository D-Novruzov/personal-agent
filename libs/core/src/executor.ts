import type { Action, ActionType } from './domain';

/**
 * Strategy: one executor per action type. The sender resolves the right
 * strategy from the {@link ExecutorRegistry} and runs it.
 */
export interface ActionExecutor<TPayload = unknown> {
  readonly type: ActionType;
  execute(action: Action<TPayload>): Promise<void>;
}

/**
 * Registry of executors keyed by action type. Concrete (pure, zero-dep) on
 * purpose so it can be unit-tested and reused by the sender.
 */
export class ExecutorRegistry {
  private readonly executors = new Map<ActionType, ActionExecutor>();

  register(executor: ActionExecutor): void {
    if (this.executors.has(executor.type)) {
      throw new Error(`Executor already registered for action type "${executor.type}"`);
    }
    this.executors.set(executor.type, executor);
  }

  /** Resolve an executor, throwing if none is registered for the type. */
  get(type: ActionType): ActionExecutor {
    const executor = this.executors.get(type);
    if (!executor) {
      throw new Error(`No executor registered for action type "${type}"`);
    }
    return executor;
  }

  has(type: ActionType): boolean {
    return this.executors.has(type);
  }
}
