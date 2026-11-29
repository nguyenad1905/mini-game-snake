import { GRID_H, GRID_W } from '../constants';
import { applyDirection, createGame, start, step } from '../engine';
import { certifiedCycleMove } from '../planner/cycle';
import { createRng } from '../random';
import type { DeathReason, Direction, GameState, GameStatus } from '../types';
import { BENCH_MAX_CALLS, MAX_TICKS_PER_GAME, PERFECT_SCORE } from './bench';
import { createAgentLoop, shouldRequestJev } from './agent';

export interface ReplayFinal {
  readonly score: number;
  readonly tick: number;
  readonly status: GameStatus;
  readonly deathReason: DeathReason;
}

export interface ReplayAction {
  readonly tick: number;
  readonly action: Direction;
}

export interface ReplayDecision {
  readonly tick: number;
  readonly source: string;
  readonly reason: string;
  readonly action: Direction | null;
  readonly accepted: boolean;
}

/** Version 1 of the offline replay contract described in the plan (§3.9). */
export interface ReplayFile {
  readonly version: 1;
  readonly seed: number;
  readonly mode: 'planner';
  readonly grid: { readonly w: number; readonly h: number };
  readonly actions: readonly ReplayAction[];
  readonly decisions: readonly ReplayDecision[];
  readonly final: ReplayFinal;
}

function snapshot(state: GameState): ReplayFinal {
  return {
    score: state.score,
    tick: state.tick,
    status: state.status,
    deathReason: state.deathReason,
  };
}

/** Records one deterministic planner game with the real food distribution. */
export function recordReplay(seed: number): ReplayFile {
  const state = createGame({ random: createRng(seed) });
  start(state);
  const loop = createAgentLoop({ mode: 'planner', jevMode: 'auto', maxCalls: BENCH_MAX_CALLS });

  const actions: ReplayAction[] = [];
  const decisions: ReplayDecision[] = [];
  let guard = 0;
  while (state.status === 'playing' && guard < MAX_TICKS_PER_GAME) {
    if (shouldRequestJev(loop, state)) loop.stats.jevCalls += 1;
    const move = certifiedCycleMove(state);
    if (move === null) break;

    actions.push({ tick: state.tick, action: move });
    decisions.push({
      tick: state.tick,
      source: 'planner',
      reason: 'certified',
      action: move,
      accepted: false,
    });
    applyDirection(state, move);
    step(state);
    guard += 1;
  }

  return {
    version: 1,
    seed,
    mode: 'planner',
    grid: { w: GRID_W, h: GRID_H },
    actions,
    decisions,
    final: snapshot(state),
  };
}

/**
 * Re-applies the recorded actions to a fresh game built from the same seed.
 * A mismatch in tick order is a hard error, never a silent partial replay.
 */
export function replayGame(replay: ReplayFile): ReplayFinal {
  const state = createGame({ random: createRng(replay.seed) });
  start(state);

  let cursor = 0;
  while (state.status === 'playing' && cursor < replay.actions.length) {
    const entry = replay.actions[cursor];
    if (entry === undefined) break;
    if (entry.tick !== state.tick) {
      throw new Error(
        `replay tick mismatch at index ${cursor}: expected ${entry.tick}, got ${state.tick}`,
      );
    }
    applyDirection(state, entry.action);
    step(state);
    cursor += 1;
  }

  if (cursor !== replay.actions.length) {
    throw new Error(`replay stopped with ${replay.actions.length - cursor} actions unconsumed`);
  }
  return snapshot(state);
}

/** Convenience check: the recorded run must be a winning game. */
export function isPerfectReplay(replay: ReplayFile): boolean {
  return (
    replay.version === 1 &&
    replay.mode === 'planner' &&
    replay.final.score === PERFECT_SCORE &&
    replay.final.deathReason === 'filled' &&
    replay.final.status === 'gameover'
  );
}
