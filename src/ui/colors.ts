/**
 * Flat palette with a high contrast between every game element.
 *
 * The three main colors (blue body, yellow head, red food) stay clearly
 * separated for both vision models and models that only reason about
 * shapes, so the board can be read reliably from a screenshot.
 */
export const COLORS = {
  /** Empty cell background. */
  board: '#111827',
  /** 1px grid lines. */
  grid: '#1f2937',
  /** Outer frame of the board, slightly brighter than the grid lines. */
  border: '#4b5563',
  /** Snake body segments. */
  body: '#3b82f6',
  /** Snake head. */
  head: '#facc15',
  /** Eyes of the snake head. */
  eye: '#000000',
  /** Food pellet. */
  food: '#ef4444',
} as const;

/** Canvas edge length in pixels. */
export const CANVAS_SIZE = 600;

/** Size of a single board cell in pixels. */
export const CELL_SIZE = 30;

/** Radius used for the rounded body and head rectangles. */
export const CORNER_RADIUS = 6;

/** Gap kept between the snake segments and the cell border. */
export const CELL_PADDING = 2;

/** Radius of the food pellet. */
export const FOOD_RADIUS = 9;

/** Radius of a single eye of the snake head. */
export const EYE_RADIUS = 2.6;
