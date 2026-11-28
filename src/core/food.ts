import { GRID_H, GRID_W } from './constants';
import type { Cell, Random } from './types';

function cellKey(cell: Cell): string {
  return `${cell.x},${cell.y}`;
}

/**
 * Every board cell that is not covered by the snake.
 * Cells are listed row by row (y ascending) then column by column (x ascending),
 * so a fixed random source always yields the same food position.
 */
export function getFreeCells(snake: Cell[]): Cell[] {
  const occupied = new Set(snake.map(cellKey));
  const free: Cell[] = [];
  for (let y = 0; y < GRID_H; y += 1) {
    for (let x = 0; x < GRID_W; x += 1) {
      if (!occupied.has(`${x},${y}`)) {
        free.push({ x, y });
      }
    }
  }
  return free;
}

/**
 * Picks one random free cell. Returns null when the board has no free cell left.
 */
export function spawnFood(snake: Cell[], random: Random): Cell | null {
  const free = getFreeCells(snake);
  if (free.length === 0) return null;

  const raw = Math.floor(random() * free.length);
  const index = raw < 0 ? 0 : Math.min(raw, free.length - 1);
  const cell = free[index];
  return { x: cell.x, y: cell.y };
}
