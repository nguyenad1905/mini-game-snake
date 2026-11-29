import type { Cell } from '../core/types';
import type { AgentSnapshot } from '../testBridge';

export interface AgentPanel {
  /** Reflects the latest agent snapshot into the decision panel. */
  update(snapshot: AgentSnapshot): void;
}

function text(root: Document | HTMLElement, testid: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
}

function fmtCell(cell: Cell | null): string {
  return cell === null ? 'none' : `(${cell.x},${cell.y})`;
}

/** Reads the decision hooks created in index.html; never mutates game state. */
export function createAgentPanel(root: Document | HTMLElement): AgentPanel {
  const modeEl = text(root, 'agent-mode');
  const decisionEl = text(root, 'agent-decision');
  const reasonEl = text(root, 'agent-reason');
  const latencyEl = text(root, 'agent-latency');
  const detailEl = text(root, 'agent-detail');
  const sentEl = text(root, 'agent-sent');

  return {
    update(snapshot: AgentSnapshot): void {
      if (modeEl) modeEl.textContent = snapshot.mode;
      const decision = snapshot.lastDecision;
      if (decisionEl) decisionEl.textContent = decision?.action ?? '-';
      if (reasonEl) {
        reasonEl.textContent = decision === null ? '-' : `${decision.source} / ${decision.reason} (accepted)`;
      }
      if (latencyEl) latencyEl.textContent = `${Math.round(decision?.latencyMs ?? 0)} ms`;

      const sent = decision?.sentState ?? null;
      if (sentEl) {
        sentEl.textContent =
          sent === null
            ? 'Sent: -'
            : `Sent (tick=${sent.tick}): head=${fmtCell(sent.head)} dir=${sent.direction} food=${fmtCell(sent.food)} len=${sent.length} legal=[${sent.legal.join(',')}]`;
      }

      if (detailEl) {
        const stats = snapshot.stats;
        const counters = `calls=${stats.jevCalls} budget=${stats.budgetExhausted} errors=${stats.errors}`;
        if (decision === null) {
          // Keep the counters visible: a late/erroring Jev request shows up
          // immediately as errors++ even without a decision to display.
          detailEl.textContent = `No decision yet | ${counters}`;
          return;
        }
        const usage = decision.usage;
        const tokens = usage === null ? '-' : `${usage.input_tokens}+${usage.output_tokens}`;
        detailEl.textContent = `proposed=${decision.proposed} tokens=${tokens} | ${counters}`;
      }
    },
  };
}
