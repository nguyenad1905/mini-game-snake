import type { Cell, Direction } from '../types';

export type AgentMode = 'human' | 'jev';

/** The proxy returns Jev's choice verbatim; no certifier sits in between. */
export type DecisionReason = 'direct';
export type DecisionSource = 'jev';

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

/** The exact snapshot that was sent to the proxy for this decision. */
export interface SentStateView {
  readonly tick: number;
  readonly head: Cell | null;
  readonly direction: Direction;
  readonly food: Cell | null;
  readonly length: number;
  readonly legal: readonly Direction[];
}

/** One decision, including how it was reached and when it was computed. */
export interface AgentDecision {
  readonly action: Direction;
  readonly proposed: Direction;
  readonly accepted: true;
  readonly reason: DecisionReason;
  readonly source: DecisionSource;
  readonly latencyMs: number;
  readonly confidence: number | null;
  readonly usage: TokenUsage | null;
  readonly stateTick: number;
  /** Set by the client when it builds the request; absent for older payloads. */
  readonly sentState?: SentStateView | null;
}

export interface AgentStats {
  ticks: number;
  jevCalls: number;
  errors: number;
  budgetExhausted: number;
  totalLatencyMs: number;
}

export interface AgentLoop {
  mode: AgentMode;
  maxCalls: number;
  running: boolean;
  pending: AgentDecision | null;
  lastDecision: AgentDecision | null;
  stats: AgentStats;
}

export interface AgentLoopOptions {
  readonly mode: AgentMode;
  readonly maxCalls: number;
}
