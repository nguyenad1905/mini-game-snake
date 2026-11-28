/** One opaque id per game, sent to the proxy as `X-Snake-Session`. */
export const JEV_SESSION_HEADER = 'X-Snake-Session';

/** Creates a fresh id; the browser's crypto API is used when available. */
export function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
