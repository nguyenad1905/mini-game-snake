import { describe, expect, it } from 'vitest';
import { createGame } from '../../src/core/engine';
import type { Cell, Direction, GameState } from '../../src/core/types';
import {
  afterMove,
  chooseHeuristicMove,
  compareMetrics,
  moveMetrics,
} from '../../src/core/planner/heuristic';
import type { MoveMetrics } from '../../src/core/planner/heuristic';
import { legalMoves } from '../../src/core/planner/legal';

function makeState(snake: Cell[], direction: Direction, food: Cell | null): GameState {
  const state = createGame();
  state.snake = snake;
  state.direction = direction;
  state.food = food;
  return state;
}

function metrics(overrides: Partial<MoveMetrics> = {}): MoveMetrics {
  return { tailOk: true, foodOk: true, space: 100, dist: 0, ...overrides };
}

describe('planner heuristic ranking', () => {
  it('ranks tailOk, then foodOk, then space, then distance', () => {
    expect(compareMetrics(metrics({ tailOk: true }), metrics({ tailOk: false }))).toBeGreaterThan(0);
    expect(compareMetrics(metrics({ foodOk: true }), metrics({ foodOk: false }))).toBeGreaterThan(0);
    expect(compareMetrics(metrics({ space: 90 }), metrics({ space: 80 }))).toBeGreaterThan(0);
    expect(compareMetrics(metrics({ dist: 2 }), metrics({ dist: 5 }))).toBeGreaterThan(0);
    expect(
      compareMetrics(metrics({ foodOk: true, space: 10 }), metrics({ foodOk: false, space: 200 })),
    ).toBeGreaterThan(0);
    expect(compareMetrics(metrics(), metrics())).toBe(0);
  });

  it('rejects simulated moves into a wall or the body', () => {
    const state = makeState(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
      ],
      'right',
      { x: 10, y: 10 },
    );
    expect(afterMove(state, 'up')).toBeNull();
    expect(afterMove(state, 'right')).toBeNull();
    expect(afterMove(state, 'down')).not.toBeNull();
    expect(moveMetrics(state, 'up')).toBeNull();
  });

  it('always chooses a legal move and prefers the food when it is safe', () => {
    const state = makeState(
      [
        { x: 5, y: 5 },
        { x: 5, y: 6 },
        { x: 6, y: 6 },
      ],
      'up',
      { x: 5, y: 4 },
    );
    const chosen = chooseHeuristicMove(state);
    expect(chosen).not.toBeNull();
    expect(legalMoves(state)).toContain(chosen);
    expect(moveMetrics(state, 'up')?.dist).toBe(0);
    expect(moveMetrics(state, 'up')?.foodOk).toBe(true);

    if (chosen !== null) {
      const best = moveMetrics(state, chosen);
      expect(best).not.toBeNull();
      if (best !== null) {
        for (const option of legalMoves(state)) {
          const candidate = moveMetrics(state, option);
          if (candidate !== null) {
            expect(compareMetrics(best, candidate)).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  });
});
