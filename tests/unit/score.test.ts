import { describe, expect, it } from 'vitest';
import { readHighScore, writeHighScore } from '../../src/core/score';
import { HIGH_SCORE_KEY } from '../../src/core/constants';
import type { StorageLike } from '../../src/core/types';

function createMapStorage(initial?: Record<string, string>): {
  storage: StorageLike;
  entries: Map<string, string>;
} {
  const entries = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    storage: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => {
        entries.set(key, value);
      },
    },
    entries,
  };
}

function createBrokenStorage(): StorageLike {
  return {
    getItem: () => {
      throw new Error('storage unavailable');
    },
    setItem: () => {
      throw new Error('storage unavailable');
    },
  };
}

describe('readHighScore', () => {
  it('reads the stored value', () => {
    const { storage } = createMapStorage({ [HIGH_SCORE_KEY]: '42' });
    expect(readHighScore(storage)).toBe(42);
  });

  it('returns 0 when nothing is stored', () => {
    const { storage } = createMapStorage();
    expect(readHighScore(storage)).toBe(0);
  });

  it('returns 0 for a malformed value', () => {
    const { storage } = createMapStorage({ [HIGH_SCORE_KEY]: 'abc' });
    expect(readHighScore(storage)).toBe(0);
  });

  it('returns 0 when the storage throws', () => {
    expect(readHighScore(createBrokenStorage())).toBe(0);
  });
});

describe('writeHighScore', () => {
  it('writes the value under the expected key', () => {
    const { storage, entries } = createMapStorage();

    writeHighScore(storage, 5);

    expect(HIGH_SCORE_KEY).toBe('snake.highScore');
    expect(entries.get(HIGH_SCORE_KEY)).toBe('5');
    expect(readHighScore(storage)).toBe(5);
  });

  it('does not overwrite a higher stored score', () => {
    const { storage, entries } = createMapStorage({ [HIGH_SCORE_KEY]: '9' });

    writeHighScore(storage, 4);

    expect(entries.get(HIGH_SCORE_KEY)).toBe('9');
    expect(readHighScore(storage)).toBe(9);
  });

  it('writes a higher score', () => {
    const { storage, entries } = createMapStorage({ [HIGH_SCORE_KEY]: '9' });

    writeHighScore(storage, 12);

    expect(entries.get(HIGH_SCORE_KEY)).toBe('12');
    expect(readHighScore(storage)).toBe(12);
  });

  it('does not throw when the storage fails', () => {
    expect(() => writeHighScore(createBrokenStorage(), 5)).not.toThrow();
  });
});
