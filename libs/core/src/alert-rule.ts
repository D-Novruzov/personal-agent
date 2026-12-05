import type { MarketSnapshot } from './market';

/**
 * Specification: a single, composable predicate over a market snapshot.
 * Concrete rules (e.g. "dropped more than N%") arrive in later milestones.
 */
export interface AlertRule {
  isSatisfiedBy(snapshot: MarketSnapshot): boolean;
}
