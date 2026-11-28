import { OPPOSITE } from '../constants';
import { applyDirection } from '../engine';
import type { GameState } from '../types';
import { certifyDecision } from '../planner/certify';
import type { Decision } from '../planner/certify';
import { isCycleAligned } from '../planner/cycle';
import { legalMoves } from '../planner/legal';
import type {
  AgentDecision,
  AgentLoop,
  AgentLoopOptions,
  AgentStateView,
  TokenUsage,
} from './types';

/** How often the teaching `safe` mode asks Jev while staying on the cycle. */
export const SAFE_SAMPLE_EVERY_TICKS = 20;

export function createAgentLoop(options: AgentLoopOptions): AgentLoop {
  return {
    mode: options.mode,
    jevMode: options.jevMode,
    maxCalls: options.maxCalls,
    running: false,
    pending: null,
    lastDecision: null,
    stats: {
      ticks: 0,
      jevCalls: 0,
      vetoes: 0,
      budgetExhausted: 0,
      totalLatencyMs: 0,
      errors: 0,
    },
  };
}

/** Builds the frozen-ready decision shape from a planner decision. */
export function makeAgentDecision(
  decision: Decision,
  stateTick: number,
  info?: {
    readonly latencyMs?: number;
    readonly confidence?: number | null;
    readonly usage?: TokenUsage | null;
  },
): AgentDecision {
  return {
    action: decision.action,
    proposed: decision.proposed,
    accepted: decision.accepted,
    reason: decision.reason,
    source: decision.source,
    certified: decision.certified,
    legal: [...decision.legal],
    metrics: decision.metrics,
    latencyMs: info?.latencyMs ?? 0,
    confidence: info?.confidence ?? null,
    usage: info?.usage ?? null,
    stateTick,
  };
}

/** Pure planner fallback: no network, no timers. */
export function plannerDecision(state: AgentStateView): AgentDecision {
  return makeAgentDecision(certifyDecision(state, null), state.tick);
}

/** True when a Jev request should be started for this tick. */
export function shouldRequestJev(loop: AgentLoop, state: AgentStateView): boolean {
  if (loop.mode !== 'jev') return false;
  if (loop.maxCalls > 0 && loop.stats.jevCalls >= loop.maxCalls) {
    if (loop.stats.budgetExhausted === 0) loop.stats.budgetExhausted = 1;
    return false;
  }
  if (loop.jevMode === 'force') return true;
  if (loop.jevMode === 'safe') return state.tick % SAFE_SAMPLE_EVERY_TICKS === 0;
  return !isCycleAligned(state);
}

/**
 * Validates the (possibly prefetched) decision against the CURRENT state and
 * applies it only when the FIFO queue is empty. A stale, illegal or failed
 * proposal is discarded in favour of the pure planner, so the game never
 * stalls and a model move can never kill the snake.
 */
export function applyDecision(
  state: GameState,
  loop: AgentLoop,
  candidate: AgentDecision | null,
): AgentDecision {
  loop.stats.ticks += 1;

  const stale =
    candidate === null ||
    candidate.stateTick !== state.tick ||
    candidate.action === null ||
    !legalMoves(state).includes(candidate.action) ||
    OPPOSITE[state.direction] === candidate.action;

  let decision: AgentDecision;
  if (stale) {
    if (candidate !== null) {
      if (candidate.source === 'jev') loop.stats.vetoes += 1;
      if (candidate.stateTick !== state.tick) loop.stats.errors += 1;
    }
    decision = plannerDecision(state);
  } else {
    decision = candidate;
    if (decision.source === 'jev' && !decision.accepted) loop.stats.vetoes += 1;
  }

  loop.lastDecision = decision;
  loop.pending = null;
  if (state.queued.length === 0 && decision.action !== null) {
    applyDirection(state, decision.action);
  }
  return decision;
}
