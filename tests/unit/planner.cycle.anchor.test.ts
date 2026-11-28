/**
 * Independent anchor test for the Phase 2 planner cycle (Lead-Bot).
 *
 * STATUS: copied into the repo AFTER T5 landed, so that the N5 scan covers both
 * `src/core/planner/**` and `src/core/agent/**` (the decision was agreed with Guard-Bot).
 *
 * Purpose: independent cross-check of the anchor asserts N1..N5 (see
 * docs/plan/REVIEW-phase2-jev-lead.md section 2). It does NOT replace
 * tests/unit/planner.cycle.test.ts (implementer's file, the DoD source of truth).
 * If this file disagrees with the implementation, report it to Guard-Bot instead of editing
 * the implementer's test file.
 *
 * REVIEW NOTES FROM GUARD-BOT (applied here):
 * - A1 no `expect()` inside the hot loop: collect the deviation and assert once after the loop.
 * - A2 one game per seed is enough for N4; this file runs 3 seeds (1, 42, 12345).
 * - B3 never assert `applyDirection(...) === true` (it returns false when the direction is
 *   unchanged); assert the observable meaning instead: the head lands on the next cycle cell.
 * - B4 the "must import constants" rule only applies to files that reference the grid constants,
 *   and the scan covers `src/core/agent/**` as well.
 * - B5 the 141 literal is matched standalone (after stripping comments and strings); a bare 12 is
 *   only flagged in board contexts, because 12 is a legal number elsewhere (e.g. a 12s timeout).
 *
 * ADAPTATION NOTES:
 * - Signatures follow docs/plan/PLAN-phase2-jev.md section 3.1: isCycleAligned(state) and
 *   certifiedCycleMove(state) take a GameState (not a snake array).
 * - The exported names matched the plan, so no adapter was needed: the assertions below are
 *   exactly the ones that were verified outside the repo.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GRID_H, GRID_W, START_LENGTH } from '../../src/core/constants';
import { createGame, step, start } from '../../src/core/engine';
import { applyDirection } from '../../src/core/input';
import { createRng } from '../../src/core/random';
import { buildCycle, certifiedCycleMove, isCycleAligned } from '../../src/core/planner/cycle';
import type { Cell, Direction } from '../../src/core/types';

const MAX_SCORE = GRID_W * GRID_H - START_LENGTH; // 397 for the 20x20 grid
const SEEDS = [1, 42, 12345];
const TICK_BUDGET = 200000; // a full cycle game needs ~39.7k ticks

function key(cell: Cell): string {
  return `${cell.x},${cell.y}`;
}

/**
 * Removes comments and string literals so the scan only looks at executable code.
 * Same technique as tests/unit/purity.test.ts of Phase 1.
 */
