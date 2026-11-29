import { describe, expect, it } from 'vitest';
import { PERFECT_SCORE, runPlannerBenchmark, runPlannerGame } from '../../src/core/agent/bench';
import { installNoNetworkGuard } from '../integration/noNetwork';

const GAME_COUNT = 100;

describe('offline planner benchmark', () => {
  it(
    '100/100 fast games reach the perfect score with zero API calls',
    () => {
      const restore = installNoNetworkGuard();
      try {
        const results = runPlannerBenchmark(GAME_COUNT, { fast: true });

        // One assertion after the loop: never put expect() in the hot path.
        const failures = results.filter(
          (result) =>
            result.score !== PERFECT_SCORE ||
            result.deathReason !== 'filled' ||
            result.status !== 'gameover' ||
            result.apiCalls !== 0 ||
            result.ticks !== result.tick ||
            !result.keptCertifiedMove,
        );
        expect(results).toHaveLength(GAME_COUNT);
        expect(failures, `bad games: ${JSON.stringify(failures.slice(0, 3))}`).toEqual([]);
        expect(results[0]?.tick).toBe(PERFECT_SCORE);
      } finally {
        restore();
      }
    },
    30_000,
  );

  it(
    'the real spawnFood distribution also wins with zero API calls',
    () => {
      const restore = installNoNetworkGuard();
      try {
        const results = [1, 42, 12345].map((seed) => runPlannerGame(seed));
        const failures = results.filter(
          (result) =>
            result.score !== PERFECT_SCORE ||
            result.deathReason !== 'filled' ||
            result.status !== 'gameover' ||
            result.apiCalls !== 0,
        );
        expect(failures, `bad games: ${JSON.stringify(failures)}`).toEqual([]);
      } finally {
        restore();
      }
    },
    30_000,
  );

  it('the no-network guard blocks calls to an external host', () => {
    const restore = installNoNetworkGuard();
    try {
      expect(() => globalThis.fetch('https://api.typesafe.ai/v1/chat')).toThrow(
        /blocked external fetch/,
      );
    } finally {
      restore();
    }
  });
});
