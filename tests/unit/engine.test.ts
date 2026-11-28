import { describe, expect, it } from 'vitest';
import {
  applyDirection,
  createGame,
  pause,
  restart,
  resume,
  start,
  step,
} from '../../src/core/engine';
import { GRID_H, GRID_W, HIGH_SCORE_KEY, START_LENGTH } from '../../src/core/constants';
import { createRng } from '../../src/core/random';
import { readHighScore } from '../../src/core/score';
import type { Cell, Direction, GameStatus, GameState, Random, StorageLike } from '../../src/core/types';

function createMemoryStorage(initial?: Record<string, string>): StorageLike {
  const entries = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
  };
}

interface StateOptions {
  snake?: Cell[];
  food?: Cell | null;
  direction?: Direction;
  status?: GameStatus;
  score?: number;
  random?: Random;
  storage?: StorageLike;
}

function createState(options: StateOptions = {}): GameState {
  const random = options.random ?? createRng(1);
  const storage = options.storage ?? createMemoryStorage();
  const snake = options.snake ?? [
    { x: 10, y: 10 },
    { x: 9, y: 10 },
    { x: 8, y: 10 },
  ];

  return {
    snake,
    food: options.food === undefined ? { x: 15, y: 15 } : options.food,
    direction: options.direction ?? 'right',
    queued: [],
    score: options.score ?? 0,
    highScore: readHighScore(storage),
    status: options.status ?? 'playing',
    tick: 0,
    deathReason: null,
    random,
    storage,
  };
}

/** Snake that covers every cell except the top right one, head next to that gap. */
function createAlmostFullSnake(): Cell[] {
  const snake: Cell[] = [];
  for (let x = GRID_W - 2; x >= 0; x -= 1) snake.push({ x, y: GRID_H - 1 });
  for (let y = GRID_H - 2; y >= 0; y -= 1) {
    for (let x = GRID_W - 1; x >= 0; x -= 1) snake.push({ x, y });
  }
  return snake;
}

describe('createGame', () => {
  it('starts with a centered snake of three segments', () => {
    const state = createGame({ random: createRng(7) });

    expect(state.snake).toHaveLength(START_LENGTH);
    expect(state.snake[0]).toEqual({ x: 10, y: 10 });
    expect(state.direction).toBe('right');
    expect(state.status).toBe('start');
    expect(state.score).toBe(0);
    expect(state.tick).toBe(0);
    expect(state.deathReason).toBeNull();
    expect(state.food).not.toBeNull();
    expect(state.queued).toEqual([]);
  });

  it('never places the first food on the snake', () => {
    const state = createGame({ random: createRng(7) });
    const food = state.food;
    if (food === null) throw new Error('food should exist');
    expect(state.snake.some((cell) => cell.x === food.x && cell.y === food.y)).toBe(false);
  });

  it('reads the high score from the injected storage', () => {
    const storage = createMemoryStorage({ [HIGH_SCORE_KEY]: '12' });
    const state = createGame({ random: createRng(7), storage });
    expect(state.highScore).toBe(12);
  });

  it('falls back to an in-memory storage', () => {
    const state = createGame({ random: createRng(7) });
    expect(state.storage.getItem(HIGH_SCORE_KEY)).toBeNull();
    expect(state.highScore).toBe(0);
  });
});

