import { describe, expect, it } from 'vitest';
import { parseCustomKeys, validateCustomKeys, validateInteger, validateStartSettings } from './validation';

describe('frontend validation', () => {
  it('rejects non-integer values and boundaries', () => {
    expect(validateInteger(1.5, 'Capacity', 1, 10000)).toBe('Capacity must be a whole number');
    expect(validateInteger(0, 'Capacity', 1, 10000)).toBe('Capacity must be at least 1');
    expect(validateInteger(10001, 'Capacity', 1, 10000)).toBe('Capacity must be no more than 10000');
  });

  it('accepts valid simulation settings', () => {
    expect(validateStartSettings('LRU', 10, 5, 150)).toEqual({});
  });

  it('collects all invalid start settings', () => {
    const errors = validateStartSettings('LFU', -1, -5, 60001);
    expect(errors.capacity).toBeTruthy();
    expect(errors.cacheLatency).toBeTruthy();
    expect(errors.originLatency).toBeTruthy();
  });

  it('parses custom workloads and applies backend-compatible key limits', () => {
    expect(parseCustomKeys('a, b\nc')).toEqual(['a', 'b', 'c']);
    expect(validateCustomKeys(['a', 'b'], 3)).toBeNull();
    expect(validateCustomKeys(['x'.repeat(257)], 3)).toContain('256 bytes');
    expect(validateCustomKeys(['a\u0001b'], 3)).toContain('control characters');
    expect(validateCustomKeys([], 3)).toContain('at least one');
  });
});
