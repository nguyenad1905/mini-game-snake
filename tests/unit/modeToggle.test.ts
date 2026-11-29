import { describe, expect, it } from 'vitest';
import { nextAgentMode, toggleModeState } from '../../src/core/agent/agent';
import type { AgentDecision } from '../../src/core/agent/types';
import { createGame, start, step } from '../../src/core/engine';
import { createHud } from '../../src/ui/hud';

interface FakeElement {
  textContent: string;
  hidden: boolean;
  readonly attrs: Record<string, string>;
  readonly listeners: Record<string, Array<() => void>>;
  addEventListener(type: string, handler: () => void): void;
  setAttribute(name: string, value: string): void;
  click(): void;
}

function fakeElement(): FakeElement {
  const attrs: Record<string, string> = {};
  const listeners: Record<string, Array<() => void>> = {};
  return {
    textContent: '',
    hidden: false,
    attrs,
    listeners,
    addEventListener(type, handler) {
      (listeners[type] ??= []).push(handler);
    },
    setAttribute(name, value) {
      attrs[name] = value;
    },
    click() {
      for (const handler of listeners['click'] ?? []) handler();
    },
  };
}

/** Minimal HUD root; no jsdom or extra dependency is needed. */
function fakeRoot(): { root: HTMLElement; elements: Map<string, FakeElement> } {
  const elements = new Map<string, FakeElement>();
  for (const testid of [
    'start-btn',
    'pause-btn',
    'restart-btn',
    'mode-toggle-btn',
    'score',
    'high-score',
    'game-status',
  ]) {
    elements.set(testid, fakeElement());
  }
  const root = {
    querySelector(selector: string): FakeElement | null {
      const match = /^\[data-testid="(.+)"\]$/.exec(selector);
      return match === null ? null : elements.get(match[1]) ?? null;
    },
  } as unknown as HTMLElement;
  return { root, elements };
}

describe('human / jev mode toggle', () => {
  it('flips between the only two modes', () => {
    expect(nextAgentMode('human')).toBe('jev');
    expect(nextAgentMode('jev')).toBe('human');
  });

  it('updates label, aria-pressed and data-mode, and fires the click handler', () => {
    const { root, elements } = fakeRoot();
    const hud = createHud(root);
    let clicks = 0;
    hud.onModeToggle(() => {
      clicks += 1;
    });
    const button = elements.get('mode-toggle-btn');
    expect(button).toBeDefined();

    hud.setMode('human');
    expect(button?.textContent).toBe('Mode: Human');
    expect(button?.attrs['aria-pressed']).toBe('false');
    expect(button?.attrs['data-mode']).toBe('human');

    hud.setMode('jev');
    expect(button?.textContent).toBe('Mode: Jev');
    expect(button?.attrs['aria-pressed']).toBe('true');
    expect(button?.attrs['data-mode']).toBe('jev');

    button?.click();
    expect(clicks).toBe(1);
  });

  it('invalidates the pending request without touching the running game', () => {
    const state = createGame();
    start(state);
    step(state);
    const before = JSON.stringify({
      snake: state.snake,
      tick: state.tick,
      score: state.score,
      direction: state.direction,
      status: state.status,
    });
    const pending: AgentDecision = {
      action: 'up',
      proposed: 'up',
      accepted: true,
      reason: 'direct',
      source: 'jev',
      latencyMs: 10,
      confidence: null,
      usage: null,
      stateTick: state.tick,
    };

    const toggled = toggleModeState({ mode: 'jev', generation: 3, readyDecision: pending });
    expect(toggled).toEqual({ mode: 'human', generation: 4, readyDecision: null });
    expect(
      JSON.stringify({
        snake: state.snake,
        tick: state.tick,
        score: state.score,
        direction: state.direction,
        status: state.status,
      }),
    ).toBe(before);

    // Restart uses the toggled mode, keeping the restarted loop consistent.
    const restartedMode = nextAgentMode(toggled.mode);
    expect(restartedMode).toBe('jev');
  });
});
