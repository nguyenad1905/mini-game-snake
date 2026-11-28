import { GRID_H, GRID_W, START_LENGTH } from '../constants';
import { applyDirection, createGame, start, step } from '../engine';
import { getFreeCells } from '../food';
import { CYCLE, certifiedCycleMove, cycleIndexMap } from '../planner/cycle';
import { cellKey } from '../planner/legal';
import { createRng } from '../random';
import type { Cell, GameState } from '../types';
import { createAgentLoop, shouldRequestJev } from './agent';

/** Safe upper bound: the real food distribution needs many laps. */
export const MAX_TICKS_PER_GAME = GRID_W * GRID_H * 500;

/** Perfect score: every cell except the snake we start with. */
export const PERFECT_SCORE = GRID_W * GRID_H - START_LENGTH;

/** Jev budget used by the loop; benchmark games never spend it. */
export const BENCH_MAX_CALLS = 500;

const CYCLE_INDEX = cycleIndexMap(CYCLE);

export interface GameResult {
  readonly seed: number;
  readonly score: number;
  readonly tick: number;
  readonly status: GameState['status'];
  readonly deathReason: GameState['deathReason'];
  readonly apiCalls: number;
  readonly ticks: number;
  readonly keptCertifiedMove: boolean;
}

export interface RunOptions {
  /** Fast mode spawns food on the next free cycle cell (one lap per game). */
  readonly fast?: boolean;
}

/** The next unoccupied cell on the cycle, ahead of the head. */
export function forwardFood(state: GameState): Cell | null {
  const head = state.snake[0];
  if (head === undefined) return null;
  const headIndex = CYCLE_INDEX.get(cellKey(head)) ?? 0;

  for (let offset = 1; offset <= CYCLE.length; offset += 1) {
    const cell = CYCLE[(headIndex + offset) % CYCLE.length];
    if (cell === undefined) continue;
    if (state.snake.some((segment) => segment.x === cell.x && segment.y === cell.y)) continue;
    return { x: cell.x, y: cell.y };
  }
  return null;
}

/**
 * Deterministic food source that always spawns the next free cell ahead on
 * the Hamiltonian cycle. The head eats on every tick, so a game takes one lap.
 */
export function forwardRandom(state: GameState): () => number {
  return () => {
    const target = forwardFood(state);
    if (target === null) return 0;
    const free = getFreeCells(state.snake);
    const index = free.findIndex((cell) => cell.x === target.x && cell.y === target.y);
    // +0.5 keeps Math.floor(random() * free.length) on the intended index
    // despite floating-point rounding.
    return index < 0 ? 0 : (index + 0.5) / free.length;
  };
}

/** Plays one complete offline game through the certified cycle. */
export function runPlannerGame(seed: number, options: RunOptions = {}): GameResult {
  const state = createGame({ random: createRng(seed) });
  if (options.fast) {
    state.random = forwardRandom(state);
    state.food = forwardFood(state);
  }
  start(state);

  const loop = createAgentLoop({ mode: 'planner', jevMode: 'auto', maxCalls: BENCH_MAX_CALLS });
  let guard = 0;
  let keptCertifiedMove = true;
  while (state.status === 'playing' && guard < MAX_TICKS_PER_GAME) {
    // Must never fire: planner mode has no move provider at all.
    if (shouldRequestJev(loop, state)) loop.stats.jevCalls += 1;
    loop.stats.ticks += 1;

    const move = certifiedCycleMove(state);
    if (move === null) {
      keptCertifiedMove = false;
      break;
    }
    applyDirection(state, move);
    step(state);
    guard += 1;
  }

  return {
    seed,
    score: state.score,
    tick: state.tick,
    status: state.status,
    deathReason: state.deathReason,
    apiCalls: loop.stats.jevCalls,
    ticks: loop.stats.ticks,
    keptCertifiedMove,
  };
}

/** Runs `count` games with seeds 1..count. Assertions stay in the test file. */
export function runPlannerBenchmark(count: number, options: RunOptions = {}): GameResult[] {
  const results: GameResult[] = [];
  for (let seed = 1; seed <= count; seed += 1) {
    results.push(runPlannerGame(seed, options));
  }
  return results;
}
