import { DEFAULT_TICK_MS, MAX_TICK_MS, MIN_TICK_MS } from '../core/constants';
import type { AgentMode, JevMode } from '../core/agent/types';

/** Default per-game Jev call budget, approved by the owner. */
export const DEFAULT_MAX_CALLS = 500;

/**
 * Reads the tick interval from a query string such as "?tickMs=250".
 *
 * A valid value (a number greater than zero) is clamped to
 * [MIN_TICK_MS, MAX_TICK_MS]. Missing or invalid values fall back to
 * DEFAULT_TICK_MS. The function is pure: it never touches the DOM.
 */
export function parseTickMs(search: string): number {
  const params = new URLSearchParams(search);
  const raw = params.get('tickMs');
  if (raw === null) return DEFAULT_TICK_MS;

  const trimmed = raw.trim();
  if (trimmed === '') return DEFAULT_TICK_MS;

  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0) return DEFAULT_TICK_MS;

  return Math.min(MAX_TICK_MS, Math.max(MIN_TICK_MS, value));
}

/** `?mode=human|planner|jev`, defaulting to the Phase 1 keyboard mode. */
export function parseMode(search: string): AgentMode {
  const value = new URLSearchParams(search).get('mode');
  return value === 'planner' || value === 'jev' ? value : 'human';
}

/** `?jev=auto|force|safe`, defaulting to the free certified-first mode. */
export function parseJevMode(search: string): JevMode {
  const value = new URLSearchParams(search).get('jev');
  return value === 'force' || value === 'safe' ? value : 'auto';
}

/** `?maxCalls=<integer>`, defaulting to DEFAULT_MAX_CALLS; 0 means unlimited. */
export function parseMaxCalls(search: string): number {
  const raw = new URLSearchParams(search).get('maxCalls');
  if (raw === null) return DEFAULT_MAX_CALLS;
  const value = Number(raw.trim());
  if (!Number.isInteger(value) || value < 0) return DEFAULT_MAX_CALLS;
  return value;
}
