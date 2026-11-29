import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GRID_H, GRID_W } from '../../src/core/constants.ts';
import { IP_BUDGET_WINDOW_MS, type ServerConfig } from '../../server/config.ts';
import { JevProxy } from '../../server/jevProxy.ts';
import type { ProxyRequest } from '../../server/jevProxy.ts';
import { installNoNetworkGuard } from './noNetwork.ts';

const KEY = 'unit-test-key-not-a-real-secret';

interface StubState {
  readonly status: number;
  readonly body: unknown;
  readonly delayMs?: number;
}

interface StubRequest {
  readonly authorization: string | null;
  readonly contentType: string | null;
  readonly body: string;
}

interface Stub {
  readonly server: Server;
  readonly url: string;
  readonly state: StubState;
  readonly requests: StubRequest[];
}

/** A local fake of the TypeSafe endpoint: no real network is ever touched. */
async function startStub(state: StubState): Promise<Stub> {
  const requests: StubRequest[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      requests.push({
        authorization: typeof req.headers['authorization'] === 'string' ? req.headers['authorization'] : null,
        contentType: typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : null,
        body: Buffer.concat(chunks).toString('utf8'),
      });
      const respond = (): void => {
        if (res.writableEnded) return;
        res.statusCode = state.status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(state.body));
      };
      if (state.delayMs !== undefined && state.delayMs > 0) setTimeout(respond, state.delayMs);
      else respond();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${address.port}/v1/systemone`, state, requests };
}

function config(
  baseUrl: string,
  overrides: {
    readonly apiKey?: string;
    readonly maxCalls?: number;
    readonly maxCallsPerIp?: number;
    readonly timeoutMs?: number;
  } = {},
): ServerConfig {
  return {
    apiKey: overrides.apiKey ?? KEY,
    model: 'jev-latest',
    jevBaseUrl: baseUrl,
    maxCalls: overrides.maxCalls ?? 0,
    maxCallsPerIp: overrides.maxCallsPerIp ?? 0,
    timeoutMs: overrides.timeoutMs ?? 1000,
    port: 3000,
    host: '127.0.0.1',
  };
}

function alignedState(tick = 45) {
  return {
    snake: [
      { x: 10, y: 10 },
      { x: 9, y: 10 },
      { x: 8, y: 10 },
    ],
    direction: 'right',
    food: { x: 3, y: 7 },
    tick,
    score: 0,
  };
}

const goodAnswer = {
  answers: {
    move: {
      choice: 'right',
      confidence: 0.82,
      probabilities: { up: 0.1, right: 0.82, down: 0.05 },
    },
  },
  model: 'jev-1.14.0',
  usage: { input_tokens: 420, output_tokens: 30 },
};

function post(
  state: unknown,
  overrides: { readonly contentType?: string; readonly bodyText?: string } = {},
): ProxyRequest {
  return {
    method: 'POST',
    url: '/api/jev/move?explain=1',
    contentType: overrides.contentType === undefined ? 'application/json; charset=utf-8' : overrides.contentType,
    bodyText:
      overrides.bodyText === undefined
        ? JSON.stringify({ state, explain: true })
        : overrides.bodyText,
  };
}

function record(body: unknown): Record<string, unknown> {
  return body as Record<string, unknown>;
}

let restoreFetch: (() => void) | undefined;
beforeAll(() => {
  restoreFetch = installNoNetworkGuard();
});
afterAll(() => {
  restoreFetch?.();
});

describe('T6 Jev proxy', () => {
  it('forwards a validated payload and returns Jev choice directly', async () => {
    const stub = await startStub({ status: 200, body: goodAnswer });
    try {
      const response = await new JevProxy(config(stub.url)).handle(post(alignedState()));
      expect(response.status).toBe(200);
      const body = record(response.body);
      expect(body['action']).toBe('right');
      expect(body['proposed']).toBe('right');
      expect(body['accepted']).toBe(true);
      expect(body['reason']).toBe('direct');
      expect(body['source']).toBe('jev');
      expect(body['certified']).toBeNull();
      expect(body['confidence']).toBe(0.82);
      expect(record(body['usage'])['input_tokens']).toBe(420);
      expect(JSON.stringify(body)).not.toContain(KEY);

      expect(stub.requests).toHaveLength(1);
      expect(stub.requests[0]?.authorization).toBe(`Bearer ${KEY}`);
      expect(stub.requests[0]?.contentType).toBe('application/json');

      const payload = record(JSON.parse(stub.requests[0]?.body ?? '{}'));
      expect(payload['model']).toBe('jev-latest');
      const jevState = record(payload['state']);
      expect(jevState['board']).toEqual({ width: GRID_W, height: GRID_H });
      expect(jevState['head']).toEqual({ x: 10, y: 10 });
      expect(jevState['body']).toHaveLength(3);
      expect(jevState['legal_actions']).toContain('right');
      expect(JSON.stringify(jevState['instructions'])).not.toContain('Hamiltonian');
      const move = record(record(payload['questions'])['move']);
      expect(Object.keys(record(move['criteria'])).sort()).toEqual(['down', 'left', 'right', 'up']);
    } finally {
      stub.server.close();
    }
  });

  it('returns an off-cycle proposal verbatim — no certifier and no veto', async () => {
    const offCycleAnswer = {
      answers: {
        move: { choice: 'up', confidence: 0.91, probabilities: { up: 0.7, right: 0.2 } },
      },
      model: 'jev-1.14.0',
      usage: { input_tokens: 512, output_tokens: 37 },
    };
    const stub = await startStub({ status: 200, body: offCycleAnswer });
    try {
      const response = await new JevProxy(config(stub.url)).handle(post(alignedState()));
      expect(response.status).toBe(200);
      const body = record(response.body);
      expect(body['proposed']).toBe('up');
      expect(body['action']).toBe('up');
      expect(body['accepted']).toBe(true);
      expect(body['source']).toBe('jev');
      expect(body['reason']).toBe('direct');
      expect(body['certified']).toBeNull();
    } finally {
      stub.server.close();
    }
  });

  it('returns a reversing choice verbatim; the game engine resolves it', async () => {
    const reverseAnswer = {
      answers: { move: { choice: 'left', confidence: 0.5 } },
      model: 'jev-1.14.0',
      usage: { input_tokens: 10, output_tokens: 2 },
    };
    const stub = await startStub({ status: 200, body: reverseAnswer });
    try {
      const response = await new JevProxy(config(stub.url)).handle(post(alignedState()));
      expect(response.status).toBe(200);
      expect(record(response.body)['action']).toBe('left');
      expect(record(response.body)['accepted']).toBe(true);
      expect(record(response.body)['reason']).toBe('direct');
    } finally {
      stub.server.close();
    }
  });

  it('reports status without leaking the key', async () => {
    const proxy = new JevProxy(config('http://127.0.0.1:1/v1/systemone'));
    const response = await proxy.handle({ method: 'GET', url: '/api/status', contentType: null, bodyText: '' });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ jevConfigured: true, model: 'jev-latest', maxCalls: 0 });
    expect(JSON.stringify(response.body)).not.toContain(KEY);
  });

  it('rejects a wrong content type, an oversized body and malformed JSON', async () => {
    const stub = await startStub({ status: 200, body: goodAnswer });
    try {
      const proxy = new JevProxy(config(stub.url));
      expect((await proxy.handle(post(alignedState(), { contentType: 'text/plain' }))).status).toBe(415);
      expect((await proxy.handle(post(alignedState(), { bodyText: 'x'.repeat(16 * 1024) }))).status).toBe(413);
      expect((await proxy.handle(post(alignedState(), { bodyText: '{oops' }))).status).toBe(400);
      expect(stub.requests).toHaveLength(0);
    } finally {
      stub.server.close();
    }
  });

  it('rejects inconsistent states before contacting Jev', async () => {
    const stub = await startStub({ status: 200, body: goodAnswer });
    try {
      const proxy = new JevProxy(config(stub.url));
      const duplicate = alignedState();
      duplicate.snake = [
        { x: 10, y: 10 },
        { x: 10, y: 10 },
        { x: 8, y: 10 },
      ];
      expect((await proxy.handle(post(duplicate))).status).toBe(400);

      const wrongScore = alignedState();
      wrongScore.score = 7;
      expect((await proxy.handle(post(wrongScore))).status).toBe(400);

      const foodOnSnake = alignedState();
      foodOnSnake.food = { x: 9, y: 10 };
      expect((await proxy.handle(post(foodOnSnake))).status).toBe(400);

      expect(stub.requests).toHaveLength(0);
    } finally {
      stub.server.close();
    }
  });

  it('returns 422 when the snake has no legal move', async () => {
    const stub = await startStub({ status: 200, body: goodAnswer });
    try {
      const boxed = {
        snake: [
          { x: 10, y: 10 },
          { x: 10, y: 9 },
          { x: 11, y: 9 },
          { x: 11, y: 10 },
          { x: 10, y: 11 },
          { x: 9, y: 11 },
          { x: 9, y: 10 },
          { x: 8, y: 10 },
        ],
        direction: 'down',
        food: { x: 1, y: 1 },
        tick: 1,
        score: 5,
      };
      const response = await new JevProxy(config(stub.url)).handle(post(boxed));
      expect(response.status).toBe(422);
      expect(stub.requests).toHaveLength(0);
    } finally {
      stub.server.close();
    }
  });

  it('returns 503 without a key and never forwards the request', async () => {
    const stub = await startStub({ status: 200, body: goodAnswer });
    try {
      const response = await new JevProxy(config(stub.url, { apiKey: '' })).handle(post(alignedState()));
      expect(response.status).toBe(503);
      expect(JSON.stringify(response.body)).not.toContain(KEY);
      expect(stub.requests).toHaveLength(0);
    } finally {
      stub.server.close();
    }
  });

  it('enforces the per-game budget with 429 after maxCalls', async () => {
    const stub = await startStub({ status: 200, body: goodAnswer });
    try {
      const proxy = new JevProxy(config(stub.url, { maxCalls: 1 }));
      expect((await proxy.handle(post(alignedState()))).status).toBe(200);
      const limited = await proxy.handle(post(alignedState(46)));
      expect(limited.status).toBe(429);
      expect(record(record(limited.body)['error'])['code']).toBe('budget-exceeded');
      expect(stub.requests).toHaveLength(1);

      // Only an explicit server-side reset grants a fresh budget.
      proxy.resetBudget();
      expect((await proxy.handle(post(alignedState(0)))).status).toBe(200);
      expect(stub.requests).toHaveLength(2);
    } finally {
      stub.server.close();
    }
  });

  it('does not let a client reset the budget by sending tick=0 (G-W1)', async () => {
    const stub = await startStub({ status: 200, body: goodAnswer });
    try {
      const proxy = new JevProxy(config(stub.url, { maxCalls: 1 }));
      expect((await proxy.handle(post(alignedState(0)))).status).toBe(200);
      const bypass = await proxy.handle(post(alignedState(0)));
      expect(bypass.status).toBe(429);
      expect(record(record(bypass.body)['error'])['code']).toBe('budget-exceeded');
      expect(stub.requests).toHaveLength(1);

      // A different server-assigned session has its own budget.
      const other = await proxy.handle({ ...post(alignedState(0)), sessionId: 'tab-2' });
      expect(other.status).toBe(200);
      expect(stub.requests).toHaveLength(2);
    } finally {
      stub.server.close();
    }
  });

  it('maps Jev failures to 502 and a timeout to 504', async () => {
    const failing = await startStub({ status: 500, body: { error: 'boom' } });
    try {
      const response = await new JevProxy(config(failing.url)).handle(post(alignedState()));
      expect(response.status).toBe(502);
    } finally {
      failing.server.close();
    }

    const invalid = await startStub({ status: 200, body: { answers: { move: { choice: 'diagonal' } } } });
    try {
      const response = await new JevProxy(config(invalid.url)).handle(post(alignedState()));
      expect(response.status).toBe(502);
    } finally {
      invalid.server.close();
    }

    const slow = await startStub({ status: 200, body: goodAnswer, delayMs: 80 });
    try {
      const response = await new JevProxy(config(slow.url, { timeoutMs: 10 })).handle(post(alignedState()));
      expect(response.status).toBe(504);
    } finally {
      slow.server.close();
    }
  });

  it('falls back with 502 instead of calling a real external host', async () => {
    const proxy = new JevProxy(config('https://api.typesafe.ai/v1/systemone'));
    const response = await proxy.handle(post(alignedState()));
    expect(response.status).toBe(502);
  });
});

describe('G-W1 v1 aggregate IP budget (fixed 60s window)', () => {
  const request = (sessionId: string, tick: number) => ({
    ...post(alignedState(tick)),
    sessionId,
    clientIp: '203.0.113.7',
  });

  it('a brand-new id never resets the IP bucket', async () => {
    const stub = await startStub({ status: 200, body: goodAnswer });
    try {
      const proxy = new JevProxy(config(stub.url, { maxCallsPerIp: 1 }));
      expect((await proxy.handle(request('game-a', 0))).status).toBe(200);
      // Rotating to an unseen id must not buy a fresh IP budget (option B hole).
      expect((await proxy.handle(request('game-b', 0))).status).toBe(429);
      expect(stub.requests).toHaveLength(1);
    } finally {
      stub.server.close();
    }
  });

  it('a rejected tick 1 -> tick 0 never refills an exhausted IP bucket', async () => {
    const stub = await startStub({ status: 200, body: goodAnswer });
    try {
      const proxy = new JevProxy(config(stub.url, { maxCalls: 1, maxCallsPerIp: 2 }));
      expect((await proxy.handle(request('s-aaaaaa', 0))).status).toBe(200);
      expect((await proxy.handle(request('s-bbbbbb', 0))).status).toBe(200);
      expect((await proxy.handle(request('s-cccccc', 0))).status).toBe(429);
      // Even a session that did reach tick 1 may not reset the bucket with tick 0.
      expect((await proxy.handle(request('s-aaaaaa', 1))).status).toBe(429);
      expect((await proxy.handle(request('s-aaaaaa', 0))).status).toBe(429);
      expect((await proxy.handle(request('s-cccccc', 0))).status).toBe(429);
      expect((await proxy.handle(request('s-dddddd', 0))).status).toBe(429);
      expect(stub.requests).toHaveLength(2);
    } finally {
      stub.server.close();
    }
  });

  it('the window is fixed: traffic does not slide it, and it resets at 60s', async () => {
    const stub = await startStub({ status: 200, body: goodAnswer });
    try {
      let now = 0;
      const proxy = new JevProxy(config(stub.url, { maxCallsPerIp: 1 }), { now: () => now });
      expect((await proxy.handle(request('game-a', 1))).status).toBe(200);
      now = IP_BUDGET_WINDOW_MS - 1;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        expect((await proxy.handle(request('game-b', 1))).status).toBe(429);
      }
      // The rejected traffic above must not push the window start forward.
      now = IP_BUDGET_WINDOW_MS;
      expect((await proxy.handle(request('game-a', 2))).status).toBe(200);
      expect(stub.requests).toHaveLength(2);
    } finally {
      stub.server.close();
    }
  });
});
