import { describe, expect, it } from 'vitest';
import { parseTickMs } from '../../src/platform/urlParams';
import { DEFAULT_TICK_MS, MAX_TICK_MS, MIN_TICK_MS } from '../../src/core/constants';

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
