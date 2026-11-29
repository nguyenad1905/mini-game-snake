import type { Cell, Direction } from './types';

export const GRID_W = 20;
export const GRID_H = 20;

export const START_LENGTH = 3;

export const DEFAULT_TICK_MS = 150;
/** Jev mode runs slower by default so each paid call has room to resolve. */
export const DEFAULT_JEV_TICK_MS = 500;
export const MIN_TICK_MS = 20;
export const MAX_TICK_MS = 5000;

export const HIGH_SCORE_KEY = 'snake.highScore';

/** Movement vector for every direction. */
export const DIRECTIONS: Record<Direction, Cell> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** The 180 degree counterpart of every direction. */
export const OPPOSITE: Record<Direction, Direction> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};
