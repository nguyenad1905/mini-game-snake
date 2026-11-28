import { GRID_H, GRID_W } from '../src/core/constants.ts';
import type { TokenUsage } from '../src/core/agent/types.ts';
import type { Decision } from '../src/core/planner/certify.ts';
import { certifyDecision } from '../src/core/planner/certify.ts';
import { DIRECTION_ORDER, legalMoves } from '../src/core/planner/legal.ts';
import type { Direction } from '../src/core/types.ts';
import type { ServerConfig } from './config.ts';
import type { ValidState } from './stateValidator.ts';
import { validateState } from './stateValidator.ts';

/** What every transport hands to the shared proxy core. */
export interface ProxyRequest {
  readonly method: string;
  readonly url: string;
  readonly contentType: string | null;
  readonly bodyText: string;
  /** Server-assigned session key; never taken from the request body. */
  readonly sessionId?: string;
  /** Client IP from the socket; the key for the aggregate budget. */
  readonly clientIp?: string;
}

export const DEFAULT_SESSION = 'default';
const DEFAULT_IP = 'unknown';

/** Aggregate budget for one client IP, across all of its session ids. */
interface IpBucket {
  calls: number;
  lastSeenAt: number;
  /** Last tick seen per session id; used to detect a genuine new game. */
  readonly sessions: Map<string, number>;
}

/** What every transport writes back to the browser. */
export interface ProxyResponse {
  readonly status: number;
  readonly body: unknown;
}

export interface ProxyOptions {
  /** Injectable for tests; always points at the configured base URL. */
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly now?: () => number;
}

interface JevAnswer {
  readonly choice: Direction;
  readonly confidence: number | null;
  readonly probabilities: Record<string, unknown> | null;
  readonly model: string | null;
  readonly usage: TokenUsage | null;
}

const MAX_PAYLOAD_BYTES = 15 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textBytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function usageOf(value: unknown): TokenUsage | null {
  if (!isRecord(value)) return null;
  const input = numberOrNull(value['input_tokens']);
  const output = numberOrNull(value['output_tokens']);
  return input === null || output === null ? null : { input_tokens: input, output_tokens: output };
}

/** The browser sends lowercase directions; a different choice is a bad answer. */
function parseAnswer(data: unknown, legal: readonly Direction[]): JevAnswer | null {
  if (!isRecord(data) || !isRecord(data['answers'])) return null;
  const move = data['answers']['move'] ?? Object.values(data['answers'])[0];
  if (!isRecord(move)) return null;
  const choice = move['choice'];
  if (typeof choice !== 'string' || !legal.some((option) => option === choice)) return null;

  const probabilities = move['probabilities'];
  return {
    choice: choice as Direction,
    confidence: numberOrNull(move['confidence']),
    probabilities: isRecord(probabilities) ? probabilities : null,
    model: typeof data['model'] === 'string' ? data['model'] : null,
    usage: usageOf(data['usage']),
  };
}

/** Builds the TypeSafe `choice` payload; directions stay lowercase. */
export function buildJevPayload(state: ValidState, legal: readonly Direction[], model: string): unknown {
  const criteria: Record<string, string> = {};
  for (const direction of DIRECTION_ORDER) {
    criteria[direction] =
      `Move snake head ${direction}. Avoid collisions and future traps; prefer reachable food and preserve free space.`;
  }
  return {
    model,
    state: {
      board: { width: GRID_W, height: GRID_H },
      head: state.snake[0],
      body: state.snake,
      food: state.food,
      score: state.score,
      tick: state.tick,
      legal_actions: legal,
      instructions:
        'The snake has left its safe Hamiltonian cycle. Choose exactly one legal move that restores safety: keep the body able to reach its tail, keep free space connected, and do not seal off the food. The body includes the head at index zero. You cannot reverse into the body.',
    },
    questions: {
      move: {
        type: 'choice',
        instructions: 'Choose exactly one safe legal action to maximize long-term survival and eventually fill the board.',
        criteria,
      },
    },
  };
}

function failure(status: number, code: string): ProxyResponse {
  return { status, body: { error: { code, message: code } } };
}

function routeOf(url: string): string {
  return url.split('?')[0] ?? '/';
}

/**
 * One core proxy module shared by the Vite plugin and the Node server.
 * The key is read from config, sent only to Jev, and never logged or returned.
 */
