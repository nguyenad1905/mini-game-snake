import { describe, expect, it } from 'vitest';
import { createGame } from '../../src/core/engine';
import type { Cell, Direction, GameState } from '../../src/core/types';
import { legalMoves } from '../../src/core/planner/legal';

function makeState(snake: Cell[], direction: Direction, food: Cell | null): GameState {
  const state = createGame();
  state.snake = snake;
  state.direction = direction;
  state.food = food;
  return state;
}

describe('planner legalMoves', () => {
  it('rejects a 180 degree turn on the initial state', () => {
    const legal = legalMoves(createGame());
    expect(legal).not.toContain('left');
    expect(legal).toContain('up');
    expect(legal).toContain('down');
    expect(legal).toContain('right');
  });

  it('rejects wall and body cells', () => {
    const state = makeState(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
      ],
      'right',
      { x: 10, y: 10 },
    );
    expect(legalMoves(state)).toEqual(['down']);
  });

  it('allows entering the tail cell when this tick does not grow', () => {
    const state = makeState(
      [
        { x: 1, y: 1 },
        { x: 0, y: 1 },
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      'right',
      { x: 10, y: 10 },
    );
    expect(legalMoves(state)).toContain('up');
  });

  it('blocks the tail cell when this tick eats food', () => {
    const state = makeState(
      [
        { x: 1, y: 1 },
        { x: 0, y: 1 },
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      'right',
      { x: 1, y: 0 },
    );
    expect(legalMoves(state)).not.toContain('up');
  });

  it('accepts a bare segment list as input', () => {
    const snake = createGame().snake;
    expect(legalMoves(snake)).toEqual(legalMoves(createGame()));
  });
});
