import { describe, expect, it } from 'vitest';
import type { AgentSnapshot } from '../../src/testBridge';
import { createAgentPanel } from '../../src/ui/agentPanel';

interface FakeElement {
  textContent: string;
  readonly attrs: Record<string, string>;
  setAttribute(name: string, value: string): void;
}

function fakeRoot(): { root: HTMLElement; elements: Map<string, FakeElement> } {
  const elements = new Map<string, FakeElement>();
  for (const testid of [
    'agent-mode',
    'agent-decision',
    'agent-reason',
    'agent-latency',
    'agent-detail',
    'agent-sent',
  ]) {
    elements.set(testid, { textContent: '', attrs: {}, setAttribute(name, value) { this.attrs[name] = value; } });
  }
  const root = {
    querySelector(selector: string): FakeElement | null {
      const match = /^\[data-testid="(.+)"\]$/.exec(selector);
      return match === null ? null : elements.get(match[1]) ?? null;
    },
  } as unknown as HTMLElement;
  return { root, elements };
}

function snapshot(
  mode: 'human' | 'jev',
  sent: AgentSnapshot['lastDecision'],
  stats?: AgentSnapshot['stats'],
): AgentSnapshot {
  return {
    mode,
    running: true,
    lastDecision: sent,
    stats: stats ?? { ticks: 2, jevCalls: 1, errors: 0, budgetExhausted: 0, totalLatencyMs: 12 },
  };
}

const decision = {
  action: 'up' as const,
  proposed: 'up' as const,
  accepted: true as const,
  reason: 'direct' as const,
  source: 'jev' as const,
  latencyMs: 12,
  confidence: 0.7,
  usage: { input_tokens: 10, output_tokens: 2 },
  stateTick: 45,
  sentState: {
    tick: 45,
    head: { x: 10, y: 10 },
    direction: 'right' as const,
    food: { x: 3, y: 7 },
    length: 2,
    legal: ['up' as const, 'right' as const],
  },
};

describe('agent panel — sent state', () => {
  it('renders a placeholder when there is no decision', () => {
    const { root, elements } = fakeRoot();
    createAgentPanel(root).update(snapshot('human', null));
    expect(elements.get('agent-sent')?.textContent).toBe('Sent: -');
    expect(elements.get('agent-mode')?.textContent).toBe('human');
  });

  it('keeps calls and errors visible even with no decision', () => {
    const { root, elements } = fakeRoot();
    createAgentPanel(root).update(snapshot('jev', null, {
      ticks: 4,
      jevCalls: 2,
      errors: 2,
      budgetExhausted: 0,
      totalLatencyMs: 30,
    }));
    expect(elements.get('agent-detail')?.textContent).toBe(
      'No decision yet | calls=2 budget=0 errors=2',
    );
  });

  it('renders the exact snapshot sent to the proxy', () => {
    const { root, elements } = fakeRoot();
    createAgentPanel(root).update(snapshot('jev', decision));
    expect(elements.get('agent-sent')?.textContent).toBe(
      'Sent (tick=45): head=(10,10) dir=right food=(3,7) len=2 legal=[up,right]',
    );
    expect(elements.get('agent-mode')?.textContent).toBe('jev');
  });

  it('prints none for a missing head or food', () => {
    const { root, elements } = fakeRoot();
    createAgentPanel(root).update(
      snapshot('jev', {
        ...decision,
        sentState: { ...decision.sentState, head: null, food: null, legal: [] },
      }),
    );
    expect(elements.get('agent-sent')?.textContent).toBe(
      'Sent (tick=45): head=none dir=right food=none len=2 legal=[]',
    );
  });
});
