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

  // A veto is identified by its source, never by `accepted` alone: planner
  // and forced decisions also carry `accepted=false` when there is no proposal.
  const jevVeto =
    candidate !== null &&
    (candidate.source === 'jev-veto' || (candidate.source === 'jev' && !candidate.accepted));

  let decision: AgentDecision;
  if (stale) {
    // A stale or unusable candidate is dropped, not vetoed: count it once as
    // an error so `vetoes` keeps its contract-panel meaning.
    if (candidate !== null) loop.stats.errors += 1;
    decision = plannerDecision(state);
  } else if (jevVeto && candidate !== null) {
    // Re-certify against the CURRENT state. The model's action is never
    // executed when the certifier rejected it, even if it is still legal.
    const safe = plannerDecision(state);
    decision = {
      ...candidate,
      action: safe.action,
      // `certified` is the on-cycle move, not the heuristic fallback action.
      certified: safe.certified,
      accepted: false,
      source: 'jev-veto',
      reason: candidate.reason,
      legal: safe.legal,
      metrics: safe.metrics,
    };
    loop.stats.vetoes += 1;
  } else {
    decision = candidate as AgentDecision;
  }

  loop.lastDecision = decision;
  loop.pending = null;
  if (state.queued.length === 0 && decision.action !== null) {
    applyDirection(state, decision.action);
  }
  return decision;
}
