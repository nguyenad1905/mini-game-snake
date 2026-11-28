export interface ClockOptions {
  /** Interval between two ticks, in milliseconds. */
  tickMs: number;
  /** Called once per tick. */
  onTick: () => void;
}

export interface Clock {
  /** Starts the loop. Calling it twice never creates a second timer. */
  start(): void;
  /** Stops the loop and clears the pending timer. */
  stop(): void;
  /** Changes the interval; the pending timer is rescheduled when running. */
  setTickMs(ms: number): void;
  /** Current interval in milliseconds. */
  getTickMs(): number;
}

/**
 * Creates a fixed interval loop built on setTimeout.
 *
 * setTimeout is used on purpose: the tick rate stays independent from the
 * frame rate, so a slow or throttled renderer cannot change the game speed
 * and latency measurements stay stable.
 */
export function createClock(options: ClockOptions): Clock {
  let tickMs = options.tickMs;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;

  const clearTimer = (): void => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
  };

  const schedule = (): void => {
    clearTimer();
    timer = setTimeout(run, tickMs);
  };

  const run = (): void => {
    timer = null;
    if (!running) return;
    options.onTick();
    if (!running) return;
    schedule();
  };

  return {
    start(): void {
      if (running) return;
      running = true;
      schedule();
    },
    stop(): void {
      running = false;
      clearTimer();
    },
    setTickMs(ms: number): void {
      if (!Number.isFinite(ms) || ms <= 0) return;
      tickMs = ms;
      if (running) schedule();
    },
    getTickMs(): number {
      return tickMs;
    },
  };
}
