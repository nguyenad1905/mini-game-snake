import { describe, expect, it } from 'vitest';
import { hasExplicitTickMs, parseTickMs, tickMsForMode } from '../../src/platform/urlParams';
import { DEFAULT_JEV_TICK_MS, DEFAULT_TICK_MS, MAX_TICK_MS, MIN_TICK_MS } from '../../src/core/constants';

describe('parseTickMs', () => {
  it('reads a valid tick interval', () => {
    expect(parseTickMs('?tickMs=50')).toBe(50);
    expect(parseTickMs('tickMs=250')).toBe(250);
  });

  it('falls back to the default when the parameter is missing', () => {
    expect(parseTickMs('')).toBe(DEFAULT_TICK_MS);
    expect(parseTickMs('?other=1')).toBe(DEFAULT_TICK_MS);
  });

  it('falls back to the default for an invalid value', () => {
    expect(parseTickMs('?tickMs=abc')).toBe(DEFAULT_TICK_MS);
    expect(parseTickMs('?tickMs=0')).toBe(DEFAULT_TICK_MS);
    expect(parseTickMs('?tickMs=-100')).toBe(DEFAULT_TICK_MS);
    expect(parseTickMs('?tickMs=NaN')).toBe(DEFAULT_TICK_MS);
    expect(parseTickMs('?tickMs=')).toBe(DEFAULT_TICK_MS);
  });

  it('clamps the value into the allowed range', () => {
    expect(parseTickMs('?tickMs=99999')).toBe(MAX_TICK_MS);
    expect(parseTickMs('?tickMs=10')).toBe(MIN_TICK_MS);
  });
});

describe('tickMsForMode', () => {
  it('defaults to 150ms for human and 500ms for Jev', () => {
    expect(tickMsForMode('', 'human')).toBe(DEFAULT_TICK_MS);
    expect(tickMsForMode('?mode=jev', 'jev')).toBe(DEFAULT_JEV_TICK_MS);
    expect(hasExplicitTickMs('')).toBe(false);
    expect(hasExplicitTickMs('?tickMs=abc')).toBe(false);
  });

  it('honours an explicit ?tickMs for both modes', () => {
    expect(tickMsForMode('?tickMs=250', 'human')).toBe(250);
    expect(tickMsForMode('?tickMs=250', 'jev')).toBe(250);
    expect(hasExplicitTickMs('?tickMs=250')).toBe(true);
    // Clamping still applies to the explicit value.
    expect(tickMsForMode('?tickMs=99999', 'jev')).toBe(MAX_TICK_MS);
  });
});
