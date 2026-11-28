import { Agent, createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ServerConfig } from '../../server/config.ts';
import { createApiHandler } from '../../server/apiHandler.ts';
import { installNoNetworkGuard } from './noNetwork.ts';

const KEY = 'transport-test-key-not-a-real-secret';
const SESSION_HEADER = 'x-snake-session';

interface Stub {
  readonly server: Server;
  readonly url: string;
  readonly calls: number;
}

function config(
  baseUrl: string,
  overrides: { readonly maxCalls?: number; readonly maxCallsPerIp?: number } = {},
): ServerConfig {
  return {
    apiKey: KEY,
    model: 'jev-latest',
    jevBaseUrl: baseUrl,
    maxCalls: overrides.maxCalls ?? 0,
    maxCallsPerIp: overrides.maxCallsPerIp ?? 0,
    ipIdleResetMs: 600_000,
    timeoutMs: 1000,
    port: 3000,
    host: '127.0.0.1',
  };
}

function alignedState(tick: number) {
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
  answers: { move: { choice: 'right', confidence: 0.8 } },
  model: 'jev-1.14.0',
  usage: { input_tokens: 10, output_tokens: 2 },
};

async function listen(server: Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}

async function startJevStub(): Promise<Stub> {
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(goodAnswer));
    });
  });
  const port = await listen(server);
  return { server, url: `http://127.0.0.1:${port}/v1/systemone`, calls: 0 };
}

async function startApi(cfg: ServerConfig): Promise<{ server: Server; port: number }> {
  const api = createApiHandler(cfg);
  const server = createServer((req, res) => {
    void api(req, res, () => {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'not-found', message: 'not-found' } }));
    });
  });
  return { server, port: await listen(server) };
}

interface SendOptions {
  readonly tick: number;
  readonly sessionId?: string;
  /** Reuse one TCP connection (keep-alive) instead of opening a new one. */
  readonly agent?: Agent;
}

/** Real HTTP through createApiHandler, never a direct proxy.handle() call. */
function send(port: number, options: SendOptions): Promise<number> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Connection: options.agent === undefined ? 'close' : 'keep-alive',
    };
    if (options.sessionId !== undefined) headers[SESSION_HEADER] = options.sessionId;

    const req = httpRequest(
      {
        host: '127.0.0.1',
        port,
        path: '/api/jev/move',
        method: 'POST',
        agent: options.agent ?? false,
        headers,
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      },
    );
    req.on('error', reject);
    req.end(JSON.stringify({ state: alignedState(options.tick) }));
  });
}

async function statuses(
  port: number,
  cases: readonly SendOptions[],
): Promise<number[]> {
  const result: number[] = [];
  for (const entry of cases) result.push(await send(port, entry));
  return result;
}

let restoreFetch: (() => void) | undefined;
beforeAll(() => {
  restoreFetch = installNoNetworkGuard();
});
afterAll(() => {
  restoreFetch?.();
});

describe('G-W1 v1 transport budget (through createApiHandler)', () => {
  it('keeps one game budget across four connections', async () => {
    const jev = await startJevStub();
    const api = await startApi(config(jev.url, { maxCalls: 1, maxCallsPerIp: 10 }));
    try {
      expect(
        await statuses(api.port, [
          { tick: 45, sessionId: 'game-one' },
          { tick: 46, sessionId: 'game-one' },
          { tick: 47, sessionId: 'game-one' },
          { tick: 48, sessionId: 'game-one' },
        ]),
      ).toEqual([200, 429, 429, 429]);
    } finally {
      api.server.close();
      jev.server.close();
    }
  });

  it('gives a new game id a fresh session budget', async () => {
    const jev = await startJevStub();
    const api = await startApi(config(jev.url, { maxCalls: 1, maxCallsPerIp: 10 }));
    try {
      expect(
        await statuses(api.port, [
          { tick: 45, sessionId: 'game-one' },
          { tick: 46, sessionId: 'game-one' },
          { tick: 0, sessionId: 'game-two' },
        ]),
      ).toEqual([200, 429, 200]);
    } finally {
      api.server.close();
      jev.server.close();
    }
  });

  it('blocks a client that rotates ids with the aggregate IP budget', async () => {
    const jev = await startJevStub();
    const api = await startApi(config(jev.url, { maxCalls: 0, maxCallsPerIp: 1 }));
    try {
      // Every id is new, so none of them may reset the IP bucket.
      expect(
        await statuses(api.port, [
          { tick: 0, sessionId: 'first-game' },
          { tick: 0, sessionId: 'second-game' },
          { tick: 0, sessionId: 'third-game' },
        ]),
      ).toEqual([200, 429, 429]);
    } finally {
      api.server.close();
      jev.server.close();
    }
  });

  it('keeps an old game id exhausted after id rotation', async () => {
    const jev = await startJevStub();
    const api = await startApi(config(jev.url, { maxCalls: 1, maxCallsPerIp: 10 }));
    try {
      expect(
        await statuses(api.port, [
          { tick: 45, sessionId: 'old-game' },
          { tick: 0, sessionId: 'other-one' },
          { tick: 0, sessionId: 'other-two' },
          { tick: 46, sessionId: 'old-game' },
        ]),
      ).toEqual([200, 200, 200, 429]);
    } finally {
      api.server.close();
      jev.server.close();
    }
  });

  it('shares DEFAULT_SESSION across missing/malformed headers on any connection', async () => {
    const jev = await startJevStub();
    const api = await startApi(config(jev.url, { maxCalls: 1, maxCallsPerIp: 10 }));
    const keepAlive = new Agent({ keepAlive: true });
    try {
      expect(
        await statuses(api.port, [
          { tick: 45, agent: keepAlive },
          { tick: 46, agent: keepAlive },
        ]),
      ).toEqual([200, 429]);
      // Neither a new connection nor a garbage header may mint a fresh budget.
      expect(await send(api.port, { tick: 45 })).toBe(429);
      expect(await send(api.port, { tick: 45, sessionId: 'bad id!' })).toBe(429);
      expect(await send(api.port, { tick: 45, sessionId: 'a' })).toBe(429);
      // A well-formed id still gets its own per-game budget.
      expect(await send(api.port, { tick: 45, sessionId: 'valid-game' })).toBe(200);
    } finally {
      keepAlive.destroy();
      api.server.close();
      jev.server.close();
    }
  });
});
