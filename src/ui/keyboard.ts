import type { Direction } from '../core/types';

export interface KeyboardHandlers {
  /** Called for every direction key press. */
  onDirection: (direction: Direction) => void;
  /** Called when Space is pressed: pause, resume or start. */
  onTogglePause: () => void;
  /** Called when R is pressed. */
  onRestart: () => void;
}

/** Arrow keys and WASD, both in lower and upper case. */
const DIRECTION_KEYS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  W: 'up',
  s: 'down',
  S: 'down',
  a: 'left',
  A: 'left',
  d: 'right',
  D: 'right',
};

/** Tags that swallow keyboard shortcuts while the user is typing. */
const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/** True when the event target is a text field or a rich text editor. */
function isEditableTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.tagName !== 'string') return false;
  if (element.isContentEditable) return true;
  return EDITABLE_TAGS.has(element.tagName.toUpperCase());
}

/**
 * Binds the keyboard shortcuts of the game.
 *
 * Returns a function that removes the listener again.
 */
export function bindKeyboard(handlers: KeyboardHandlers): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (isEditableTarget(event.target)) return;

    const direction = DIRECTION_KEYS[event.key];
    if (direction) {
      event.preventDefault();
      handlers.onDirection(direction);
      return;
    }

    if (event.code === 'Space' || event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      handlers.onTogglePause();
      return;
    }

    if (event.key === 'r' || event.key === 'R') {
      handlers.onRestart();
    }
  };

  window.addEventListener('keydown', onKeyDown);

  return () => {
    window.removeEventListener('keydown', onKeyDown);
  };
}
