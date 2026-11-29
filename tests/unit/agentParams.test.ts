import { describe, expect, it } from 'vitest';
import { parseSeed } from '../../src/platform/seed';
import { DEFAULT_MAX_CALLS, parseMaxCalls, parseMode, parseTickMs } from '../../src/platform/urlParams';

describe('phase 2 URL parameters', () => {
  it('parses only two modes: human by default, jev opt-in', () => {
    expect(parseMode('?mode=jev')).toBe('jev');
    expect(parseMode('')).toBe('human');
    expect(parseMode('?mode=planner')).toBe('human');
    expect(parseMode('?mode=other')).toBe('human');
  });

  it('parses the per-game call budget', () => {
    expect(parseMaxCalls('')).toBe(DEFAULT_MAX_CALLS);
    expect(parseMaxCalls('?maxCalls=0')).toBe(0);
    expect(parseMaxCalls('?maxCalls=42')).toBe(42);
    expect(parseMaxCalls('?maxCalls=-1')).toBe(DEFAULT_MAX_CALLS);
    expect(parseMaxCalls('?maxCalls=abc')).toBe(DEFAULT_MAX_CALLS);
  });

  it('parses a seed and keeps tickMs backwards compatible', () => {
    expect(parseSeed('?seed=42')).toBe(42);
    expect(parseSeed('')).toBeNull();
    expect(parseSeed('?seed=abc')).toBeNull();
    expect(parseSeed('?seed=-1')).toBeNull();
    expect(parseTickMs('?tickMs=50&mode=jev')).toBe(50);
  });
});
