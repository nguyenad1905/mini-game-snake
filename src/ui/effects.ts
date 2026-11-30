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

  const canvas = root.querySelector<HTMLCanvasElement>('[data-testid="board"]');
  const sakuga = (window as Window & { SakugaFX?: { burst: (x: number, y: number, opts: object) => void } })
    .SakugaFX;
  if (canvas && sakuga?.burst) {
    const rect = canvas.getBoundingClientRect();
    sakuga.burst(rect.left + rect.width / 2, rect.top + rect.height * 0.35, {
      r: 72,
      spikes: 13,
      life: 0.38,
    });
  }

  window.setTimeout(() => {
    card?.classList.remove('decision-accepted');
    flash?.classList.remove('cabinet__flash--on');
    if (flash) flash.hidden = true;
  }, ACCEPT_FLASH_MS);
}