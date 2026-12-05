import { describe, expect, it, vi } from 'vitest';
import { ExecutorRegistry } from './executor';
import type { ActionExecutor } from './executor';

const fakeExecutor = (): ActionExecutor => ({
  type: 'SEND_EMAIL',
  execute: vi.fn().mockResolvedValue(undefined),
});

describe('ExecutorRegistry', () => {
  it('throws for an unknown action type', () => {
    const registry = new ExecutorRegistry();
    expect(() => registry.get('SEND_EMAIL')).toThrowError(/No executor registered/);
  });

  it('resolves a registered executor', () => {
    const registry = new ExecutorRegistry();
    const executor = fakeExecutor();
    registry.register(executor);
    expect(registry.get('SEND_EMAIL')).toBe(executor);
    expect(registry.has('SEND_EMAIL')).toBe(true);
  });

  it('refuses to register two executors for the same type', () => {
    const registry = new ExecutorRegistry();
    registry.register(fakeExecutor());
    expect(() => registry.register(fakeExecutor())).toThrowError(/already registered/);
  });
});