describe('step', () => {
  it('does nothing while the game has not started', () => {
    const state = createState({ status: 'start' });
    step(state);
    expect(state.tick).toBe(0);
    expect(state.snake[0]).toEqual({ x: 10, y: 10 });
    expect(state.status).toBe('start');
  });

  it('does nothing while the game is paused', () => {
    const state = createState({ status: 'paused' });
    step(state);
    expect(state.tick).toBe(0);
    expect(state.snake[0]).toEqual({ x: 10, y: 10 });
    expect(state.status).toBe('paused');
  });

  it('does nothing after the game is over', () => {
    const state = createState({ status: 'gameover' });
    step(state);
    expect(state.tick).toBe(0);
    expect(state.snake[0]).toEqual({ x: 10, y: 10 });
    expect(state.status).toBe('gameover');
  });

  it('moves the snake one cell per tick', () => {
    const state = createState();
    step(state);
    expect(state.tick).toBe(1);
    expect(state.snake[0]).toEqual({ x: 11, y: 10 });
    expect(state.snake).toHaveLength(3);
  });

  it('scores and grows when the snake eats', () => {
    const state = createState({
      snake: [
        { x: 5, y: 5 },
        { x: 4, y: 5 },
        { x: 3, y: 5 },
      ],
      food: { x: 6, y: 5 },
      direction: 'right',
    });

    step(state);

    expect(state.score).toBe(1);
    expect(state.snake).toHaveLength(4);
    expect(state.snake[0]).toEqual({ x: 6, y: 5 });
    expect(state.status).toBe('playing');
    expect(state.food).not.toBeNull();
  });

  it('ends the game when the snake hits a wall', () => {
    const state = createState({
      snake: [
        { x: GRID_W - 1, y: 5 },
        { x: GRID_W - 2, y: 5 },
        { x: GRID_W - 3, y: 5 },
      ],
      food: { x: 0, y: 0 },
      direction: 'right',
    });

    step(state);

    expect(state.status).toBe('gameover');
    expect(state.deathReason).toBe('wall');
  });

  it('ends the game when the snake runs into itself', () => {
    const state = createState({
      snake: [
        { x: 5, y: 5 },
        { x: 5, y: 6 },
        { x: 6, y: 6 },
        { x: 6, y: 5 },
        { x: 6, y: 4 },
      ],
      food: { x: 0, y: 0 },
      direction: 'down',
    });

    step(state);

    expect(state.status).toBe('gameover');
    expect(state.deathReason).toBe('self');
  });

  it('allows the snake to enter the tail cell that is released on this tick', () => {
    const state = createState({
      snake: [
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
      food: { x: 19, y: 19 },
      direction: 'left',
    });

    step(state);

    expect(state.status).toBe('playing');
    expect(state.deathReason).toBeNull();
    expect(state.snake[0]).toEqual({ x: 0, y: 1 });
    expect(state.snake).toHaveLength(2);
  });

  it('ends the game when the board is full', () => {
    const snake = createAlmostFullSnake();
    expect(snake).toHaveLength(GRID_W * GRID_H - 1);

    const state = createState({
      snake,
      food: { x: GRID_W - 1, y: GRID_H - 1 },
      direction: 'right',
    });

    step(state);

    expect(state.status).toBe('gameover');
    expect(state.deathReason).toBe('filled');
    expect(state.food).toBeNull();
    expect(state.snake).toHaveLength(GRID_W * GRID_H);
  });

  it('stores the high score when the game ends', () => {
    const storage = createMemoryStorage();
    const state = createState({
      snake: [
        { x: GRID_W - 1, y: 5 },
        { x: GRID_W - 2, y: 5 },
        { x: GRID_W - 3, y: 5 },
      ],
      food: { x: 0, y: 0 },
      direction: 'right',
      score: 4,
      storage,
    });

    step(state);

    expect(state.status).toBe('gameover');
    expect(state.highScore).toBe(4);
    expect(storage.getItem(HIGH_SCORE_KEY)).toBe('4');
  });

  it('does not overwrite a higher stored high score', () => {
    const storage = createMemoryStorage({ [HIGH_SCORE_KEY]: '9' });
    const state = createState({
      snake: [
        { x: GRID_W - 1, y: 5 },
        { x: GRID_W - 2, y: 5 },
        { x: GRID_W - 3, y: 5 },
      ],
      food: { x: 0, y: 0 },
      direction: 'right',
      score: 2,
      storage,
    });

    step(state);

    expect(state.status).toBe('gameover');
    expect(state.highScore).toBe(9);
    expect(storage.getItem(HIGH_SCORE_KEY)).toBe('9');
  });
});

describe('state machine', () => {
  it('starts, pauses and resumes the game', () => {
    const state = createGame({ random: createRng(3) });

    expect(state.status).toBe('start');
    start(state);
    expect(state.status).toBe('playing');
    pause(state);
    expect(state.status).toBe('paused');
    resume(state);
    expect(state.status).toBe('playing');
  });

  it('ignores transitions that do not apply', () => {
    const state = createGame({ random: createRng(3) });

    pause(state);
    expect(state.status).toBe('start');
    resume(state);
    expect(state.status).toBe('start');
    start(state);
    start(state);
    expect(state.status).toBe('playing');
  });
});

describe('restart', () => {
  it('resets the round but keeps the high score', () => {
    const storage = createMemoryStorage({ [HIGH_SCORE_KEY]: '7' });
    const state = createGame({ random: createRng(3), storage });

    start(state);
    step(state);
    restart(state);

    expect(state.status).toBe('start');
    expect(state.score).toBe(0);
    expect(state.tick).toBe(0);
    expect(state.deathReason).toBeNull();
    expect(state.queued).toEqual([]);
    expect(state.direction).toBe('right');
    expect(state.snake).toHaveLength(START_LENGTH);
    expect(state.snake[0]).toEqual({ x: 10, y: 10 });
    expect(state.food).not.toBeNull();
    expect(state.highScore).toBe(7);
  });

  it('keeps the injected random source and storage', () => {
    const storage = createMemoryStorage();
    const random = createRng(21);
    const state = createGame({ random, storage });

    restart(state);

    expect(state.random).toBe(random);
    expect(state.storage).toBe(storage);
  });
});

describe('determinism', () => {
  it('produces the same result for the same random source and commands', () => {
    const play = () => {
      const state = createGame({ random: createRng(42) });
      start(state);
      applyDirection(state, 'down');
      step(state);
      applyDirection(state, 'right');
      step(state);
      applyDirection(state, 'up');
      step(state);
      return JSON.stringify({
        snake: state.snake,
        food: state.food,
        score: state.score,
        tick: state.tick,
        direction: state.direction,
      });
    };

    expect(play()).toBe(play());
  });
});
