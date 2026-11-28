import type { Cell, Direction } from '../types';
import type { DecisionReason, DecisionSource } from '../planner/certify';
import type { MoveMetrics } from '../planner/heuristic';

export type AgentMode = 'human' | 'planner' | 'jev';
export type JevMode = 'auto' | 'force' | 'safe';

export interface TokenUsage {
  readonly input_tokens: number;
  readonly output_tokens: number;
}

/** Minimal state view handed to a move provider; no DOM and no live setters. */
export interface AgentStateView {
  readonly snake: readonly Cell[];
  readonly direction: Direction;
  readonly food: Cell | null;
  readonly tick: number;
  readonly score: number;
}

/** One decision, including how it was reached and when it was computed. */
export interface AgentDecision {
  readonly action: Direction | null;
  readonly proposed: Direction | null;
  readonly accepted: boolean;
  readonly reason: DecisionReason;
  readonly source: DecisionSource;
  readonly certified: Direction | null;
  readonly legal: readonly Direction[];
  readonly metrics: MoveMetrics | null;
  readonly latencyMs: number;
  readonly confidence: number | null;
  readonly usage: TokenUsage | null;
  readonly stateTick: number;
}

export interface AgentStats {
  ticks: number;
  jevCalls: number;
  vetoes: number;
  budgetExhausted: number;
  totalLatencyMs: number;
  errors: number;
}

export interface AgentLoop {
  mode: AgentMode;
  jevMode: JevMode;
  maxCalls: number;
  running: boolean;
  pending: AgentDecision | null;
  lastDecision: AgentDecision | null;
  stats: AgentStats;
}

export interface AgentLoopOptions {
  readonly mode: AgentMode;
  readonly jevMode: JevMode;
  readonly maxCalls: number;
}
