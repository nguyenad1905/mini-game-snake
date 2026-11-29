import { DEFAULT_JEV_TICK_MS, DEFAULT_TICK_MS, MAX_TICK_MS, MIN_TICK_MS } from '../core/constants';
import type { AgentMode } from '../core/agent/types';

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

/** True only when the URL carries a usable explicit ?tickMs override. */
export function hasExplicitTickMs(search: string): boolean {
  const raw = new URLSearchParams(search).get('tickMs');
  if (raw === null || raw.trim() === '') return false;
  const value = Number(raw.trim());
  return Number.isFinite(value) && value > 0;
}

/**
 * Tick interval for the current mode. An explicit ?tickMs always wins;
 * otherwise human keeps 150 ms and Jev defaults to 500 ms.
 */
export function tickMsForMode(search: string, mode: AgentMode): number {
  return hasExplicitTickMs(search) ? parseTickMs(search) : mode === 'jev' ? DEFAULT_JEV_TICK_MS : DEFAULT_TICK_MS;
}

/** Only two modes remain: keyboard play and direct Jev play. */
export function parseMode(search: string): AgentMode {
  return new URLSearchParams(search).get('mode') === 'jev' ? 'jev' : 'human';
}

/** `?maxCalls=<integer>`, defaulting to DEFAULT_MAX_CALLS; 0 means unlimited. */
export function parseMaxCalls(search: string): number {
  const raw = new URLSearchParams(search).get('maxCalls');
  if (raw === null) return DEFAULT_MAX_CALLS;
  const value = Number(raw.trim());
  if (!Number.isInteger(value) || value < 0) return DEFAULT_MAX_CALLS;
  return value;
}
