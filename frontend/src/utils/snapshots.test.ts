import { describe, expect, it } from 'vitest';
import type { CacheState, Stats } from '../types';
import { cacheSnapshotsEqual, statsSnapshotsEqual } from './snapshots';

const cache: CacheState = {
  policy: 'LRU',
  capacity: 2,
  items: [{ key: 'a', hitCount: 1 }, { key: 'b', hitCount: 0 }],
  evictionOrder: ['b', 'a'],
};

const stats: Stats = {
  totalRequests: 2,
  hits: 1,
  misses: 1,
  hitRatio: 0.5,
  missRatio: 0.5,
  evictions: 0,
  averageLatencyMs: 5,
};

describe('snapshot equality', () => {
  it('keeps equivalent snapshots stable and notices meaningful cache changes', () => {
    expect(cacheSnapshotsEqual(cache, structuredClone(cache))).toBe(true);
    expect(cacheSnapshotsEqual(cache, { ...cache, items: [...cache.items].reverse() })).toBe(false);
    expect(cacheSnapshotsEqual(cache, { ...cache, evictionOrder: ['a', 'b'] })).toBe(false);
    expect(cacheSnapshotsEqual(null, cache)).toBe(false);
  });

  it('keeps equal statistics stable and notices changed metrics', () => {
    expect(statsSnapshotsEqual(stats, { ...stats })).toBe(true);
    expect(statsSnapshotsEqual(stats, { ...stats, totalRequests: 3 })).toBe(false);
    expect(statsSnapshotsEqual(null, stats)).toBe(false);
  });
});
