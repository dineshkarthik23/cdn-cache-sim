import { describe, expect, it } from 'vitest';
import { validateInteger, validateStartSettings } from './validation';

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
});
