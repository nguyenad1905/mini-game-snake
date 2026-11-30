import type { Direction } from '../core/types';
import type { AgentSnapshot } from '../testBridge';
import { createAgentPanel } from './agentPanel';

export type AgentPhase = 'idle' | 'thinking' | 'ready';

const LOG_CAP = 50;

export interface AgentTheater {
  /** Reflects snapshot, flight state, and tick log into the theater DOM. */
  update(snapshot: AgentSnapshot, options: { inFlight: boolean }): void;
}

/**
 * Formats one row in the visual tick log (pure, testable).
 */
export function formatTickLogRow(tick: number, action: Direction, latencyMs: number): string {
  return `tick ${tick} · ${action.toUpperCase()} · ${Math.round(latencyMs)}ms`;
}

/** Resolves agent phase from Jev in-flight state and last decision. */
export function resolveAgentPhase(inFlight: boolean, snapshot: AgentSnapshot): AgentPhase {
  if (inFlight) return 'thinking';
  if (snapshot.lastDecision !== null) return 'ready';
  return 'idle';
}

/** Updates theater chrome plus the existing agent-panel test hooks. */
export function createAgentTheater(root: Document | HTMLElement): AgentTheater {
  const panel = createAgentPanel(root);
  const theater = root.querySelector<HTMLElement>('.agent-theater');
  const phaseLabel = root.querySelector<HTMLElement>('.agent-theater__phase-label');
  const logList = root.querySelector<HTMLElement>('.agent-tick-log__list');
  let lastLogKey = '';

  const phaseLabels: Record<AgentPhase, string> = {
    idle: 'IDLE',
    thinking: 'THINKING',
    ready: 'READY',
  };

  return {
    update(snapshot: AgentSnapshot, options: { inFlight: boolean }): void {
      panel.update(snapshot);

      const phase = resolveAgentPhase(options.inFlight, snapshot);
      theater?.setAttribute('data-agent-phase', phase);
      if (phaseLabel) phaseLabel.textContent = phaseLabels[phase];

      const decision = snapshot.lastDecision;
      if (decision && logList) {
        const key = `${decision.stateTick}:${decision.action}:${decision.latencyMs}`;
        if (key !== lastLogKey) {
          lastLogKey = key;
          const row = document.createElement('li');
          row.className = 'agent-tick-log__row';
          row.textContent = formatTickLogRow(decision.stateTick, decision.action, decision.latencyMs);
          logList.prepend(row);
          // ponytail: ring buffer cap in DOM
          while (logList.children.length > LOG_CAP) {
            logList.lastElementChild?.remove();
          }
        }
      }
    },
  };
}