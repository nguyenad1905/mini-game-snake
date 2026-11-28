import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GRID_H, GRID_W, START_LENGTH } from '../../src/core/constants';
import { applyDirection, createGame, start, step } from '../../src/core/engine';
import { getFreeCells } from '../../src/core/food';
import { createRng } from '../../src/core/random';
import type { Random } from '../../src/core/types';
import {
  buildCycle,
  certifiedCycleMove,
  CYCLE,
  cycleIndexMap,
  isCycleAligned,
} from '../../src/core/planner/cycle';
import { cellKey } from '../../src/core/planner/legal';

const PROJECT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PLANNER_DIR = resolve(PROJECT_DIR, 'src/core/planner');
const CYCLE_INDEX = cycleIndexMap(CYCLE);

/**
 * Seeded food source that spawns at the next free cell on the cycle.
 * This keeps every game deterministic and finishes in one lap instead of
 * waiting for the snake to loop back to food spawned far ahead.
 */
function forwardRandom(
  state: ReturnType<typeof createGame>,
  seed: number,
): Random {
  const rng = createRng(seed);
  return () => {
    const free = getFreeCells(state.snake);
    if (free.length === 0) return 0;
    const headIndex = CYCLE_INDEX.get(cellKey(state.snake[0] ?? { x: 0, y: 0 })) ?? 0;
    let pick = free[0] ?? { x: 0, y: 0 };
    let smallest = Number.POSITIVE_INFINITY;
    for (const cell of free) {
      const index = CYCLE_INDEX.get(cellKey(cell));
      if (index === undefined) continue;
      const delta = (index - headIndex + CYCLE.length) % CYCLE.length;
      if (delta === 0) continue;
      if (delta < smallest || (delta === smallest && rng() < 0.5)) {
        smallest = delta;
        pick = cell;
      }
    }
    return free.findIndex((cell) => cellKey(cell) === cellKey(pick)) / free.length;
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('planner cycle anchors N1-N5', () => {
  it('N1: covers every cell of the board exactly once', () => {
    const cycle = buildCycle();
    expect(cycle).toHaveLength(GRID_W * GRID_H);
    expect(new Set(cycle.map(cellKey)).size).toBe(GRID_W * GRID_H);
  });

  it('N2: every consecutive pair is adjacent, including the closing pair', () => {
    const cycle = buildCycle();
    for (let index = 0; index < cycle.length; index += 1) {
      const current = cycle[index];
      const next = cycle[(index + 1) % cycle.length];
      expect(current).toBeDefined();
      expect(next).toBeDefined();
      if (current === undefined || next === undefined) continue;
      const distance = Math.abs(current.x - next.x) + Math.abs(current.y - next.y);
      expect(distance, `pair ${index} -> ${(index + 1) % cycle.length} is not adjacent`).toBe(1);
    }
  });

  it('N3: the Phase 1 initial snake is already aligned and moves right', () => {
    const state = createGame();
    expect(isCycleAligned(state)).toBe(true);
    expect(certifiedCycleMove(state)).toBe('right');
    expect(isCycleAligned(state.snake)).toBe(true);
    expect(certifiedCycleMove(state.snake)).toBe('right');
  });

  it(
    'N4: 100 offline games reach 397 points with no network call',
    () => {
      const fetchSpy = vi.fn(() => {
        throw new Error('offline benchmark must not use the network');
      });
      vi.stubGlobal('fetch', fetchSpy);

      for (let seed = 1; seed <= 100; seed += 1) {
        const state = createGame({ random: createRng(seed) });
        state.random = forwardRandom(state, seed);
        start(state);
        let ticks = 0;
        let lostMove = false;

        while (state.status === 'playing' && ticks < GRID_W * GRID_H * 500) {
          const move = certifiedCycleMove(state);
          if (move === null) {
            lostMove = true;
            break;
          }
          applyDirection(state, move);
          step(state);
          ticks += 1;
        }

        expect(lostMove, `seed ${seed} lost the certified move`).toBe(false);
        expect(state.status, `seed ${seed} did not finish`).toBe('gameover');
        expect(state.deathReason, `seed ${seed} died`).toBe('filled');
        expect(state.score, `seed ${seed} score`).toBe(GRID_W * GRID_H - START_LENGTH);
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    },
    30_000,
  );

  it('N5: no hard-coded base dimensions and every size comes from constants', () => {
    expect(buildCycle().length).toBe(GRID_W * GRID_H);
    for (const file of readdirSync(PLANNER_DIR)) {
      if (!file.endsWith('.ts')) continue;
      const source = readFileSync(resolve(PLANNER_DIR, file), 'utf8');
      expect(/\b12\b/.test(source), `${file} hard-codes 12`).toBe(false);
      expect(/\b141\b/.test(source), `${file} hard-codes 141`).toBe(false);
    }
  });
});
