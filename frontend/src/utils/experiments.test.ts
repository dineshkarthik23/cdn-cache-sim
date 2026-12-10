import { beforeEach, describe, expect, it } from 'vitest';
import { experimentStorageVersion, readExperiments, writeExperiments, type SavedExperiment } from './experiments';

const sample: SavedExperiment = {
  id: 'experiment-1',
  title: 'Weekend assets',
  description: 'Compare the repeated image workload.',
  savedAt: '2026-12-10T10:00:00.000Z',
  policy: 'LRU',
  capacity: 8,
  cacheItems: 6,
  stats: {
    totalRequests: 3,
    hits: 1,
    misses: 2,
    hitRatio: 1 / 3,
    missRatio: 2 / 3,
    evictions: 0,
    averageLatencyMs: 101.7,
  },
  configuration: {
    policy: 'LRU',
    capacity: 8,
    cacheLatencyMs: 5,
    originLatencyMs: 150,
    workloadMode: 'custom',
    requestSequence: ['index.html', 'logo.png', 'index.html'],
  },
  requests: [
    { sequence: 1, key: 'index.html', policy: 'LRU', hit: false, latencyMs: 150 },
    { sequence: 2, key: 'logo.png', policy: 'LRU', hit: false, latencyMs: 150 },
    { sequence: 3, key: 'index.html', policy: 'LRU', hit: true, latencyMs: 5 },
  ],
};

describe('saved experiments', () => {
  beforeEach(() => window.localStorage.clear());

  it('round-trips named results and writes the current schema version', () => {
    const storage = window.localStorage;
    writeExperiments(storage, [sample]);

    expect(JSON.parse(storage.getItem('cachesphere-experiments') ?? '{}')).toMatchObject({
      version: experimentStorageVersion,
      experiments: [sample],
    });
    expect(readExperiments(storage)).toEqual([sample]);
  });

  it('migrates valid legacy arrays and fills missing result fields', () => {
    const legacy = {
      id: 'legacy',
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
        evictions: 2,
        averageLatencyMs: 16,
      },
    };
    window.localStorage.setItem('cachesphere-experiments', JSON.stringify([legacy]));

    const migrated = readExperiments(window.localStorage)[0];
    expect(migrated?.description).toBe('');
    expect(migrated?.stats.missRatio).toBe(0.4);
    expect(migrated?.configuration.requestSequence).toEqual([]);
    expect(migrated?.requests).toEqual([]);
  });

  it('filters malformed records and rejects unsupported schema versions', () => {
    window.localStorage.setItem('cachesphere-experiments', JSON.stringify({
      version: experimentStorageVersion,
      experiments: [sample, { ...sample, capacity: -1 }, null],
    }));
    expect(readExperiments(window.localStorage)).toEqual([sample]);

    window.localStorage.setItem('cachesphere-experiments', JSON.stringify({ version: 99, experiments: [sample] }));
    expect(readExperiments(window.localStorage)).toEqual([]);
  });

  it('returns an empty list when stored JSON is invalid', () => {
    window.localStorage.setItem('cachesphere-experiments', '{not json');
    expect(readExperiments(window.localStorage)).toEqual([]);
  });

  it('rejects invalid snapshots before writing', () => {
    expect(() => writeExperiments(window.localStorage, [{ ...sample, requests: [{ ...sample.requests[0], hit: 'yes' } as unknown as SavedExperiment['requests'][number]] }])).toThrow('Experiment data is invalid');
    expect(window.localStorage.getItem('cachesphere-experiments')).toBeNull();
  });

  it('surfaces local storage quota errors to the caller', () => {
    const storage = { setItem: () => { throw new Error('quota exceeded'); } };
    expect(() => writeExperiments(storage, [sample])).toThrow('quota exceeded');
  });
});
