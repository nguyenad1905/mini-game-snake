/** A single board cell. x = column, y = row (y grows downwards). */
export interface Cell {
  x: number;
  y: number;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

export type GameStatus = 'start' | 'playing' | 'paused' | 'gameover';

export type DeathReason = 'wall' | 'self' | 'filled' | null;

/** Injectable random source; must return a value in [0, 1). */
export type Random = () => number;

/** Minimal persistence contract so the core never depends on a browser API. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface GameState {
  /** Snake segments, index 0 is the head. */
  snake: Cell[];
  food: Cell | null;
  /** Direction the snake is currently travelling. */
  direction: Direction;
  /** Input buffer (FIFO) of pending directions, length 0..2. */
  queued: Direction[];
  score: number;
  highScore: number;
  status: GameStatus;
  tick: number;
  deathReason: DeathReason;
  /** Internal: never part of a public snapshot. */
  random: Random;
  /** Internal: never part of a public snapshot. */
  storage: StorageLike;
}
