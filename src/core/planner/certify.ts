import type { Direction } from '../types';
import { certifiedCycleMove } from './cycle';
import { chooseHeuristicMove, moveMetrics } from './heuristic';
import type { MoveMetrics } from './heuristic';
import { legalMoves, toSnakeView } from './legal';
import type { SnakeSource } from './legal';

export type DecisionReason =
  | 'certified'
  | 'breaks-cycle'
  | 'illegal'
  | 'safe-heuristic'
  | 'unsafe-heuristic'
  | 'forced'
  | 'no-legal';

export type DecisionSource = 'planner' | 'jev' | 'jev-veto' | 'forced';

/** Final, executable decision plus the evidence shown by the decision panel. */
export interface Decision {
  readonly action: Direction | null;
  readonly proposed: Direction | null;
  readonly accepted: boolean;
  readonly reason: DecisionReason;
  readonly source: DecisionSource;
  readonly certified: Direction | null;
  readonly legal: Direction[];
  readonly metrics: MoveMetrics | null;
}

/**
 * Certifies a proposal. The planner always has the last word: a proposal is
 * executed only when it matches the certified cycle move or passes the
 * off-cycle safety heuristic. A bad proposal can never kill the snake.
 */
export function certifyDecision(source: SnakeSource, proposed: Direction | null): Decision {
  const view = toSnakeView(source);
  const legal = legalMoves(view);

  if (legal.length === 0) {
    return {
      action: null,
      proposed,
      accepted: false,
      reason: 'no-legal',
      source: 'planner',
      certified: null,
      legal,
      metrics: null,
    };
  }

  const first = legal[0];
  if (legal.length === 1) {
    return {
      action: first,
      proposed,
      accepted: proposed === first,
      reason: 'forced',
      source: 'forced',
      certified: null,
      legal,
      metrics: moveMetrics(view, first),
    };
  }

  const certified = certifiedCycleMove(view);
  if (certified !== null) {
    if (proposed === certified) {
      return {
        action: certified,
        proposed,
        accepted: true,
        reason: 'certified',
        source: 'jev',
        certified,
        legal,
        metrics: moveMetrics(view, certified),
      };
    }
    // With no proposal this is the planner's own certified move, not an
    // illegal request from a model.
    const reason: DecisionReason =
      proposed === null ? 'certified' : legal.includes(proposed) ? 'breaks-cycle' : 'illegal';
    return {
      action: certified,
      proposed,
      accepted: false,
      reason,
      source: proposed === null ? 'planner' : 'jev-veto',
      certified,
      legal,
      metrics: proposed !== null ? moveMetrics(view, proposed) : moveMetrics(view, certified),
    };
  }

  const fallback = chooseHeuristicMove(view) ?? first;
  if (proposed === null) {
    return {
      action: fallback,
      proposed,
      accepted: false,
      reason: 'safe-heuristic',
      source: 'planner',
      certified: null,
      legal,
      metrics: moveMetrics(view, fallback),
    };
  }
  if (!legal.includes(proposed)) {
    return {
      action: fallback,
      proposed,
      accepted: false,
      reason: 'illegal',
      source: 'jev-veto',
      certified: null,
      legal,
      metrics: null,
    };
  }

  const metrics = moveMetrics(view, proposed);
  if (metrics !== null && metrics.tailOk && metrics.foodOk) {
    return {
      action: proposed,
      proposed,
      accepted: true,
      reason: 'safe-heuristic',
      source: 'jev',
      certified: null,
      legal,
      metrics,
    };
  }
  return {
    action: fallback,
    proposed,
    accepted: false,
    reason: 'unsafe-heuristic',
    source: 'jev-veto',
    certified: null,
    legal,
    metrics,
  };
}
