import { DIRECTIONS, GRID_H, GRID_W, OPPOSITE, START_LENGTH } from '../src/core/constants.ts';
import type { Cell, Direction } from '../src/core/types.ts';

/** All four lowercase directions; no planner module owns this list any more. */
export const DIRECTION_ORDER: readonly Direction[] = ['up', 'right', 'down', 'left'];

/**
 * The validated subset of a browser snapshot the proxy is allowed to use.
 * It matches the client's `AgentStateView` exactly: `food` may be null and
 * there is no `status` or `grid` field on the wire.
 */
export interface ValidState {
  readonly snake: readonly Cell[];
  readonly food: Cell | null;
  readonly direction: Direction;
  readonly tick: number;
  readonly score: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCell(value: unknown): value is Cell {
  if (!isRecord(value)) return false;
  const x = value['x'];
  const y = value['y'];
  return (
    typeof x === 'number' &&
    typeof y === 'number' &&
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    y >= 0 &&
    x < GRID_W &&
    y < GRID_H
  );
}

function copyCell(cell: Cell): Cell {
  return { x: cell.x, y: cell.y };
}

/**
 * Legal moves for the Jev payload only. The proxy never rejects a choice
 * against this list — Jev moves are executed verbatim and a bad choice may
 * end the game. It is informational, matching the engine's own rules.
 */
export function legalDirections(state: ValidState): Direction[] {
  const head = state.snake[0];
  const body = state.snake.slice(0, -1);
  return DIRECTION_ORDER.filter((direction) => {
    if (direction === OPPOSITE[state.direction]) return false;
    const vector = DIRECTIONS[direction];
    const next = { x: head.x + vector.x, y: head.y + vector.y };
    if (next.x < 0 || next.y < 0 || next.x >= GRID_W || next.y >= GRID_H) return false;
    return !body.some((cell) => cell.x === next.x && cell.y === next.y);
  });
}

/** Returns a clean state, or null when the snapshot is inconsistent. */
export function validateState(input: unknown): ValidState | null {
  if (!isRecord(input)) return null;

  // A full `__SNAKE_STATE__` snapshot may also be sent by a harness; when the
  // status is present it must be a running game.
  const status = input['status'];
  if (typeof status === 'string' && status !== 'playing') return null;
  const grid = input['grid'];
  if (isRecord(grid) && (grid['w'] !== GRID_W || grid['h'] !== GRID_H)) return null;

  const snake = input['snake'];
  if (
    !Array.isArray(snake) ||
    snake.length < START_LENGTH ||
    snake.length > GRID_W * GRID_H ||
    !snake.every(isCell)
  ) {
    return null;
  }
  const cells = snake as Cell[];
  const occupied = new Set(cells.map((cell) => `${cell.x},${cell.y}`));
  if (occupied.size !== cells.length) return null;

  const rawFood = input['food'];
  if (rawFood !== null && !isCell(rawFood)) return null;
  const food: Cell | null = rawFood === null ? null : copyCell(rawFood as Cell);
  if (food !== null && occupied.has(`${food.x},${food.y}`)) return null;

  const score = input['score'];
  const tick = input['tick'];
  if (!Number.isInteger(score) || (score as number) < 0) return null;
  if (!Number.isInteger(tick) || (tick as number) < 0) return null;
  // The engine grows the snake by exactly one cell per point, starting at
  // START_LENGTH. A mismatch means the snapshot is forged or stale.
  if (score !== cells.length - START_LENGTH) return null;

  const direction = input['direction'];
  if (!DIRECTION_ORDER.some((option) => option === direction)) return null;

  return {
    snake: cells.map(copyCell),
    food,
    direction: direction as Direction,
    tick: tick as number,
    score: score as number,
  };
}
