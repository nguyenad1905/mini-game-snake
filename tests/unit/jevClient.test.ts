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
  it('sends the per-game session header and reads a direct decision', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        seen.push({ url, init });
        return new Response(
          JSON.stringify({
            action: 'up',
            proposed: 'up',
            accepted: true,
            reason: 'direct',
            source: 'jev',
            latencyMs: 12,
            confidence: 0.7,
            usage: { input_tokens: 10, output_tokens: 2 },
            legal: ['up', 'right', 'bogus'],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const decision = await fetchJevDecision(view, 'session-123');
    expect(decision).toMatchObject({
      action: 'up',
      proposed: 'up',
      accepted: true,
      reason: 'direct',
      source: 'jev',
      latencyMs: 12,
      stateTick: 45,
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(JEV_MOVE_PATH);
    const headers = new Headers(seen[0]?.init.headers);
    expect(headers.get(JEV_SESSION_HEADER)).toBe('session-123');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(seen[0]?.init.body))).toEqual({ state: view });
    expect(decision.sentState).toEqual({
      tick: 45,
      head: { x: 10, y: 10 },
      direction: 'right',
      food: { x: 3, y: 7 },
      length: 2,
      legal: ['up', 'right'],
    });
  });

  it('uses an empty legal list when the response omits it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ action: 'right' }), { status: 200 })),
    );
    const decision = await fetchJevDecision(view, 'session-123');
    expect(decision.sentState?.legal).toEqual([]);
  });

  it('throws on a non-OK proxy response so the caller can count an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 429 })),
    );
    await expect(fetchJevDecision(view, 'session-123')).rejects.toThrow(/429/);
  });
});
