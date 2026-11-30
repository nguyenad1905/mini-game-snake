const ACCEPT_FLASH_MS = 200;

/**
 * One-shot accept flash on the theater card and cabinet screen (200ms).
 * No-ops when the user prefers reduced motion.
 */
export function triggerAcceptFlash(root: Document | HTMLElement): void {
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }

  const card = root.querySelector<HTMLElement>('.agent-theater__card');
  const flash = root.querySelector<HTMLElement>('.cabinet__flash');
  card?.classList.add('decision-accepted');
  if (flash) {
    flash.hidden = false;
    flash.classList.add('cabinet__flash--on');
  }

  window.setTimeout(() => {
    card?.classList.remove('decision-accepted');
    flash?.classList.remove('cabinet__flash--on');
    if (flash) flash.hidden = true;
  }, ACCEPT_FLASH_MS);
}