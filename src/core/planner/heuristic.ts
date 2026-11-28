import { DIRECTIONS, GRID_H, GRID_W } from '../constants';
import type { Cell, Direction } from '../types';
import { cellKey, DIRECTION_ORDER, legalMoves, manhattan, sameCell, toSnakeView } from './legal';
import type { SnakeSource } from './legal';

/** Safety metrics for one candidate move. */
export interface MoveMetrics {
  readonly tailOk: boolean;
  readonly foodOk: boolean;
  readonly space: number;
  readonly dist: number;
}

/** Result of simulating one legal move. */
export interface SimulatedMove {
  readonly head: Cell;
  readonly grows: boolean;
  readonly snake: Cell[];
}

/** Simulates one tick of the engine rules for a candidate direction. */
export function afterMove(source: SnakeSource, action: Direction): SimulatedMove | null {
  const view = toSnakeView(source);
  const head = view.snake[0];
  if (head === undefined) return null;

  const vector = DIRECTIONS[action];
  const next: Cell = { x: head.x + vector.x, y: head.y + vector.y };
  if (next.x < 0 || next.y < 0 || next.x >= GRID_W || next.y >= GRID_H) return null;

  const grows = view.food !== null && sameCell(next, view.food);
  const body = grows ? [...view.snake] : view.snake.slice(0, -1);
  if (body.some((cell) => sameCell(cell, next))) return null;

  return { head: next, grows, snake: [next, ...body] };
}

/** Cells reachable from `head` without crossing the blocked set. */
export function reachableCells(head: Cell, blocked: ReadonlySet<string>): Set<string> {
  const seen = new Set<string>([cellKey(head)]);
  const queue: Cell[] = [head];

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const cell = queue[cursor];
    if (cell === undefined) continue;
    for (const direction of DIRECTION_ORDER) {
      const vector = DIRECTIONS[direction];
      const neighbor: Cell = { x: cell.x + vector.x, y: cell.y + vector.y };
      if (neighbor.x < 0 || neighbor.y < 0 || neighbor.x >= GRID_W || neighbor.y >= GRID_H) {
        continue;
      }
      const key = cellKey(neighbor);
      if (blocked.has(key) || seen.has(key)) continue;
      seen.add(key);
      queue.push(neighbor);
    }
  }
  return seen;
}

/** Scores a candidate by tail reachability, food reachability, space, distance. */
export function moveMetrics(source: SnakeSource, action: Direction): MoveMetrics | null {
  const view = toSnakeView(source);
  const simulated = afterMove(view, action);
  if (simulated === null) return null;

  const blocked = new Set(simulated.snake.slice(0, -1).map(cellKey));
  const reachable = reachableCells(simulated.head, blocked);
  const tail = simulated.snake[simulated.snake.length - 1];
  const food = view.food;

  return {
    tailOk: tail !== undefined && reachable.has(cellKey(tail)),
    foodOk: simulated.grows || food === null || reachable.has(cellKey(food)),
    space: reachable.size,
    dist: simulated.grows || food === null ? 0 : manhattan(simulated.head, food),
  };
}

/** Positive when `a` is strictly preferable to `b` under the four-tier ranking. */
export function compareMetrics(a: MoveMetrics, b: MoveMetrics): number {
  if (a.tailOk !== b.tailOk) return a.tailOk ? 1 : -1;
  if (a.foodOk !== b.foodOk) return a.foodOk ? 1 : -1;
  if (a.space !== b.space) return a.space - b.space;
  return b.dist - a.dist;
}

/** Deterministic fallback move used whenever the snake is off-cycle. */
export function chooseHeuristicMove(source: SnakeSource): Direction | null {
  const view = toSnakeView(source);
  const options = legalMoves(view);
  let best: Direction | null = null;
  let bestMetrics: MoveMetrics | null = null;

  for (const direction of options) {
    const metrics = moveMetrics(view, direction);
    if (metrics === null) continue;
    if (best === null || bestMetrics === null || compareMetrics(metrics, bestMetrics) > 0) {
      best = direction;
      bestMetrics = metrics;
    }
  }
  return best ?? options[0] ?? null;
}
