import type { AgentSnapshot } from '../testBridge';

export interface AgentPanel {
  /** Reflects the latest agent snapshot into the decision panel. */
  update(snapshot: AgentSnapshot): void;
}

function text(root: Document | HTMLElement, testid: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
}

/** Reads the decision hooks created in index.html; never mutates game state. */
export function createAgentPanel(root: Document | HTMLElement): AgentPanel {
  const modeEl = text(root, 'agent-mode');
  const decisionEl = text(root, 'agent-decision');
  const reasonEl = text(root, 'agent-reason');
  const latencyEl = text(root, 'agent-latency');
  const detailEl = text(root, 'agent-detail');

  return {
    update(snapshot: AgentSnapshot): void {
      if (modeEl) modeEl.textContent = snapshot.mode;
      const decision = snapshot.lastDecision;
      if (decisionEl) decisionEl.textContent = decision?.action ?? '-';
      if (reasonEl) {
        if (decision === null) {
          reasonEl.textContent = '-';
        } else {
          const tag = decision.source === 'jev-veto' ? ' (veto)' : decision.accepted ? ' (accepted)' : '';
          reasonEl.textContent = `${decision.source} / ${decision.reason}${tag}`;
        }
      }
      if (latencyEl) latencyEl.textContent = `${Math.round(decision?.latencyMs ?? 0)} ms`;

      if (detailEl) {
        if (decision === null) {
          detailEl.textContent = 'No decision yet';
          return;
        }
        const legal = decision.legal.join(', ') || '-';
        const metrics = decision.metrics;
        const safety = metrics === null ? '-' : `tail=${metrics.tailOk} food=${metrics.foodOk} space=${metrics.space} dist=${metrics.dist}`;
        const usage = decision.usage;
        const tokens = usage === null ? '-' : `${usage.input_tokens}+${usage.output_tokens}`;
        const stats = snapshot.stats;
        detailEl.textContent = `legal=[${legal}] proposed=${decision.proposed ?? '-'} ${safety} | tokens=${tokens} | calls=${stats.jevCalls} vetoes=${stats.vetoes} budget=${stats.budgetExhausted} errors=${stats.errors}`;
      }
    },
  };
}
