/**
 * Reads `?seed=<uint32>` from a query string.
 *
 * Returns null when the parameter is missing or invalid, so the caller keeps
 * the Phase 1 default random source. The function is pure: no DOM access.
 */
export function parseSeed(search: string): number | null {
  const raw = new URLSearchParams(search).get('seed');
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) return null;
  return value >>> 0;
}