function stripCommentsAndLiterals(source: string): string {
  let result = '';
  let index = 0;

  while (index < source.length) {
    const char = source[index]!;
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

/** N1 - the cycle covers every board cell exactly once. */
describe('N1 cycle covers the whole board', () => {
  const cycle = buildCycle(GRID_W, GRID_H);

  it('has one cell per board cell', () => {
    expect(cycle).toHaveLength(GRID_W * GRID_H);
    expect(new Set(cycle.map(key)).size).toBe(GRID_W * GRID_H);
  });

  it('stays inside the board', () => {
    for (const cell of cycle) {
      expect(cell.x).toBeGreaterThanOrEqual(0);
      expect(cell.x).toBeLessThan(GRID_W);
      expect(cell.y).toBeGreaterThanOrEqual(0);
      expect(cell.y).toBeLessThan(GRID_H);
    }
  });
});

/** N2 - the cycle is closed: every neighbour pair is 4-adjacent, including last -> first. */
describe('N2 cycle is closed and 4-adjacent', () => {
  const cycle = buildCycle(GRID_W, GRID_H);

  it('moves to a 4-neighbour on every step, wrapping around', () => {
    // The modulo covers the closing pair as well: the last cell must be adjacent to the first one.
    for (let i = 0; i < cycle.length; i += 1) {
      const a = cycle[i]!;
      const b = cycle[(i + 1) % cycle.length]!;
      expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBe(1);
    }
  });
});

/** N3 - the Phase 1 initial snake sits on the cycle, and the certified move is 'right'. */
describe('N3 initial snake is cycle aligned', () => {
  it('is aligned and certified to move right', () => {
    const state = createGame();
    expect(isCycleAligned(state)).toBe(true);
    expect(certifiedCycleMove(state)).toBe('right');
  });
});

/**
 * N4 - playing the whole game along the cycle wins with the maximum score, the head really
 * follows the cycle, and nothing touches the network.
 */
describe('N4 full offline game reaches the maximum score', () => {
  it.each(SEEDS)('wins with the maximum score on seed %i without any network call', (seed) => {
    const cycle = buildCycle(GRID_W, GRID_H);
    const indexOf = new Map<string, number>(cycle.map((cell, index) => [key(cell), index]));

    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = ((...args: unknown[]) => {
      fetchCalls += 1;
      return originalFetch(...(args as Parameters<typeof fetch>));
    }) as typeof fetch;

    try {
      const state = createGame({ random: createRng(seed) });
      start(state);

      let missingCertifiedMove = 0;
      let offCycleSteps = 0;
      let ticks = 0;

      // No expect() in this hot loop: collect the deviations and assert once after the loop.
      while (state.status === 'playing' && ticks < TICK_BUDGET) {
        const headBefore = state.snake[0]!;
        const indexBefore = indexOf.get(key(headBefore));
        const move: Direction | null = certifiedCycleMove(state);

        if (move === null) {
          missingCertifiedMove += 1;
          break;
        }

        // applyDirection may return false when the direction does not change; that is expected.
        applyDirection(state, move);
        step(state);
        ticks += 1;

        const headAfter = state.snake[0]!;
        if (indexBefore === undefined) {
          offCycleSteps += 1;
        } else {
          const expected = cycle[(indexBefore + 1) % cycle.length]!;
          if (headAfter.x !== expected.x || headAfter.y !== expected.y) offCycleSteps += 1;
        }
      }

      expect(missingCertifiedMove).toBe(0);
      expect(offCycleSteps).toBe(0);
      expect(ticks).toBeLessThan(TICK_BUDGET);
      expect(state.status).toBe('gameover');
      expect(state.deathReason).toBe('filled');
      expect(state.score).toBe(MAX_SCORE);
      expect(fetchCalls).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

/**
 * N5 - the planner and the agent must not hardcode the constants of the 12x12 reference project.
 *
 * Detection rules:
 * - 141 (the reference maximum score) is flagged wherever it appears in executable code.
 * - 12 is flagged only in board contexts (a board size assignment or a 12x12 pair), because a
 *   plain 12 is legitimate elsewhere (e.g. a 12 second timeout).
 * - a file that uses GRID_W / GRID_H / START_LENGTH must import them from src/core/constants.ts.
 */
describe('N5 no hardcoded reference constants', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const srcRoot = resolve(here, '../../src/core');

  const scanned = ['planner', 'agent'].map((label) => {
    const dir = resolve(srcRoot, label);
    let exists = true;
    let names: string[] = [];
    try {
      names = readdirSync(dir).filter((name) => name.endsWith('.ts'));
    } catch {
      exists = false;
      names = [];
    }
    return {
      label,
      exists,
      // The label keeps the folder, so two files with the same base name stay distinguishable.
      files: names.map((name) => ({ label: `${label}/${name}`, path: resolve(dir, name) })),
    };
  });

  it('scans at least the planner sources', () => {
    const planner = scanned.find((group) => group.label === 'planner')!;
    expect(planner.exists).toBe(true);
    expect(planner.files.length).toBeGreaterThan(0);
  });

  for (const group of scanned) {
    // A missing directory is a hard failure, never a skip: the anchor test is copied in
    // AFTER T5, so both folders must exist. A skip would silently shrink the N5 scope
    // (for example if src/core/agent were renamed) while the suite still looked green.
    it(`N5 scans src/core/${group.label}`, () => {
      expect(group.exists, `src/core/${group.label} must exist for N5 to scan it`).toBe(true);
      expect(group.files.length).toBeGreaterThan(0);
    });

    if (group.files.length === 0) continue;

    it(`N5 scanned ${group.files.length} file(s) in src/core/${group.label}`, () => {
      expect(group.files.length).toBeGreaterThan(0);
    });

    it.each(group.files.map((file) => [file.label, file.path] as const))(
      '%s has no hardcoded reference constants',
      (_label, path) => {
        const raw = readFileSync(path, 'utf8');
        const code = stripCommentsAndLiterals(raw);

        expect(code, `${path} must not hardcode the 141 point reference score`).not.toMatch(
          /\b141\b/,
        );
        expect(code, `${path} must not hardcode a 12 wide board`).not.toMatch(
          /\b(?:width|height|size|board|cols|columns|rows)\w*\s*[:=]\s*12\b/i,
        );
        // A standalone W or H is a board dimension; longer names such as HASH are not.
        expect(code, `${path} must not hardcode a 12 wide board`).not.toMatch(
          /\b(?:W|H)\s*[:=]\s*12\b/,
        );
        expect(code, `${path} must not hardcode a 12x12 board`).not.toMatch(/\b12\s*,\s*12\b/);

        // Rule (iv): the real board size must come from the constants, never from a literal.
        // Required behaviour (agreed with Guard-Bot): BOARD_SIZE = 20 / W = 20 / x >= 20 are errors.
        expect(code, `${path} must not hardcode the board size`).not.toMatch(
          /\b(?:width|height|size|board|cols|columns|rows)\w*\s*[:=]\s*(?:20)\b/i,
        );
        expect(code, `${path} must not hardcode the board size`).not.toMatch(
          /\b(?:W|H)\s*[:=]\s*(?:20)\b/,
        );
        expect(
          code,
          `${path} must not compare coordinates against a hardcoded board size`,
        ).not.toMatch(/\b[xy]\s*(?:>=|<=|>|<|===|==)\s*(?:20)\b/);

        const usesGridConstants = /\b(?:GRID_W|GRID_H|START_LENGTH)\b/.test(code);
        if (usesGridConstants) {
          // The import specifier is a string literal, so it has to be checked on the raw source.
          expect(
            raw,
            `${path} must import the grid constants from src/core/constants.ts`,
          ).toMatch(/from\s+['"][^'"]*constants[^'"]*['"]/);
        }
      },
    );
  }
});
