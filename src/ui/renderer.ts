import { DIRECTIONS, GRID_H, GRID_W } from '../core/constants';
import type { Cell, Direction, GameState } from '../core/types';
import { CANVAS_SIZE, CELL_INSET, CELL_SIZE, COLORS, FOOD_PIXEL_SIZE } from './colors';

/** Eye offset from head center along travel direction, in pixels. */
const EYE_FORWARD = 6;
const EYE_SIDE = 4;
const EYE_SIZE = 2;

/** Fills a cell-aligned square with optional top-left pixel highlight. */
function fillPixelCell(
  ctx: CanvasRenderingContext2D,
  cell: Cell,
  fill: string,
  withHighlight = true,
): void {
  const x = cell.x * CELL_SIZE + CELL_INSET;
  const y = cell.y * CELL_SIZE + CELL_INSET;
  const size = CELL_SIZE - CELL_INSET * 2;
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, size, size);
  if (withHighlight) {
    ctx.fillStyle = COLORS.highlight;
    ctx.fillRect(x, y, size, 1);
    ctx.fillRect(x, y, 1, size);
  }
}

/** Draws the empty board background. */
function drawBoard(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = COLORS.board;
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
}

/** Draws grid lines and outer border (1px crisp). */
function drawGrid(ctx: CanvasRenderingContext2D): void {
  ctx.lineWidth = 1;
  ctx.strokeStyle = COLORS.grid;
  ctx.beginPath();
  for (let x = 1; x < GRID_W; x += 1) {
    const px = x * CELL_SIZE + 0.5;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, CANVAS_SIZE);
  }
  for (let y = 1; y < GRID_H; y += 1) {
    const py = y * CELL_SIZE + 0.5;
    ctx.moveTo(0, py);
    ctx.lineTo(CANVAS_SIZE, py);
  }
  ctx.stroke();

  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, CANVAS_SIZE - 2, CANVAS_SIZE - 2);
}

/** Draws body segments as solid pixels. */
function drawBody(ctx: CanvasRenderingContext2D, snake: Cell[]): void {
  for (let index = snake.length - 1; index >= 1; index -= 1) {
    fillPixelCell(ctx, snake[index], COLORS.body);
  }
}

/** Draws head square plus directional eye pixels. */
function drawHead(ctx: CanvasRenderingContext2D, cell: Cell, direction: Direction): void {
  fillPixelCell(ctx, cell, COLORS.head);

  const vector = DIRECTIONS[direction];
  const perpendicular = { x: -vector.y, y: vector.x };
  const centerX = cell.x * CELL_SIZE + CELL_SIZE / 2;
  const centerY = cell.y * CELL_SIZE + CELL_SIZE / 2;

  ctx.fillStyle = COLORS.eye;
  for (const sign of [-1, 1]) {
    const eyeX = Math.round(
      centerX + vector.x * EYE_FORWARD + perpendicular.x * EYE_SIDE * sign - EYE_SIZE / 2,
    );
    const eyeY = Math.round(
      centerY + vector.y * EYE_FORWARD + perpendicular.y * EYE_SIDE * sign - EYE_SIZE / 2,
    );
    ctx.fillRect(eyeX, eyeY, EYE_SIZE, EYE_SIZE);
  }
}

/** Draws food as a centered pixel block. */
function drawFood(ctx: CanvasRenderingContext2D, food: Cell | null): void {
  if (!food) return;
  const originX = food.x * CELL_SIZE + (CELL_SIZE - FOOD_PIXEL_SIZE) / 2;
  const originY = food.y * CELL_SIZE + (CELL_SIZE - FOOD_PIXEL_SIZE) / 2;
  ctx.fillStyle = COLORS.food;
  ctx.fillRect(originX, originY, FOOD_PIXEL_SIZE, FOOD_PIXEL_SIZE);
  ctx.fillStyle = COLORS.highlight;
  ctx.fillRect(originX, originY, FOOD_PIXEL_SIZE, 1);
  ctx.fillRect(originX, originY, 1, FOOD_PIXEL_SIZE);
}

/**
 * Renders the board on the given context (DOM-free).
 *
 * Callers should set `imageSmoothingEnabled = false` on the context before the first draw.
 */
export function draw(ctx: CanvasRenderingContext2D, state: GameState): void {
  drawBoard(ctx);
  drawGrid(ctx);
  drawBody(ctx, state.snake);

  const head = state.snake[0];
  if (head) drawHead(ctx, head, state.direction);

  drawFood(ctx, state.food);
}