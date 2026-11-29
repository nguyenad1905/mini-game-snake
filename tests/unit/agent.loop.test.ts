import { describe, expect, it } from 'vitest';
import { applyDecision, createAgentLoop, shouldRequestJev } from '../../src/core/agent/agent';
import type { AgentDecision, AgentLoop } from '../../src/core/agent/types';
import { createGame, start, step } from '../../src/core/engine';
import type { Direction, GameState } from '../../src/core/types';
import { buildAgentSnapshot } from '../../src/testBridge';

function jevDecision(
  state: GameState,
  action: Direction,
  overrides: Partial<AgentDecision> = {},
): AgentDecision {
  return {
    action,
    proposed: action,
    accepted: true,
    reason: 'direct',
    source: 'jev',
    latencyMs: 0,
    confidence: null,
    usage: null,
    stateTick: state.tick,
    ...overrides,
  };
}

function playingLoop(maxCalls = 500): AgentLoop {
  const state = createGame();
  start(state);
  return createAgentLoop({ mode: 'jev', maxCalls });
}

describe('two-mode agent loop', () => {
  it('keeps the snake moving straight when no decision is available', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();

    expect(applyDecision(state, loop, null)).toBeNull();
    step(state);
    expect(state.tick).toBe(1);
    expect(state.direction).toBe('right');
    expect(state.snake[0]).toEqual({ x: 11, y: 10 });
    expect(loop.stats.errors).toBe(0);
    expect(loop.lastDecision).toBeNull();
  });

  it('applies a fresh Jev choice verbatim', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();

    applyDecision(state, loop, jevDecision(state, 'up'));
    step(state);
    expect(state.direction).toBe('up');
    expect(state.snake[0]).toEqual({ x: 10, y: 9 });
    expect(loop.lastDecision?.action).toBe('up');
    expect(loop.lastDecision?.source).toBe('jev');
    expect(loop.lastDecision?.reason).toBe('direct');
  });

  it('counts a late decision as an error and does not turn the snake', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();

    const result = applyDecision(state, loop, jevDecision(state, 'up', { stateTick: state.tick - 1 }));
    expect(result).toBeNull();
    expect(loop.stats.errors).toBe(1);
    expect(loop.lastDecision).toBeNull();
    step(state);
    expect(state.direction).toBe('right');
  });

  it('rejects a 180-degree reversal without turning the snake', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();

    applyDecision(state, loop, jevDecision(state, 'left'));
    expect(loop.stats.errors).toBe(1);
    step(state);
    expect(state.direction).toBe('right');
    expect(state.status).toBe('playing');
  });

  it('lets a Jev choice into the wall kill the snake naturally', () => {
    const state = createGame();
    start(state);
    state.snake = [
      { x: 19, y: 10 },
      { x: 18, y: 10 },
      { x: 17, y: 10 },
    ];
    state.direction = 'right';
    const loop = playingLoop();

    applyDecision(state, loop, jevDecision(state, 'right'));
    step(state);
    expect(state.status).toBe('gameover');
    expect(state.deathReason).toBe('wall');
    expect(loop.lastDecision?.action).toBe('right');
  });

  it('asks Jev every tick but stops at ?maxCalls', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop(1);
    expect(shouldRequestJev(loop, state)).toBe(true);
    loop.stats.jevCalls = 1;
    expect(shouldRequestJev(loop, state)).toBe(false);
    expect(loop.stats.budgetExhausted).toBe(1);

    const human = createAgentLoop({ mode: 'human', maxCalls: 500 });
    expect(shouldRequestJev(human, state)).toBe(false);
  });

  it('exposes a deep-frozen two-mode snapshot', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();
    applyDecision(state, loop, jevDecision(state, 'up'));
    const snapshot = buildAgentSnapshot(loop);

    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.stats)).toBe(true);
    expect(snapshot.lastDecision).not.toBeNull();
    if (snapshot.lastDecision !== null) {
      expect(Object.isFrozen(snapshot.lastDecision)).toBe(true);
      expect(snapshot.lastDecision.reason).toBe('direct');
      expect(snapshot.lastDecision.source).toBe('jev');
    }
  });
});
