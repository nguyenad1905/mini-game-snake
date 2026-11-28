import { describe, expect, it } from 'vitest';
import { GRID_H, GRID_W } from '../../src/core/constants';
import { isPerfectReplay, recordReplay, replayGame } from '../../src/core/agent/replay';
import { installNoNetworkGuard } from '../integration/noNetwork';

describe('replay JSON', () => {
  it(
    'replays the recorded final field-for-field with the same seed',
    () => {
      const restore = installNoNetworkGuard();
      try {
        const replay = recordReplay(42);
        const final = replayGame(replay);

        expect(final).toEqual(replay.final);
        expect(isPerfectReplay(replay)).toBe(true);
        expect(replay.version).toBe(1);
        expect(replay.mode).toBe('planner');
        expect(replay.grid).toEqual({ w: GRID_W, h: GRID_H });
        expect(replay.actions.length).toBeGreaterThan(0);
        expect(replay.decisions.length).toBeGreaterThan(0);
      } finally {
        restore();
      }
    },
    30_000,
  );

  it(
    'two recordings with the same seed are byte-for-byte identical',
    () => {
      const restore = installNoNetworkGuard();
      try {
        expect(recordReplay(7)).toEqual(recordReplay(7));
      } finally {
        restore();
      }
    },
    30_000,
  );

  it(
    'a different seed produces a different trace',
    () => {
      const restore = installNoNetworkGuard();
      try {
        const a = recordReplay(1);
        const b = recordReplay(2);
        expect(a.actions).not.toEqual(b.actions);
        expect(a.final.score).toBe(b.final.score);
      } finally {
        restore();
      }
    },
    30_000,
  );

  it(
    'rejects a replay whose tick order was tampered with',
    () => {
      const replay = recordReplay(3);
      const tampered = {
        ...replay,
        actions: replay.actions.map((entry, index) =>
          index === 0 ? { ...entry, tick: entry.tick + 1 } : entry,
        ),
      };
      expect(() => replayGame(tampered)).toThrow(/tick mismatch/);
    },
    30_000,
  );
});
