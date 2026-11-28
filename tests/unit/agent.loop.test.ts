import { describe, expect, it } from 'vitest';
import {
  applyDecision,
  createAgentLoop,
  plannerDecision,
  SAFE_SAMPLE_EVERY_TICKS,
  shouldRequestJev,
} from '../../src/core/agent/agent';
import type { AgentDecision, AgentLoop } from '../../src/core/agent/types';
import { createGame, start, step } from '../../src/core/engine';
import { buildAgentSnapshot } from '../../src/testBridge';

function playingLoop(): AgentLoop {
  const state = createGame();
  start(state);
  return createAgentLoop({ mode: 'planner', jevMode: 'auto', maxCalls: 500 });
}

function candidateFor(state: ReturnType<typeof createGame>, overrides: Partial<AgentDecision>): AgentDecision {
  return { ...plannerDecision(state), ...overrides };
}

describe('agent loop', () => {
  it('keeps the tick loop moving with pure planner decisions', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();
    for (let tick = 0; tick < 5; tick += 1) {
      applyDecision(state, loop, null);
      step(state);
    }
    expect(state.tick).toBe(5);
    expect(state.status).toBe('playing');
    expect(loop.lastDecision?.source).toBe('planner');
    expect(loop.stats.ticks).toBe(5);
  });

  it('never queues a move while the FIFO buffer is not empty', () => {
    const state = createGame();
    start(state);
    state.queued = ['up'];
    const loop = playingLoop();
    const candidate = candidateFor(state, { action: 'right', stateTick: state.tick });
    applyDecision(state, loop, candidate);
    expect(state.queued).toEqual(['up']);
    expect(loop.lastDecision?.action).toBe('right');
  });

  it('rejects a 180 degree proposal and falls back to the planner', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();
    const candidate = candidateFor(state, { action: 'left', stateTick: state.tick, source: 'jev' });
    applyDecision(state, loop, candidate);
    expect(state.queued).not.toContain('left');
    expect(loop.stats.vetoes).toBe(1);
    expect(loop.lastDecision?.source).toBe('planner');
  });

  it('discards a stale prefetched decision', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();
    const stale = candidateFor(state, { stateTick: state.tick - 1, source: 'jev' });
    applyDecision(state, loop, stale);
    expect(loop.stats.errors).toBe(1);
    expect(loop.lastDecision?.source).toBe('planner');
  });

  it('counts a vetoed but safe model move', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();
    const rejected = candidateFor(state, {
      action: 'up',
      stateTick: state.tick,
      source: 'jev',
      accepted: false,
    });
    applyDecision(state, loop, rejected);
    expect(loop.stats.vetoes).toBe(1);
    expect(loop.lastDecision?.action).toBe('up');
  });

  it('honours mode, budget and the safe sampling interval', () => {
    const state = createGame();
    start(state);
    const human = createAgentLoop({ mode: 'human', jevMode: 'force', maxCalls: 500 });
    expect(shouldRequestJev(human, state)).toBe(false);

    const forced = createAgentLoop({ mode: 'jev', jevMode: 'force', maxCalls: 500 });
    expect(shouldRequestJev(forced, state)).toBe(true);

    const safe = createAgentLoop({ mode: 'jev', jevMode: 'safe', maxCalls: 500 });
    expect(shouldRequestJev(safe, state)).toBe(true);
    state.tick = SAFE_SAMPLE_EVERY_TICKS + 1;
    expect(shouldRequestJev(safe, state)).toBe(false);

    const capped = createAgentLoop({ mode: 'jev', jevMode: 'force', maxCalls: 1 });
    capped.stats.jevCalls = 1;
    expect(shouldRequestJev(capped, state)).toBe(false);
    expect(capped.stats.budgetExhausted).toBe(1);
  });

  it('exposes a deep-frozen agent snapshot', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();
    applyDecision(state, loop, null);
    const snapshot = buildAgentSnapshot(loop);
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.stats)).toBe(true);
    expect(snapshot.lastDecision).not.toBeNull();
    if (snapshot.lastDecision !== null) {
      expect(Object.isFrozen(snapshot.lastDecision)).toBe(true);
      expect(Object.isFrozen(snapshot.lastDecision.legal)).toBe(true);
    }
  });
});
