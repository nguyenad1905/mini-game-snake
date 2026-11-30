import { applyDecision, createAgentLoop, shouldRequestJev, toggleModeState } from './core/agent/agent';
import type { AgentDecision, AgentStateView } from './core/agent/types';
import { applyDirection, createGame, pause, restart, resume, start, step } from './core/engine';
import { createRng } from './core/random';
import { createClock } from './platform/clock';
import { fetchJevDecision } from './platform/jevClient';
import { parseSeed } from './platform/seed';
import { createSessionId } from './platform/session';
import { createLocalStorageAdapter } from './platform/storage';
import { hasExplicitTickMs, parseMaxCalls, parseMode, tickMsForMode } from './platform/urlParams';
import { buildAgentSnapshot, exposeAgentState, exposeTestState } from './testBridge';
import { createAgentTheater } from './ui/agentTheater';
import { triggerAcceptFlash } from './ui/effects';
import { bindKeyboard } from './ui/keyboard';
import { createHud } from './ui/hud';
import { draw } from './ui/renderer';
import './ui/styles.css';

/** Wires the pure core to the DOM and starts either the human or auto loop. */
function boot(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="board"]');
  const ctx = canvas === null ? null : canvas.getContext('2d');

  if (canvas === null || ctx === null) {
    console.error('[snake] board canvas is missing');
    return;
  }

  ctx.imageSmoothingEnabled = false;

  const search = location.search;
  let currentMode = parseMode(search);
  const maxCalls = parseMaxCalls(search);
  const seed = parseSeed(search);
  const explicitTickMs = hasExplicitTickMs(search);
  let currentTickMs = tickMsForMode(search, currentMode);

  const state = createGame({
    random: seed === null ? Math.random : createRng(seed),
    storage: createLocalStorageAdapter(),
  });
  let loop = createAgentLoop({ mode: currentMode, maxCalls });
  let readyDecision: AgentDecision | null = null;
  let inFlight = false;
  let generation = 0;
  let sessionId = createSessionId();

  const hud = createHud(document);
  const agentTheater = createAgentTheater(document);

  const viewOf = (): AgentStateView => ({
    snake: state.snake,
    direction: state.direction,
    food: state.food,
    tick: state.tick,
    score: state.score,
  });

  const render = (): void => {
    draw(ctx, state);
    hud.update(state);
    hud.setMode(currentMode);
    agentTheater.update(buildAgentSnapshot(loop), { inFlight });
  };

  /** Starts one Jev request in the background; the tick loop never awaits it. */
  const prefetch = (): void => {
    if (loop.mode !== 'jev' || state.status !== 'playing' || inFlight) return;
    if (!shouldRequestJev(loop, state)) return;

    loop.stats.jevCalls += 1;
    inFlight = true;
    const started = Date.now();
    const requestGeneration = generation;

    void fetchJevDecision(viewOf(), sessionId)
      .then((decision) => {
        if (requestGeneration !== generation) return;
        readyDecision = decision;
        loop.stats.totalLatencyMs += Math.max(0, Date.now() - started);
      })
      .catch(() => {
        if (requestGeneration !== generation) return;
        loop.stats.errors += 1;
        readyDecision = null;
      })
      .finally(() => {
        inFlight = false;
      });
  };

  const clock = createClock({
    tickMs: currentTickMs,
    onTick: () => {
      if (loop.mode !== 'human') {
        const candidate = readyDecision;
        readyDecision = null;
        const hadAccepted =
          candidate !== null && candidate.accepted === true && candidate.source === 'jev';
        applyDecision(state, loop, candidate);
        if (hadAccepted) triggerAcceptFlash(document);
      }
      step(state);
      if (state.status === 'gameover') {
        clock.stop();
        loop.running = false;
      }
      render();
      prefetch();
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
    loop.running = state.status === 'playing';
    syncClock();
    render();
  };

  const restartGame = (): void => {
    generation += 1;
    sessionId = createSessionId();
    readyDecision = null;
    loop = createAgentLoop({ mode: currentMode, maxCalls });
    restart(state);
    start(state);
    loop.running = true;
    syncClock();
    render();
    prefetch();
  };

  hud.onStart(() => {
    start(state);
    loop.running = true;
    syncClock();
    render();
    prefetch();
  });
  hud.onPause(togglePause);
  hud.onRestart(restartGame);
  hud.onModeToggle(() => {
    const toggled = toggleModeState({ mode: currentMode, generation, readyDecision });
    currentMode = toggled.mode;
    generation = toggled.generation;
    readyDecision = toggled.readyDecision;
    loop.mode = currentMode;
    // Without an explicit URL override, the tick rate follows the new mode.
    // createClock.setTickMs reschedules the pending timer when running.
    if (!explicitTickMs) {
      currentTickMs = tickMsForMode('', currentMode);
      clock.setTickMs(currentTickMs);
    }
    render();
    if (currentMode === 'jev' && state.status === 'playing') prefetch();
  });

  bindKeyboard({
    onDirection: (direction) => {
      if (loop.mode === 'human') applyDirection(state, direction);
    },
    onTogglePause: togglePause,
    onRestart: restartGame,
  });

  exposeTestState(() => state);
  exposeAgentState(() => loop);

  if (loop.mode !== 'human') {
    start(state);
    loop.running = true;
  }
  syncClock();
  render();
  prefetch();
}

boot();
