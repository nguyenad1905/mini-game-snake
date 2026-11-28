import { applyDirection, createGame, pause, restart, resume, start, step } from './core/engine';
import { createClock } from './platform/clock';
import { createLocalStorageAdapter } from './platform/storage';
import { parseTickMs } from './platform/urlParams';
import { exposeTestState } from './testBridge';
import { bindKeyboard } from './ui/keyboard';
import { createHud } from './ui/hud';
import { draw } from './ui/renderer';
import './ui/styles.css';

/**
 * Composition root: wires the pure core to the DOM and starts the loop.
 */
function boot(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="board"]');
  const ctx = canvas === null ? null : canvas.getContext('2d');

  if (canvas === null || ctx === null) {
    console.error('[snake] board canvas is missing');
    return;
  }

  const state = createGame({
    random: Math.random,
    storage: createLocalStorageAdapter(),
  });
  const hud = createHud(document);
  const tickMs = parseTickMs(location.search);

  const render = (): void => {
    draw(ctx, state);
    hud.update(state);
  };

  const clock = createClock({
    tickMs,
    onTick: () => {
      step(state);
      if (state.status === 'gameover') clock.stop();
      render();
    },
  });

  const syncClock = (): void => {
    if (state.status === 'playing') clock.start();
    else clock.stop();
  };

  const togglePause = (): void => {
    if (state.status === 'start') start(state);
    else if (state.status === 'playing') pause(state);
    else if (state.status === 'paused') resume(state);
    syncClock();
    render();
  };

  const restartGame = (): void => {
    restart(state);
    start(state);
    syncClock();
    render();
  };

  hud.onStart(() => {
    start(state);
    syncClock();
    render();
  });
  hud.onPause(togglePause);
  hud.onRestart(restartGame);

  bindKeyboard({
    onDirection: (direction) => {
      applyDirection(state, direction);
    },
    onTogglePause: togglePause,
    onRestart: restartGame,
  });

  exposeTestState(() => state);

  render();
}

boot();
