import { GRID_H, GRID_W } from './core/constants';
import type { Cell, DeathReason, Direction, GameState, GameStatus } from './core/types';
import type { AgentDecision, AgentLoop, AgentStats } from './core/agent/types';

/** Read-only snapshot of the game state exposed to the test harness. */
export interface SnakeStateSnapshot {
  readonly status: GameStatus;
  readonly score: number;
  readonly highScore: number;
  readonly direction: Direction;
  readonly tick: number;
  readonly deathReason: DeathReason;
  readonly grid: { readonly w: number; readonly h: number };
  readonly snake: readonly Cell[];
  readonly food: Cell | null;
}

export interface AgentSnapshot {
  readonly mode: AgentLoop['mode'];
  readonly running: boolean;
  readonly lastDecision: {
    readonly action: Direction | null;
    readonly proposed: Direction | null;
    readonly accepted: boolean;
    readonly reason: AgentDecision['reason'];
    readonly source: AgentDecision['source'];
    readonly certified: Direction | null;
    readonly legal: readonly Direction[];
    readonly metrics: AgentDecision['metrics'];
    readonly latencyMs: number;
    readonly confidence: number | null;
    readonly usage: AgentDecision['usage'];
    readonly stateTick: number;
  } | null;
  readonly stats: Readonly<AgentStats>;
}

declare global {
  interface Window {
    /** Test hook: latest frozen snapshot of the game state. */
    __SNAKE_STATE__?: SnakeStateSnapshot;
    /** Test hook: latest frozen snapshot of the auto-player. */
    __SNAKE_AGENT__?: AgentSnapshot;
  }
}

/** Copies a cell into a new frozen object. */
function cloneCell(cell: Cell): Cell {
  return Object.freeze({ x: cell.x, y: cell.y });
}

/**
 * Builds a frozen copy of the state.
 *
 * Every mutable part (the snake array, each cell and the food) is copied
 * before it is frozen, so the snapshot never shares a reference with the
 * live state and can never be modified from the outside.
 */
function buildSnapshot(state: GameState): SnakeStateSnapshot {
  const snake = state.snake.map(cloneCell);
  const food = state.food === null ? null : cloneCell(state.food);
  const grid = Object.freeze({ w: GRID_W, h: GRID_H });

  return Object.freeze({
    status: state.status,
    score: state.score,
    highScore: state.highScore,
    direction: state.direction,
    tick: state.tick,
    deathReason: state.deathReason,
    grid,
    snake: Object.freeze(snake),
    food,
  });
}

/** Copies one decision into a deeply frozen snapshot value. */
function cloneDecision(decision: AgentDecision): AgentSnapshot['lastDecision'] {
  const metrics = decision.metrics;
  const usage = decision.usage;
  return Object.freeze({
    action: decision.action,
    proposed: decision.proposed,
    accepted: decision.accepted,
    reason: decision.reason,
    source: decision.source,
    certified: decision.certified,
    legal: Object.freeze([...decision.legal]),
    metrics: metrics === null ? null : Object.freeze({ ...metrics }),
    latencyMs: decision.latencyMs,
    confidence: decision.confidence,
    usage: usage === null ? null : Object.freeze({ ...usage }),
    stateTick: decision.stateTick,
  });
}

/** Builds a deep-frozen snapshot of the agent loop for the harness. */
export function buildAgentSnapshot(loop: AgentLoop): AgentSnapshot {
  return Object.freeze({
    mode: loop.mode,
    running: loop.running,
    lastDecision: loop.lastDecision === null ? null : cloneDecision(loop.lastDecision),
    stats: Object.freeze({ ...loop.stats }),
  });
}

/**
 * Exposes window.__SNAKE_STATE__ as a getter.
 *
 * The getter always returns the current state, so the harness never has to
 * poll a stale copy. The internal random source and the storage adapter
 * are never part of the snapshot.
 */
export function exposeTestState(getState: () => GameState): void {
  Object.defineProperty(window, '__SNAKE_STATE__', {
    configurable: true,
    enumerable: true,
    get: () => buildSnapshot(getState()),
  });
}

/** Exposes window.__SNAKE_AGENT__ as a read-only, deep-frozen getter. */
export function exposeAgentState(getLoop: () => AgentLoop): void {
  Object.defineProperty(window, '__SNAKE_AGENT__', {
    configurable: true,
    enumerable: true,
    get: () => buildAgentSnapshot(getLoop()),
  });
}
