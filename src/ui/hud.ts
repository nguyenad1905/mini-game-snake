import type { GameState, GameStatus } from '../core/types';

/** Text shown in the game-status element for every status. */
const STATUS_LABELS: Record<GameStatus, string> = {
  start: 'START',
  playing: 'PLAYING',
  paused: 'PAUSED',
  gameover: 'GAME OVER',
};

export type HudCallback = () => void;

export interface Hud {
  /** Reflects the given state into the DOM. */
  update(state: GameState): void;
  /** Registers the handler of the start button. */
  onStart(callback: HudCallback): void;
  /** Registers the handler of the pause button, fired for pause and resume. */
  onPause(callback: HudCallback): void;
  /** Registers the handler of the restart button. */
  onRestart(callback: HudCallback): void;
}

/**
 * Binds the HUD and the buttons of the page.
 *
 * Every element is looked up by its data-testid, so the markup stays the
 * single source of truth for the test hooks. Missing elements are ignored
 * instead of throwing.
 */
export function createHud(root: Document | HTMLElement): Hud {
  const startBtn = root.querySelector<HTMLElement>('[data-testid="start-btn"]');
  const pauseBtn = root.querySelector<HTMLElement>('[data-testid="pause-btn"]');
  const restartBtn = root.querySelector<HTMLElement>('[data-testid="restart-btn"]');
  const scoreEl = root.querySelector<HTMLElement>('[data-testid="score"]');
  const highScoreEl = root.querySelector<HTMLElement>('[data-testid="high-score"]');
  const statusEl = root.querySelector<HTMLElement>('[data-testid="game-status"]');

  const startHandlers: HudCallback[] = [];
  const pauseHandlers: HudCallback[] = [];
  const restartHandlers: HudCallback[] = [];

  const emit = (handlers: HudCallback[]): void => {
    for (const handler of handlers.slice()) handler();
  };

  startBtn?.addEventListener('click', () => emit(startHandlers));
  pauseBtn?.addEventListener('click', () => emit(pauseHandlers));
  restartBtn?.addEventListener('click', () => emit(restartHandlers));

  return {
    update(state: GameState): void {
      if (scoreEl) scoreEl.textContent = String(state.score);
      if (highScoreEl) highScoreEl.textContent = String(state.highScore);

      if (statusEl) {
        statusEl.textContent = STATUS_LABELS[state.status];
        statusEl.setAttribute('data-status', state.status);
      }

      if (startBtn) startBtn.hidden = state.status !== 'start';

      if (pauseBtn) {
        const playable = state.status === 'playing' || state.status === 'paused';
        pauseBtn.hidden = !playable;
        pauseBtn.textContent = state.status === 'paused' ? 'Resume' : 'Pause';
      }

      if (restartBtn) restartBtn.hidden = false;
    },
    onStart(callback: HudCallback): void {
      startHandlers.push(callback);
    },
    onPause(callback: HudCallback): void {
      pauseHandlers.push(callback);
    },
    onRestart(callback: HudCallback): void {
      restartHandlers.push(callback);
    },
  };
}
