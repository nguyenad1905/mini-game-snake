import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GRID_H, GRID_W, START_LENGTH } from '../../src/core/constants';
import { applyDirection, createGame, start, step } from '../../src/core/engine';
import { getFreeCells } from '../../src/core/food';
import { createRng } from '../../src/core/random';
import type { GameState, Random } from '../../src/core/types';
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

/** Plays one full game by following certified moves; true means a move was lost. */
function playToEnd(state: GameState): boolean {
  start(state);
  let ticks = 0;
  while (state.status === 'playing' && ticks < GRID_W * GRID_H * 500) {
    const move = certifiedCycleMove(state);
    if (move === null) return true;
    applyDirection(state, move);
    step(state);
    ticks += 1;
  }
  return false;
}

/**
 * Removes comments and string literals so N5 only inspects executable code.
 * Same scanning rule as tests/unit/purity.test.ts.
 */
function stripCommentsAndLiterals(source: string): string {
  let result = '';
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];
    if (char === '/' && next === '/') {
      while (index < source.length && source[index] !== '\n') index += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) {
        index += 1;
      }
      index += 2;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') {
      const quote = char;
      index += 1;
      while (index < source.length) {
        if (source[index] === '\\') {
          index += 2;
          continue;
        }
        if (source[index] === quote) {
          index += 1;
          break;
        }
        index += 1;
      }
      result += ' ';
      continue;
    }
    result += char;
    index += 1;
  }
  return result;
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
    'N4: offline games reach 397 points with the real and the fast food distribution',
    () => {
      const fetchSpy = vi.fn(() => {
        throw new Error('offline benchmark must not use the network');
      });
      vi.stubGlobal('fetch', fetchSpy);

      const check = (state: GameState, label: string): void => {
        expect(playToEnd(state), `${label} lost the certified move`).toBe(false);
        expect(state.status, `${label} did not finish`).toBe('gameover');
        expect(state.deathReason, `${label} died`).toBe('filled');
        expect(state.score, `${label} score`).toBe(GRID_W * GRID_H - START_LENGTH);
      };

      // Fast path: 100 seeds, food placed on the next cycle cell.
      for (let seed = 1; seed <= 100; seed += 1) {
        const state = createGame({ random: createRng(seed) });
        state.random = forwardRandom(state, seed);
        check(state, `forward seed ${seed}`);
      }

      // Real Phase 1 spawnFood distribution, slower but the actual game rules.
      for (const seed of [1, 42, 12345, 777, 2026]) {
        check(createGame({ random: createRng(seed) }), `real seed ${seed}`);
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    },
    30_000,
  );

  it('N5: no hard-coded base dimensions and every size comes from constants', () => {
    expect(buildCycle().length).toBe(GRID_W * GRID_H);
    const directories = [PLANNER_DIR, resolve(PROJECT_DIR, 'src/core/agent')].filter((dir) =>
      existsSync(dir),
    );
    for (const directory of directories) {
      for (const file of readdirSync(directory)) {
        if (!file.endsWith('.ts')) continue;
        const raw = readFileSync(resolve(directory, file), 'utf8');
        const code = stripCommentsAndLiterals(raw);

        // (i) the base max score is banned in executable code.
        expect(code, `${file}: hard-coded 141`).not.toMatch(/\b141\b/);
        // (ii) the base board size is only flagged in a board context.
        expect(code, `${file}: board size 12`).not.toMatch(
          /\b(?:width|height|size|board|cols|columns|rows)\w*\s*[:=]\s*12\b/i,
        );
        expect(code, `${file}: W/H = 12`).not.toMatch(/\b(?:W|H)\s*[:=]\s*12\b/);
        expect(code, `${file}: 12,12 board literal`).not.toMatch(/\b12\s*,\s*12\b/);
        // (iv) no literal 20 in a board context either; sizes come from constants.
        expect(code, `${file}: board size 20`).not.toMatch(
          /\b(?:width|height|size|board|cols|columns|rows)\w*\s*[:=]\s*20\b/i,
        );
        expect(code, `${file}: W/H = 20`).not.toMatch(/\b(?:W|H)\s*[:=]\s*20\b/);
        expect(code, `${file}: x/y boundary 20`).not.toMatch(
          /\b[xy]\s*(?:>=|<=|>|<|===|==)\s*20\b/,
        );
        // (iii) grid constants must be imported from src/core/constants.ts.
        if (/\b(?:GRID_W|GRID_H|START_LENGTH)\b/.test(code)) {
          expect(raw, `${file}: missing constants import`).toMatch(
            /from\s+['"][^'"]*constants[^'"]*['"]/,
          );
        }
      }
    }
  });
});
