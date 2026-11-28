import { DIRECTIONS, GRID_H, GRID_W, START_LENGTH } from './constants';
import { spawnFood } from './food';
import { applyDirection } from './input';
import { readHighScore, writeHighScore } from './score';
import type { Cell, DeathReason, Direction, GameState, Random, StorageLike } from './types';

export { applyDirection };

/** Minimal in-memory persistence, used when no storage is injected. */
function createMemoryStorage(): StorageLike {
  const entries = new Map<string, string>();
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
  };
}

/** Fresh snake of START_LENGTH segments, centered, heading to the right. */
function createInitialSnake(): Cell[] {
  const centerX = Math.floor(GRID_W / 2);
  const centerY = Math.floor(GRID_H / 2);
  const snake: Cell[] = [];
  for (let index = 0; index < START_LENGTH; index += 1) {
    snake.push({ x: centerX - index, y: centerY });
  }
  return snake;
}

function isInsideBoard(cell: Cell): boolean {
  return cell.x >= 0 && cell.y >= 0 && cell.x < GRID_W && cell.y < GRID_H;
}

function endGame(state: GameState, reason: DeathReason): void {
  state.status = 'gameover';
  state.deathReason = reason;
  state.highScore = Math.max(state.highScore, state.score);
  writeHighScore(state.storage, state.highScore);
}

/** Creates a new game. The random source and the storage can be injected. */
export function createGame(opts?: { random?: Random; storage?: StorageLike }): GameState {
  const random = opts?.random ?? Math.random;
  const storage = opts?.storage ?? createMemoryStorage();
  const snake = createInitialSnake();

  return {
    snake,
    food: spawnFood(snake, random),
    direction: 'right',
    queued: [],
    score: 0,
    highScore: readHighScore(storage),
    status: 'start',
    tick: 0,
    deathReason: null,
    random,
    storage,
  };
}

/**
 * Advances the game by one tick.
 * Does nothing unless the game is running.
 */
export function step(state: GameState): void {
  if (state.status !== 'playing') return;

  const dir: Direction = state.queued.length ? state.queued.shift()! : state.direction;
  state.direction = dir;
  state.tick += 1;

  const vector = DIRECTIONS[dir];
  const head = state.snake[0];
  const next: Cell = { x: head.x + vector.x, y: head.y + vector.y };

  if (!isInsideBoard(next)) {
    endGame(state, 'wall');
    return;
  }

  const ate = state.food !== null && next.x === state.food.x && next.y === state.food.y;

  if (ate) {
    state.score += 1;
    state.snake.unshift(next);

    const food = spawnFood(state.snake, state.random);
    if (food === null) {
      state.food = null;
      endGame(state, 'filled');
      return;
    }
    state.food = food;
    return;
  }

  // The tail segment leaves the board on this tick, so entering that cell is legal.
  const body = state.snake.slice(0, -1);
  const hitsSelf = body.some((cell) => cell.x === next.x && cell.y === next.y);
  if (hitsSelf) {
    endGame(state, 'self');
    return;
  }

  state.snake.unshift(next);
  state.snake.pop();
}

/** status: start -> playing. */
export function start(state: GameState): void {
  if (state.status === 'start') state.status = 'playing';
}

/** status: playing -> paused. */
export function pause(state: GameState): void {
  if (state.status === 'playing') state.status = 'paused';
}

/** status: paused -> playing. */
export function resume(state: GameState): void {
  if (state.status === 'paused') state.status = 'playing';
}

/** Resets the round. The high score and the injected sources are kept. */
export function restart(state: GameState): void {
  const snake = createInitialSnake();
  state.snake = snake;
  state.food = spawnFood(snake, state.random);
  state.direction = 'right';
  state.queued = [];
  state.score = 0;
  state.status = 'start';
  state.tick = 0;
  state.deathReason = null;
}
