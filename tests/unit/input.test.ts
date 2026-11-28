import { describe, expect, it } from 'vitest';
import { applyDirection } from '../../src/core/input';
import { createGame, pause, start, step } from '../../src/core/engine';
import { createRng } from '../../src/core/random';

function createRunningGame() {
  const state = createGame({ random: createRng(11) });
  start(state);
  return state;
}

describe('applyDirection', () => {
  it('rejects a 180 degree turn in the same tick (right -> left)', () => {
    const state = createRunningGame();
    expect(state.direction).toBe('right');

    expect(applyDirection(state, 'left')).toBe(false);
    expect(state.queued).toEqual([]);
    expect(state.direction).toBe('right');

    step(state);
    expect(state.status).toBe('playing');
    expect(state.deathReason).toBeNull();
    expect(state.direction).toBe('right');
  });

  it('keeps the snake alive for right -> up -> left in the same tick', () => {
    const state = createRunningGame();

    expect(applyDirection(state, 'up')).toBe(true);
    expect(applyDirection(state, 'left')).toBe(true);
    expect(state.queued).toEqual(['up', 'left']);

    step(state);
    expect(state.direction).toBe('up');
    expect(state.queued).toEqual(['left']);

    step(state);
    expect(state.direction).toBe('left');
    expect(state.queued).toEqual([]);

    expect(state.status).toBe('playing');
    expect(state.deathReason).toBeNull();
  });

  it('rejects a turn against the last queued direction (right -> up -> down)', () => {
    const state = createRunningGame();

    expect(applyDirection(state, 'up')).toBe(true);
    expect(applyDirection(state, 'down')).toBe(false);
    expect(state.queued).toEqual(['up']);

    step(state);
    expect(state.direction).toBe('up');
    expect(state.queued).toEqual([]);
    expect(state.status).toBe('playing');
  });

  it('drops the third key pressed in the same tick', () => {
    const state = createRunningGame();

    expect(applyDirection(state, 'up')).toBe(true);
    expect(applyDirection(state, 'left')).toBe(true);
    expect(applyDirection(state, 'down')).toBe(false);
    expect(state.queued).toEqual(['up', 'left']);
  });

  it('ignores a direction that equals the reference direction', () => {
    const state = createRunningGame();

    expect(applyDirection(state, 'right')).toBe(false);
    expect(state.queued).toEqual([]);

    expect(applyDirection(state, 'up')).toBe(true);
    expect(applyDirection(state, 'up')).toBe(false);
    expect(state.queued).toEqual(['up']);
  });

  it('applies a valid direction only on the next tick', () => {
    const state = createRunningGame();

    expect(applyDirection(state, 'up')).toBe(true);
    expect(state.direction).toBe('right');

    step(state);
    expect(state.direction).toBe('up');
  });

  it('returns false while the game is not running', () => {
    const state = createGame({ random: createRng(11) });

    expect(state.status).toBe('start');
    expect(applyDirection(state, 'up')).toBe(false);
    expect(state.queued).toEqual([]);

    start(state);
    pause(state);
    expect(state.status).toBe('paused');
    expect(applyDirection(state, 'up')).toBe(false);
    expect(state.queued).toEqual([]);
  });
});
