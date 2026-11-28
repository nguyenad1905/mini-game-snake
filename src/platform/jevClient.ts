import { makeAgentDecision } from '../core/agent/agent';
import type { AgentDecision, AgentStateView, TokenUsage } from '../core/agent/types';
import type { DecisionReason, DecisionSource } from '../core/planner/certify';
import type { MoveMetrics } from '../core/planner/heuristic';
import type { Direction } from '../core/types';
import { JEV_SESSION_HEADER } from './session';

const DIRECTIONS: readonly Direction[] = ['up', 'right', 'down', 'left'];
const REASONS: readonly DecisionReason[] = [
  'certified',
  'breaks-cycle',
  'illegal',
  'safe-heuristic',
  'unsafe-heuristic',
  'forced',
  'no-legal',
];
const SOURCES: readonly DecisionSource[] = ['planner', 'jev', 'jev-veto', 'forced'];

/** The browser only ever talks to the same-origin proxy, never to TypeSafe. */
export const JEV_MOVE_PATH = '/api/jev/move';

function toDirection(value: unknown): Direction | null {
  return DIRECTIONS.find((direction) => direction === value) ?? null;
}

function toReason(value: unknown): DecisionReason {
  return REASONS.find((reason) => reason === value) ?? 'illegal';
}

function toSource(value: unknown): DecisionSource {
  return SOURCES.find((source) => source === value) ?? 'jev-veto';
}

function toNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toMetrics(value: unknown): MoveMetrics | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const space = toNumber(record['space']);
  const dist = toNumber(record['dist']);
  if (space === null || dist === null) return null;
  return {
    tailOk: record['tailOk'] === true,
    foodOk: record['foodOk'] === true,
    space,
    dist,
  };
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

  const legal = Array.isArray(payload['legal'])
    ? payload['legal']
        .map((entry) => toDirection(entry))
        .filter((entry): entry is Direction => entry !== null)
    : [];

  return makeAgentDecision(
    {
      action,
      proposed: toDirection(payload['proposed']),
      accepted: payload['accepted'] === true,
      reason: toReason(payload['reason']),
      source: toSource(payload['source']),
      certified: toDirection(payload['certified']),
      legal,
      metrics: toMetrics(payload['metrics']),
    },
    view.tick,
    {
      latencyMs: toNumber(payload['latencyMs']) ?? 0,
      confidence: toNumber(payload['confidence']),
      usage: toUsage(payload['usage']),
    },
  );
}
