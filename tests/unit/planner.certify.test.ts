import { describe, expect, it } from 'vitest';
import { createGame } from '../../src/core/engine';
import type { Cell, Direction, GameState } from '../../src/core/types';
import { certifyDecision } from '../../src/core/planner/certify';
import { moveMetrics } from '../../src/core/planner/heuristic';

function makeState(snake: Cell[], direction: Direction, food: Cell | null): GameState {
  const state = createGame();
  state.snake = snake;
  state.direction = direction;
  state.food = food;
  return state;
}

/** Off-cycle U shape where `up` seals the only route to the tail. */
function trapState(): GameState {
  return makeState(
    [
      { x: 6, y: 5 },
      { x: 5, y: 5 },
      { x: 5, y: 4 },
      { x: 5, y: 3 },
      { x: 6, y: 3 },
      { x: 7, y: 3 },
      { x: 7, y: 4 },
      { x: 7, y: 5 },
      { x: 8, y: 5 },
    ],
    'right',
    { x: 15, y: 15 },
  );
}

describe('planner certifier', () => {
  it('accepts a proposal matching the certified cycle move', () => {
    const decision = certifyDecision(createGame(), 'right');
    expect(decision).toMatchObject({
      action: 'right',
      accepted: true,
      reason: 'certified',
      source: 'jev',
    });
  });

  it('reports certified when the planner acts on the cycle without a proposal', () => {
    const decision = certifyDecision(createGame(), null);
    expect(decision).toMatchObject({
      action: 'right',
      accepted: false,
      reason: 'certified',
      source: 'planner',
      certified: 'right',
    });
  });

  it('vetoes a legal proposal that breaks the cycle', () => {
    const decision = certifyDecision(createGame(), 'up');
    expect(decision).toMatchObject({
      action: 'right',
      accepted: false,
      reason: 'breaks-cycle',
      source: 'jev-veto',
      certified: 'right',
    });
    expect(decision.legal).toContain('up');
  });

  it('vetoes an illegal proposal without changing the certified action', () => {
    const decision = certifyDecision(createGame(), 'left');
    expect(decision).toMatchObject({
      action: 'right',
      accepted: false,
      reason: 'illegal',
      certified: 'right',
    });
  });

  it('reports forced when only one move remains', () => {
    const state = makeState(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
      ],
      'right',
      { x: 10, y: 10 },
    );
    const decision = certifyDecision(state, 'down');
    expect(decision).toMatchObject({ action: 'down', reason: 'forced', source: 'forced' });
  });

  it('reports no-legal when the snake is boxed in', () => {
    const state = makeState(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
      ],
      'right',
      { x: 10, y: 10 },
    );
    const decision = certifyDecision(state, null);
    expect(decision).toMatchObject({ action: null, reason: 'no-legal', accepted: false });
  });

  it('accepts a safe proposal when off-cycle', () => {
    const state = trapState();
    expect(moveMetrics(state, 'down')?.tailOk).toBe(true);
    const decision = certifyDecision(state, 'down');
    expect(decision).toMatchObject({
      action: 'down',
      accepted: true,
      reason: 'safe-heuristic',
      source: 'jev',
    });
  });

  it('vetoes an unsafe proposal and falls back to the planner', () => {
    const state = trapState();
    expect(moveMetrics(state, 'up')?.tailOk).toBe(false);
    const decision = certifyDecision(state, 'up');
    expect(decision).toMatchObject({
      action: 'down',
      accepted: false,
      reason: 'unsafe-heuristic',
      source: 'jev-veto',
    });
    expect(decision.legal).not.toContain('left');
  });

  it('vetoes a legal proposal when the food is unreachable', () => {
    const state = makeState(
      [
        { x: 10, y: 10 },
        { x: 9, y: 10 },
        { x: 14, y: 15 },
        { x: 16, y: 15 },
        { x: 15, y: 14 },
        { x: 15, y: 16 },
        { x: 15, y: 17 },
        { x: 16, y: 17 },
      ],
      'right',
      { x: 15, y: 15 },
    );
    expect(moveMetrics(state, 'up')?.tailOk).toBe(true);
    expect(moveMetrics(state, 'up')?.foodOk).toBe(false);
    const decision = certifyDecision(state, 'up');
    expect(decision.accepted).toBe(false);
    expect(decision.reason).toBe('unsafe-heuristic');
    expect(decision.source).toBe('jev-veto');
    expect(decision.action).not.toBe('up');
    expect(decision.legal).toContain(decision.action);
  });

  it('uses the safe-heuristic planner move when off-cycle and no proposal is supplied', () => {
    const decision = certifyDecision(trapState(), null);
    expect(decision).toMatchObject({
      action: 'down',
      source: 'planner',
      reason: 'safe-heuristic',
      accepted: false,
    });
  });
});
