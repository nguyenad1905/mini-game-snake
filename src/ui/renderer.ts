import { DIRECTIONS, GRID_H, GRID_W } from '../core/constants';
import type { Cell, Direction, GameState } from '../core/types';
import {
  CANVAS_SIZE,
  CELL_PADDING,
  CELL_SIZE,
  COLORS,
  CORNER_RADIUS,
  EYE_RADIUS,
  FOOD_RADIUS,
} from './colors';

/** Distance of the eyes from the head center, as a fraction of the cell. */
const EYE_OFFSET = 0.24;

/**
 * Fills a rounded rectangle.
 *
 * roundRect is not available in every browser, so a manual path with the
 * same shape is used as a fallback.
 */
function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }
  ctx.fill();
}

/** Draws the background of the empty cells. */
function drawBoard(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = COLORS.board;
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
}

/** Draws the grid lines and the outer frame of the board. */
function drawGrid(ctx: CanvasRenderingContext2D): void {
  ctx.lineWidth = 1;
  ctx.strokeStyle = COLORS.grid;
  ctx.beginPath();
  for (let x = 1; x < GRID_W; x += 1) {
    const px = Math.round(x * CELL_SIZE) + 0.5;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, CANVAS_SIZE);
  }
  for (let y = 1; y < GRID_H; y += 1) {
    const py = Math.round(y * CELL_SIZE) + 0.5;
    ctx.moveTo(0, py);
    ctx.lineTo(CANVAS_SIZE, py);
  }
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.strokeStyle = COLORS.border;
  ctx.strokeRect(1, 1, CANVAS_SIZE - 2, CANVAS_SIZE - 2);
}

/** Draws every body segment except the head. */
function drawBody(ctx: CanvasRenderingContext2D, snake: Cell[]): void {
  ctx.fillStyle = COLORS.body;
  for (let index = snake.length - 1; index >= 1; index -= 1) {
    const cell = snake[index];
    fillRoundedRect(
      ctx,
      cell.x * CELL_SIZE + CELL_PADDING,
      cell.y * CELL_SIZE + CELL_PADDING,
      CELL_SIZE - CELL_PADDING * 2,
      CELL_SIZE - CELL_PADDING * 2,
      CORNER_RADIUS,
    );
  }
}

/** Draws the head with two black eyes pointing to the travel direction. */
function drawHead(ctx: CanvasRenderingContext2D, cell: Cell, direction: Direction): void {
  fillRoundedRect(
    ctx,
    cell.x * CELL_SIZE + CELL_PADDING,
    cell.y * CELL_SIZE + CELL_PADDING,
    CELL_SIZE - CELL_PADDING * 2,
    CELL_SIZE - CELL_PADDING * 2,
    CORNER_RADIUS,
  );

  const vector = DIRECTIONS[direction];
  const perpendicular = { x: -vector.y, y: vector.x };
  const centerX = cell.x * CELL_SIZE + CELL_SIZE / 2;
  const centerY = cell.y * CELL_SIZE + CELL_SIZE / 2;
  const forward = EYE_OFFSET * CELL_SIZE;
  const side = EYE_OFFSET * CELL_SIZE;

  ctx.fillStyle = COLORS.eye;
  for (const sign of [-1, 1]) {
    const eyeX = centerX + vector.x * forward + perpendicular.x * side * sign;
    const eyeY = centerY + vector.y * forward + perpendicular.y * side * sign;
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, EYE_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Draws the food pellet; nothing is drawn when the board is full. */
function drawFood(ctx: CanvasRenderingContext2D, food: Cell | null): void {
  if (!food) return;
  ctx.fillStyle = COLORS.food;
  ctx.beginPath();
  ctx.arc(
    food.x * CELL_SIZE + CELL_SIZE / 2,
    food.y * CELL_SIZE + CELL_SIZE / 2,
    FOOD_RADIUS,
    0,
    Math.PI * 2,
  );
  ctx.fill();
}

/**
 * Renders the whole board on the given context.
 *
 * The function is pure with respect to the DOM: it only draws on the
 * context it receives and never looks up elements by itself.
 */
export function draw(ctx: CanvasRenderingContext2D, state: GameState): void {
  drawBoard(ctx);
  drawGrid(ctx);
  drawBody(ctx, state.snake);

  const head = state.snake[0];
  if (head) {
    ctx.fillStyle = COLORS.head;
    drawHead(ctx, head, state.direction);
  }

  drawFood(ctx, state.food);
}
