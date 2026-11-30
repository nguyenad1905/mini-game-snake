/**
 * Pixel-arcade palette with high contrast for vision harness screenshots.
 *
 * Blue body, yellow head, and red food stay clearly separable per design spec.
 */
export const COLORS = {
  /** Empty cell background (dark inset against light cabinet chrome). */
  board: '#080d18',
  /** 1px grid lines. */
  grid: '#1a2438',
  /** Outer frame of the board. */
  border: '#3d4f72',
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