type Fetch = typeof globalThis.fetch;

const LOOPBACK = /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\//i;

/**
 * Fails fast when a test tries to reach a real host. Only loopback requests
 * (the local Jev stub) are allowed through.
 */
export function installNoNetworkGuard(): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!LOOPBACK.test(url)) {
      let origin = url;
      try {
        origin = new URL(url).origin;
      } catch {
        // Keep the raw value for a malformed URL.
      }
      throw new Error(`blocked external fetch to ${origin}`);
    }
    return original(input, init);
  }) as Fetch;

  return () => {
    globalThis.fetch = original;
  };
}
