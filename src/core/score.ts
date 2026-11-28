import { HIGH_SCORE_KEY } from './constants';
import type { StorageLike } from './types';

/**
 * Reads the persisted high score.
 * Missing, malformed or unreadable values resolve to 0 and never throw.
 */
export function readHighScore(storage: StorageLike): number {
  try {
    const raw = storage.getItem(HIGH_SCORE_KEY);
    if (raw === null) return 0;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return parsed;
  } catch {
    return 0;
  }
}

/**
 * Persists the high score, but only when it beats the stored value.
 * Storage failures are swallowed so the game keeps running.
 */
export function writeHighScore(storage: StorageLike, value: number): void {
  try {
    if (!Number.isFinite(value)) return;
    if (value <= readHighScore(storage)) return;
    storage.setItem(HIGH_SCORE_KEY, String(value));
  } catch {
    // Ignore persistence failures.
  }
}
