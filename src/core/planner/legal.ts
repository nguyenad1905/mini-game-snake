import { DIRECTIONS, GRID_H, GRID_W, OPPOSITE } from '../constants';
import type { Cell, Direction } from '../types';

/** The only part of a game state the planner needs. */
export interface SnakeView {
  readonly snake: readonly Cell[];
  readonly direction: Direction;
  readonly food: Cell | null;
}

/** Planner inputs are either a game state or a bare list of segments. */
export type SnakeSource = SnakeView | readonly Cell[];

/** Stable iteration order for every direction used by the planner. */
export const DIRECTION_ORDER: readonly Direction[] = ['up', 'right', 'down', 'left'];

/** True when two cells occupy the same position. */
export function sameCell(a: Cell, b: Cell): boolean {
  return a.x === b.x && a.y === b.y;
}

/** Map key for a cell, used by cycle indexes and BFS sets. */
export function cellKey(cell: Cell): string {
  return `${cell.x},${cell.y}`;
}

/** Manhattan distance between two cells. */
export function manhattan(a: Cell, b: Cell): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Returns the direction that moves from `from` to `to`, or null. */
export function directionBetween(from: Cell, to: Cell): Direction | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  for (const direction of DIRECTION_ORDER) {
    const vector = DIRECTIONS[direction];
    if (vector.x === dx && vector.y === dy) return direction;
  }
  return null;
}

/** Type guard that also narrows readonly arrays, unlike Array.isArray. */
function isSegmentList(source: SnakeSource): source is readonly Cell[] {
  return Array.isArray(source);
}

/** Normalizes a planner input into the minimal view used by all planner modules. */
export function toSnakeView(source: SnakeSource): SnakeView {
  if (isSegmentList(source)) {
    const head = source[0];
    const neck = source[1];
    const direction =
      head !== undefined && neck !== undefined ? (directionBetween(neck, head) ?? 'right') : 'right';
    return { snake: source, direction, food: null };
  }
  return { snake: source.snake, direction: source.direction, food: source.food };
}

/**
 * Legal directions for the next tick, matching src/core/engine.ts exactly.
 *
 * The tail cell is legal when this tick does not grow the snake, because the
 * engine removes the tail in the same tick. A 180 degree turn is rejected.
 */
export function legalMoves(source: SnakeSource): Direction[] {
  const view = toSnakeView(source);
  const head = view.snake[0];
  if (head === undefined) return [];

  const legal: Direction[] = [];
  for (const direction of DIRECTION_ORDER) {
    if (OPPOSITE[direction] === view.direction) continue;

    const vector = DIRECTIONS[direction];
    const next: Cell = { x: head.x + vector.x, y: head.y + vector.y };
    if (next.x < 0 || next.y < 0 || next.x >= GRID_W || next.y >= GRID_H) continue;

    const grows = view.food !== null && sameCell(next, view.food);
    const body = grows ? view.snake : view.snake.slice(0, -1);
    if (body.some((cell) => sameCell(cell, next))) continue;

    legal.push(direction);
  }
  return legal;
}
