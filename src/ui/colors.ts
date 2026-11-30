/**
 * Pixel-arcade palette with high contrast for vision harness screenshots.
 *
 * Blue body, yellow head, and red food stay clearly separable per design spec.
 */
export const COLORS = {
  /** Empty cell background. */
  board: '#0a0f1a',
  /** 1px grid lines. */
  grid: '#1e293b',
  /** Outer frame of the board. */
  border: '#334155',
  /** Snake body segments. */
  body: '#3b82f6',
  /** Snake head fill. */
  head: '#facc15',
  /** Head eye pixels. */
  eye: '#0a0f1a',
  /** Pixel highlight on filled cells (top-left edge). */
  highlight: 'rgba(255,255,255,0.18)',
  /** Food block. */
  food: '#ef4444',
} as const;

/** Canvas edge length in pixels. */
export const CANVAS_SIZE = 600;

/** Size of a single board cell in pixels. */
export const CELL_SIZE = 30;

/** Inset from cell edge for drawn pixels (full cell minus this on each side). */
export const CELL_INSET = 1;

/** Food block size in pixels (centered in cell). */
export const FOOD_PIXEL_SIZE = 9;