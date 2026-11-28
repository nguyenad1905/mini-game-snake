import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentStateView } from '../../src/core/agent/types';
import { JEV_MOVE_PATH, fetchJevDecision } from '../../src/platform/jevClient';
import { JEV_SESSION_HEADER } from '../../src/platform/session';

const view: AgentStateView = {
  snake: [
    { x: 10, y: 10 },
    { x: 9, y: 10 },
  ],
  direction: 'right',
  food: { x: 3, y: 7 },
  tick: 45,
  score: 0,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('jevClient', () => {
  it('sends the per-game session header on every move request', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        seen.push({ url, init });
        return new Response(
          JSON.stringify({
            action: 'right',
            proposed: 'right',
            accepted: true,
            reason: 'certified',
            source: 'jev',
            certified: 'right',
            legal: ['right', 'down'],
            metrics: { tailOk: true, foodOk: true, space: 100, dist: 0 },
            latencyMs: 1,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const decision = await fetchJevDecision(view, 'session-123');
    expect(decision.action).toBe('right');
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(JEV_MOVE_PATH);
    const headers = new Headers(seen[0]?.init.headers);
    expect(headers.get(JEV_SESSION_HEADER)).toBe('session-123');
    expect(headers.get('Content-Type')).toBe('application/json');
  });
});
