import { describe, expect, it } from 'vitest';
import { readExperiments, writeExperiments, type SavedExperiment } from './experiments';

const sample: SavedExperiment = {
  id: 'experiment-1',
  title: 'LRU · 20 requests',
  savedAt: '2026-12-10T10:00:00.000Z',
  policy: 'LRU',
  capacity: 8,
  cacheItems: 6,
  stats: {
    totalRequests: 20,
    hits: 12,
    misses: 8,
    hitRatio: 0.6,
    missRatio: 0.4,
    evictions: 2,
    averageLatencyMs: 16,
  },
};

describe('saved experiments', () => {
  it('round-trips saved snapshots through browser storage', () => {
    const storage = window.localStorage;
    writeExperiments(storage, [sample]);

    expect(readExperiments(storage)).toEqual([sample]);
  });

  it('ignores malformed and unrelated stored data', () => {
    const storage = window.localStorage;
    storage.setItem('cachesphere-experiments', JSON.stringify([sample, { policy: 'RANDOM' }, null]));

    expect(readExperiments(storage)).toEqual([sample]);
  });

  it('fills in the miss ratio for saved snapshots from earlier versions', () => {
    const storage = window.localStorage;
    const legacy = structuredClone(sample);
    const legacyStats = { ...legacy.stats } as Partial<typeof legacy.stats>;
    delete legacyStats.missRatio;
    storage.setItem('cachesphere-experiments', JSON.stringify([{ ...legacy, stats: legacyStats }]));

    expect(readExperiments(storage)[0]?.stats.missRatio).toBe(0.4);
  });

  it('returns an empty list when stored JSON is invalid', () => {
    const storage = window.localStorage;
    storage.setItem('cachesphere-experiments', '{not json');

    expect(readExperiments(storage)).toEqual([]);
  });
});