export class JevProxy {
  private readonly budgets = new Map<string, number>();
  private readonly ipBudgets = new Map<string, IpBucket>();
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly now: () => number;

  constructor(
    readonly config: ServerConfig,
    options: ProxyOptions = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.now = options.now ?? Date.now;
  }

  /** Server-side reset for a new session; never driven by request fields. */
  resetBudget(sessionId: string = DEFAULT_SESSION): void {
    this.budgets.delete(sessionId);
  }

  status(): ProxyResponse {
    return {
      status: 200,
      body: {
        jevConfigured: this.config.apiKey !== '',
        model: this.config.model,
        maxCalls: this.config.maxCalls,
      },
    };
  }

  async handle(request: ProxyRequest): Promise<ProxyResponse> {
    const route = routeOf(request.url);

    if (route === '/api/status') {
      return request.method === 'GET' ? this.status() : failure(405, 'method-not-allowed');
    }
    if (route !== '/api/jev/move') return failure(404, 'not-found');
    if (request.method !== 'POST') return failure(405, 'method-not-allowed');

    const mediaType = (request.contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
    if (mediaType !== 'application/json') return failure(415, 'unsupported-media-type');
    if (textBytes(request.bodyText) > MAX_PAYLOAD_BYTES) return failure(413, 'payload-too-large');

    let parsed: unknown;
    try {
      parsed = JSON.parse(request.bodyText);
    } catch {
      return failure(400, 'invalid-json');
    }
    if (!isRecord(parsed)) return failure(400, 'invalid-request');

    const state = validateState(parsed['state']);
    if (state === null) return failure(400, 'invalid-state');
    if (this.config.apiKey === '') return failure(503, 'jev-not-configured');

    // Two independent layers: a per-game session budget and an aggregate
    // per-IP total. The session id only identifies a budget; it grants no
    // authority, and `tick: 0` alone can never buy more calls.
    const session = request.sessionId ?? DEFAULT_SESSION;
    const ip = request.clientIp ?? DEFAULT_IP;
    const now = this.now();
    let bucket = this.ipBudgets.get(ip);
    if (bucket === undefined || now - bucket.lastSeenAt >= this.config.ipIdleResetMs) {
      bucket = { calls: 0, lastSeenAt: now, sessions: new Map() };
      this.ipBudgets.set(ip, bucket);
    }
    bucket.lastSeenAt = now;

    // Only an ALREADY-SEEN session that has passed tick 0 may start a new
    // game. A brand-new id must never reset the IP bucket (the option B hole).
    const lastTick = bucket.sessions.get(session);
    if (lastTick !== undefined && lastTick > 0 && state.tick === 0) {
      bucket.calls = 0;
    }
    bucket.sessions.set(session, state.tick);

    const used = this.budgets.get(session) ?? 0;
    if (this.config.maxCalls > 0 && used >= this.config.maxCalls) {
      return failure(429, 'budget-exceeded');
    }
    if (this.config.maxCallsPerIp > 0 && bucket.calls >= this.config.maxCallsPerIp) {
      return failure(429, 'budget-exceeded');
    }

    const legal = legalMoves(state);
    if (legal.length === 0) return failure(422, 'no-legal-move');
    this.budgets.set(session, used + 1);
    bucket.calls += 1;

    const payload = buildJevPayload(state, legal, this.config.model);
    const serialized = JSON.stringify(payload);
    if (textBytes(serialized) > MAX_PAYLOAD_BYTES) return failure(413, 'payload-too-large');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    const started = this.now();
    let response: Response;
    try {
      response = await this.fetchImpl(this.config.jevBaseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: serialized,
        signal: controller.signal,
      });
    } catch {
      return failure(controller.signal.aborted ? 504 : 502, controller.signal.aborted ? 'jev-timeout' : 'jev-unavailable');
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) return failure(502, 'jev-request-failed');
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      return failure(502, 'jev-invalid-json');
    }
    const answer = parseAnswer(data, legal);
    if (answer === null) return failure(502, 'jev-invalid-choice');

    // The planner always has the last word: even a perfectly legal proposal
    // is certified again here before it is sent to the browser.
    const decision: Decision = certifyDecision(state, answer.choice);
    return {
      status: 200,
      body: {
        ...decision,
        latencyMs: Math.max(0, this.now() - started),
        confidence: answer.confidence,
        probabilities: answer.probabilities,
        model: answer.model,
        usage: answer.usage,
      },
    };
  }
}

export type { JevAnswer };
