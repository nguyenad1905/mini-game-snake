import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClock } from '../../src/platform/clock';

afterEach(() => {
  vi.useRealTimers();
});

describe('clock setTickMs', () => {
  it('reschedules the pending timer when running', () => {
    vi.useFakeTimers();
    let ticks = 0;
    const clock = createClock({ tickMs: 150, onTick: () => { ticks += 1; } });

    clock.start();
    vi.advanceTimersByTime(100);
    expect(ticks).toBe(0);

    clock.setTickMs(500);
    expect(clock.getTickMs()).toBe(500);
    vi.advanceTimersByTime(100);
    expect(ticks).toBe(0); // the old 150ms deadline was replaced
    vi.advanceTimersByTime(400);
    expect(ticks).toBe(1);

    clock.stop();
  });

  it('does not schedule when stopped, and ignores invalid intervals', () => {
    vi.useFakeTimers();
    let ticks = 0;
    const clock = createClock({ tickMs: 500, onTick: () => { ticks += 1; } });

    clock.setTickMs(-1);
    clock.setTickMs(Number.NaN);
    expect(clock.getTickMs()).toBe(500);

    clock.setTickMs(150);
    vi.advanceTimersByTime(1000);
    expect(ticks).toBe(0);
  });
});
