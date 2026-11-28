import { describe, expect, it } from 'vitest';
import { getFreeCells, spawnFood } from '../../src/core/food';
import { GRID_H, GRID_W } from '../../src/core/constants';
import { createRng } from '../../src/core/random';
import { createGame, start, step } from '../../src/core/engine';
import type { Cell } from '../../src/core/types';

const BOARD_CELLS = GRID_W * GRID_H;

function createFullBoard(): Cell[] {
  const cells: Cell[] = [];
  for (let y = 0; y < GRID_H; y += 1) {
    for (let x = 0; x < GRID_W; x += 1) cells.push({ x, y });
  }
  return cells;
}

describe('getFreeCells', () => {
  it('lists every cell that is not covered by the snake', () => {
    const snake: Cell[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ];

    const free = getFreeCells(snake);

    expect(free).toHaveLength(BOARD_CELLS - snake.length);
    expect(free).not.toContainEqual({ x: 0, y: 0 });
    expect(free).not.toContainEqual({ x: 1, y: 0 });
    expect(free).not.toContainEqual({ x: 2, y: 0 });
  });

  it('orders the cells by row and then by column', () => {
    const free = getFreeCells([]);

    expect(free).toHaveLength(BOARD_CELLS);
    expect(free[0]).toEqual({ x: 0, y: 0 });
    expect(free[1]).toEqual({ x: 1, y: 0 });
    expect(free[GRID_W]).toEqual({ x: 0, y: 1 });
    expect(free[BOARD_CELLS - 1]).toEqual({ x: GRID_W - 1, y: GRID_H - 1 });
  });

  it('returns no cell when the snake covers the whole board', () => {
    expect(getFreeCells(createFullBoard())).toHaveLength(0);
  });
});

describe('spawnFood', () => {
  it('never places the food on the snake', () => {
    const random = createRng(99);
    const snake: Cell[] = [
      { x: 5, y: 5 },
      { x: 6, y: 5 },
      { x: 7, y: 5 },
    ];

    for (let attempt = 0; attempt < 50; attempt += 1) {
      const food = spawnFood(snake, random);
      if (food === null) throw new Error('food should exist');
      expect(snake.some((cell) => cell.x === food.x && cell.y === food.y)).toBe(false);
    }
  });

  it('returns a deterministic cell for a fixed random value', () => {
    // 400 free cells, index = floor(0.5 * 400) = 200 -> row 10, column 0
    expect(spawnFood([], () => 0.5)).toEqual({ x: 0, y: 10 });
    // the first free cell of a board where (0,0) is occupied
    expect(spawnFood([{ x: 0, y: 0 }], () => 0)).toEqual({ x: 1, y: 0 });
  });

  it('returns null when the board is full', () => {
    expect(spawnFood(createFullBoard(), createRng(1))).toBeNull();
  });

  it('keeps the new food off the grown snake after eating', () => {
    const state = createGame({ random: createRng(5) });
    start(state);

    state.food = { x: state.snake[0].x + 1, y: state.snake[0].y };
    step(state);

    expect(state.score).toBe(1);
    expect(state.snake).toHaveLength(4);

    const food = state.food;
    if (food === null) throw new Error('food should exist');
    expect(state.snake.some((cell) => cell.x === food.x && cell.y === food.y)).toBe(false);
  });
});
