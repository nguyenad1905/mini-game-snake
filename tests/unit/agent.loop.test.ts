import { describe, expect, it } from 'vitest';
import {
  applyDecision,
  createAgentLoop,
  plannerDecision,
  SAFE_SAMPLE_EVERY_TICKS,
  shouldRequestJev,
} from '../../src/core/agent/agent';
import type { AgentDecision, AgentLoop } from '../../src/core/agent/types';
import { GRID_H, GRID_W, START_LENGTH } from '../../src/core/constants';
import { createGame, start, step } from '../../src/core/engine';
import { isCycleAligned } from '../../src/core/planner/cycle';
import { createRng } from '../../src/core/random';
import { buildAgentSnapshot, exposeAgentState, exposeTestState } from '../../src/testBridge';
import type { SnakeStateSnapshot } from '../../src/testBridge';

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
    expect(loop.lastDecision?.reason).toBe('certified');
    expect(loop.stats.ticks).toBe(5);
  });

  it(
    'plays full offline games through the agent loop up to 397 points',
    () => {
      for (const seed of [42]) {
        const state = createGame({ random: createRng(seed) });
        start(state);
        const loop = createAgentLoop({ mode: 'planner', jevMode: 'auto', maxCalls: 500 });
        while (state.status === 'playing' && state.tick < GRID_W * GRID_H * 500) {
          applyDecision(state, loop, null);
          step(state);
        }
        expect(state.score, `seed ${seed} score`).toBe(GRID_W * GRID_H - START_LENGTH);
        expect(state.deathReason, `seed ${seed} death`).toBe('filled');
        expect(loop.stats.ticks).toBe(state.tick);
      }
    },
    60_000,
  );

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

  it('never queues a move when the FIFO buffer holds two entries', () => {
    const state = createGame();
    start(state);
    state.queued = ['up', 'right'];
    const loop = playingLoop();
    const candidate = candidateFor(state, { action: 'down', stateTick: state.tick });
    applyDecision(state, loop, candidate);
    expect(state.queued).toEqual(['up', 'right']);
  });

  it('rejects an out-of-board proposal and falls back to the planner', () => {
    const state = createGame();
    start(state);
    state.snake = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ];
    state.direction = 'right';
    const loop = playingLoop();
    const candidate = candidateFor(state, { action: 'up', stateTick: state.tick, source: 'jev' });
    applyDecision(state, loop, candidate);
    expect(state.queued).not.toContain('up');
    // An illegal prefetched move is stale, not a certifier veto.
    expect(loop.stats.vetoes).toBe(0);
    expect(loop.stats.errors).toBe(1);
    expect(loop.lastDecision?.action).toBe('down');
    expect(['planner', 'forced']).toContain(loop.lastDecision?.source);
  });

  it('keeps ticking when every move request fails', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();
    for (let tick = 0; tick < 5; tick += 1) {
      // A failed provider resolves to no candidate at all.
      applyDecision(state, loop, null);
      step(state);
    }
    expect(state.status).toBe('playing');
    expect(state.tick).toBe(5);
    expect(loop.lastDecision?.source).toBe('planner');
    expect(loop.stats.errors).toBe(0);
  });

  it('rejects a 180 degree proposal and falls back to the planner', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();
    const candidate = candidateFor(state, { action: 'left', stateTick: state.tick, source: 'jev' });
    applyDecision(state, loop, candidate);
    expect(state.queued).not.toContain('left');
    expect(loop.stats.vetoes).toBe(0);
    expect(loop.stats.errors).toBe(1);
    expect(loop.lastDecision?.source).toBe('planner');
  });

  it('discards a stale prefetched decision', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();
    const stale = candidateFor(state, { stateTick: state.tick - 1, source: 'jev' });
    applyDecision(state, loop, stale);
    expect(loop.stats.errors).toBe(1);
    expect(loop.stats.vetoes).toBe(0);
    expect(loop.lastDecision?.source).toBe('planner');
  });

  it('counts a stale veto as an error, never as a veto', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();
    const staleVeto = candidateFor(state, {
      action: 'right',
      proposed: 'up',
      accepted: false,
      reason: 'breaks-cycle',
      source: 'jev-veto',
      certified: 'right',
      stateTick: state.tick - 1,
    });
    applyDecision(state, loop, staleVeto);
    expect(loop.stats.errors).toBe(1);
    expect(loop.stats.vetoes).toBe(0);
    expect(loop.lastDecision?.source).toBe('planner');
  });

  it('executes the certified move instead of a vetoed proposal (real proxy payload)', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();
    // Exact shape returned by the T6 proxy for a rejected Jev choice (§3.4).
    const vetoed = candidateFor(state, {
      action: 'up',
      proposed: 'up',
      accepted: false,
      reason: 'breaks-cycle',
      source: 'jev-veto',
      certified: 'right',
      stateTick: state.tick,
    });
    applyDecision(state, loop, vetoed);

    expect(loop.stats.vetoes).toBe(1);
    expect(loop.stats.errors).toBe(0);
    expect(state.queued).not.toContain('up');
    expect(loop.lastDecision?.source).toBe('jev-veto');
    expect(loop.lastDecision?.reason).toBe('breaks-cycle');
    expect(loop.lastDecision?.action).toBe('right');
    expect(loop.lastDecision?.certified).toBe('right');
    expect(loop.lastDecision?.accepted).toBe(false);
    expect(isCycleAligned(state)).toBe(true);
  });

  it('uses the planner move when a veto carries no certified hint', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();
    const vetoed = candidateFor(state, {
      action: 'up',
      proposed: 'up',
      accepted: false,
      reason: 'illegal',
      source: 'jev-veto',
      certified: null,
      stateTick: state.tick,
    });
    applyDecision(state, loop, vetoed);

    expect(loop.stats.vetoes).toBe(1);
    expect(loop.lastDecision?.source).toBe('jev-veto');
    expect(loop.lastDecision?.action).toBe('right');
  });

  it('does not claim a certified move when the vetoed state is off-cycle', () => {
    const state = createGame();
    start(state);
    // A snake that already left the Hamiltonian cycle: the planner can only
    // offer a heuristic move, so `certified` must stay null (§3.4/§3.8).
    state.snake = [
      { x: 5, y: 5 },
      { x: 5, y: 6 },
      { x: 6, y: 6 },
    ];
    state.direction = 'up';
    const loop = playingLoop();
    const plannerMove = plannerDecision(state).action;
    const vetoed = candidateFor(state, {
      action: 'right',
      proposed: 'up',
      accepted: false,
      reason: 'illegal',
      source: 'jev-veto',
      certified: 'up',
      stateTick: state.tick,
    });
    applyDecision(state, loop, vetoed);

    expect(isCycleAligned(state)).toBe(false);
    expect(loop.stats.vetoes).toBe(1);
    expect(loop.lastDecision?.source).toBe('jev-veto');
    expect(loop.lastDecision?.action).toBe(plannerMove);
    expect(loop.lastDecision?.certified).toBeNull();
  });

  it('still applies planner and forced decisions that legitimately have accepted=false', () => {
    const state = createGame();
    start(state);
    const loop = playingLoop();

    const planner = candidateFor(state, { stateTick: state.tick });
    applyDecision(state, loop, planner);
    expect(loop.stats.vetoes).toBe(0);
    expect(loop.lastDecision?.source).toBe('planner');
    expect(loop.lastDecision?.action).toBe('right');

    state.queued = [];
    const forced = candidateFor(state, { source: 'forced', reason: 'forced', stateTick: state.tick });
    applyDecision(state, loop, forced);
    expect(loop.stats.vetoes).toBe(0);
    expect(loop.lastDecision?.source).toBe('forced');
  });

  it('honours mode, budget and the safe sampling interval', () => {
    const state = createGame();
    start(state);
    const human = createAgentLoop({ mode: 'human', jevMode: 'force', maxCalls: 500 });
    expect(shouldRequestJev(human, state)).toBe(false);

    const auto = createAgentLoop({ mode: 'jev', jevMode: 'auto', maxCalls: 500 });
    expect(shouldRequestJev(auto, state), 'aligned snake must not spend an API call').toBe(false);
    state.snake = [
      { x: 5, y: 5 },
      { x: 5, y: 6 },
      { x: 6, y: 6 },
    ];
    state.direction = 'up';
    expect(shouldRequestJev(auto, state), 'off-cycle snake may ask Jev').toBe(true);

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

describe('test bridge contracts', () => {
  it('keeps __SNAKE_STATE__ read-only, cloned and frozen', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const fakeWindow: Record<string, unknown> = {};
    Object.defineProperty(globalThis, 'window', {
      value: fakeWindow,
      configurable: true,
      writable: true,
    });
    try {
      const state = createGame();
      exposeTestState(() => state);
      const getter = Object.getOwnPropertyDescriptor(fakeWindow, '__SNAKE_STATE__')?.get;
      expect(getter).toBeDefined();
      if (getter === undefined) return;
      const snapshot = getter.call(fakeWindow) as SnakeStateSnapshot;
      expect(Object.isFrozen(snapshot)).toBe(true);
      expect(Object.isFrozen(snapshot.snake)).toBe(true);
      expect(snapshot.snake).not.toBe(state.snake);
      expect(snapshot.score).toBe(0);
      state.score = 999;
      expect(snapshot.score).toBe(0);
      expect(() => {
        (snapshot as { score: number }).score = 5;
      }).toThrow(TypeError);
    } finally {
      if (original === undefined) {
        Reflect.deleteProperty(globalThis, 'window');
      } else {
        Object.defineProperty(globalThis, 'window', original);
      }
    }
  });

  it('exposes __SNAKE_AGENT__ through a getter too', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const fakeWindow: Record<string, unknown> = {};
    Object.defineProperty(globalThis, 'window', {
      value: fakeWindow,
      configurable: true,
      writable: true,
    });
    try {
      const loop = playingLoop();
      exposeAgentState(() => loop);
      const getter = Object.getOwnPropertyDescriptor(fakeWindow, '__SNAKE_AGENT__')?.get;
      expect(getter).toBeDefined();
      if (getter === undefined) return;
      const snapshot = getter.call(fakeWindow);
      expect(Object.isFrozen(snapshot)).toBe(true);
      expect(snapshot).toMatchObject({ mode: 'planner', running: false });
    } finally {
      if (original === undefined) {
        Reflect.deleteProperty(globalThis, 'window');
      } else {
        Object.defineProperty(globalThis, 'window', original);
      }
    }
  });
});
