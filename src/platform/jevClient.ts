import type { AgentDecision, AgentStateView, SentStateView, TokenUsage } from '../core/agent/types';
import type { Direction } from '../core/types';
import { JEV_SESSION_HEADER } from './session';

const DIRECTIONS: readonly Direction[] = ['up', 'right', 'down', 'left'];

/** The browser only ever talks to the same-origin proxy, never to TypeSafe. */
export const JEV_MOVE_PATH = '/api/jev/move';

function toDirection(value: unknown): Direction | null {
  return DIRECTIONS.find((direction) => direction === value) ?? null;
}

function toNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toLegal(value: unknown): readonly Direction[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => toDirection(entry))
    .filter((entry): entry is Direction => entry !== null);
}

function toUsage(value: unknown): TokenUsage | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const input = toNumber(record['input_tokens']);
  const output = toNumber(record['output_tokens']);
  if (input === null || output === null) return null;
  return { input_tokens: input, output_tokens: output };
}

/** Requests one decision through the local proxy; never handles a key. */
export async function fetchJevDecision(
  view: AgentStateView,
  sessionId: string,
): Promise<AgentDecision> {
  const response = await fetch(JEV_MOVE_PATH, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [JEV_SESSION_HEADER]: sessionId,
    },
    body: JSON.stringify({ state: view }),
  });
  if (!response.ok) throw new Error(`jev proxy returned ${response.status}`);

  const payload = (await response.json()) as Record<string, unknown>;
  const action = toDirection(payload['action']);
  if (action === null) throw new Error('jev proxy returned an invalid action');

  const sentState: SentStateView = {
    tick: view.tick,
    head: view.snake[0] ?? null,
    direction: view.direction,
    food: view.food,
    length: view.snake.length,
    legal: toLegal(payload['legal']),
  };

  return {
    action,
    proposed: action,
    accepted: true,
    reason: 'direct',
    source: 'jev',
    latencyMs: toNumber(payload['latencyMs']) ?? 0,
    confidence: toNumber(payload['confidence']),
    usage: toUsage(payload['usage']),
    stateTick: view.tick,
    sentState,
  };
}
