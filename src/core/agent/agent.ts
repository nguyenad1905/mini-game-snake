import { OPPOSITE } from '../constants';
import { applyDirection } from '../engine';
import type { GameState } from '../types';
import type { AgentDecision, AgentLoop, AgentLoopOptions, AgentStateView } from './types';

export function createAgentLoop(options: AgentLoopOptions): AgentLoop {
  return {
    mode: options.mode,
    maxCalls: options.maxCalls,
    running: false,
    pending: null,
    lastDecision: null,
    stats: {
      ticks: 0,
      jevCalls: 0,
      errors: 0,
      budgetExhausted: 0,
      totalLatencyMs: 0,
    },
  };
}

/** True when a Jev call may start. The budget is the only gate. */
export function shouldRequestJev(loop: AgentLoop, _state: AgentStateView): boolean {
  if (loop.mode !== 'jev') return false;
  if (loop.maxCalls > 0 && loop.stats.jevCalls >= loop.maxCalls) {
    if (loop.stats.budgetExhausted === 0) loop.stats.budgetExhausted = 1;
    return false;
  }
  return true;
}

/**
 * Applies Jev's choice as-is, with no certifier and no rescue. A decision is
 * ignored only when it is missing, stale, or a 180-degree reversal; the snake
 * then keeps its current direction. A choice into a wall or its own body is
 * deliberately executed — the engine ends that game naturally.
 */
export function applyDecision(
  state: GameState,
  loop: AgentLoop,
  candidate: AgentDecision | null,
): AgentDecision | null {
  loop.stats.ticks += 1;

  const unusable =
    candidate === null ||
    candidate.stateTick !== state.tick ||
    OPPOSITE[state.direction] === candidate.action;

  if (unusable) {
    if (candidate !== null) loop.stats.errors += 1;
    loop.lastDecision = null;
    loop.pending = null;
    return null;
  }

  loop.pending = null;
  loop.lastDecision = candidate;
  applyDirection(state, candidate.action);
  return candidate;
}
