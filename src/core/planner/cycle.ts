import { GRID_H, GRID_W } from '../constants';
import type { Cell, Direction } from '../types';
import { cellKey, directionBetween, legalMoves, toSnakeView } from './legal';
import type { SnakeSource } from './legal';

/** Index of every board cell inside the default cycle. */
export function cycleIndexMap(cycle: readonly Cell[]): Map<string, number> {
  const index = new Map<string, number>();
  cycle.forEach((cell, position) => {
    index.set(cellKey(cell), position);
  });
  return index;
}

/**
 * Builds a closed Hamiltonian cycle for an even-sized board.
 *
 * Row 0 runs left to right, rows 1..h-1 zig-zag over x=1..w-1, and column 0
 * is the return lane that closes the loop back to (0, 0). Every cell appears
 * exactly once and consecutive cells (including last -> first) are adjacent.
 */
export function buildCycle(width: number = GRID_W, height: number = GRID_H): Cell[] {
  if (width < 2 || height < 2 || width % 2 !== 0 || height % 2 !== 0) {
    throw new Error('buildCycle requires even board dimensions of at least 2');
  }

  const points: Cell[] = [{ x: 0, y: 0 }];
  for (let x = 1; x < width; x += 1) points.push({ x, y: 0 });

  for (let y = 1; y < height; y += 1) {
    if (y % 2 === 1) {
      for (let x = width - 1; x >= 1; x -= 1) points.push({ x, y });
    } else {
      for (let x = 1; x < width; x += 1) points.push({ x, y });
    }
  }

  for (let y = height - 1; y >= 1; y -= 1) points.push({ x: 0, y });
  return points;
}

/** The cycle for the board size declared in src/core/constants.ts. */
export const CYCLE: readonly Cell[] = buildCycle();

const CYCLE_INDEX: ReadonlyMap<string, number> = cycleIndexMap(CYCLE);

/** True when the snake body lies backwards along the cycle from its head. */
export function isCycleAligned(source: SnakeSource): boolean {
  const snake = toSnakeView(source).snake;
  if (snake.length === 0) return false;

  const headIndex = CYCLE_INDEX.get(cellKey(snake[0]));
  if (headIndex === undefined) return false;

  for (let offset = 1; offset < snake.length; offset += 1) {
    const expected = CYCLE[(headIndex - offset + CYCLE.length) % CYCLE.length];
    const actual = snake[offset];
    if (expected === undefined || actual === undefined) return false;
    if (cellKey(expected) !== cellKey(actual)) return false;
  }
  return true;
}

/** The certified next direction while the snake follows the cycle, else null. */
export function certifiedCycleMove(source: SnakeSource): Direction | null {
  const view = toSnakeView(source);
  if (!isCycleAligned(view)) return null;

  const head = view.snake[0];
  const headIndex = head === undefined ? undefined : CYCLE_INDEX.get(cellKey(head));
  if (headIndex === undefined || head === undefined) return null;

  const next = CYCLE[(headIndex + 1) % CYCLE.length];
  if (next === undefined) return null;

  const direction = directionBetween(head, next);
  if (direction === null) return null;
  return legalMoves(view).includes(direction) ? direction : null;
}
