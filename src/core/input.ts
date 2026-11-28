import { OPPOSITE } from './constants';
import type { Direction, GameState } from './types';

/** The input buffer holds at most two pending directions. */
export const MAX_QUEUED_DIRECTIONS = 2;

/**
 * Queues a direction for the next tick.
 *
 * The buffer is a FIFO with a capacity of two entries and it is never
 * overwritten: a new direction is compared against the LAST queued entry
 * (or against the current direction when the buffer is empty), so a 180
 * degree turn can never be applied to the snake.
 *
 * Returns true when the direction was queued, false when it was rejected.
 */
export function applyDirection(state: GameState, dir: Direction): boolean {
  if (state.status !== 'playing') return false;

  const ref = state.queued.length ? state.queued[state.queued.length - 1] : state.direction;
  if (dir === ref) return false;
  if (OPPOSITE[ref] === dir) return false;
  if (state.queued.length >= MAX_QUEUED_DIRECTIONS) return false;

  state.queued.push(dir);
  return true;
}
