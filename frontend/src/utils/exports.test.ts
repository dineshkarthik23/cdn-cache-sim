import { describe, expect, it } from 'vitest';
import { benchmarkCsv, benchmarkReport, experimentJson, performanceReport, safeFilename, simulationCsv } from './exports';
import type { SavedExperiment } from './experiments';

const experiment: SavedExperiment = {
  id: 'experiment-1',
  title: 'Image workload',
  description: 'A repeatable run',
  savedAt: '2026-12-10T10:00:00.000Z',
  policy: 'LRU',
  capacity: 2,
  cacheItems: 2,
  stats: { totalRequests: 2, hits: 0, misses: 2, hitRatio: 0, missRatio: 1, evictions: 1, averageLatencyMs: 150 },
  configuration: {
    policy: 'LRU',
    capacity: 2,
    cacheLatencyMs: 5,
    originLatencyMs: 150,
    workloadMode: 'custom',
    requestSequence: ['=1+1', 'logo,"large".png'],
  },
  requests: [
    { sequence: 1, key: '=1+1', policy: 'LRU', hit: false, latencyMs: 150 },
    { sequence: 2, key: 'logo,"large".png', policy: 'LRU', hit: false, latencyMs: 150, evictedKey: 'hero.png' },
  ],
};

describe('export formatting', () => {
  it('exports simulation stats and safely escaped request rows as CSV', () => {
    const csv = simulationCsv({
      configuration: experiment.configuration,
      stats: experiment.stats,
      requests: experiment.requests,
    });

    expect(csv).toContain('"summary"');
    expect(csv).toContain("\"'=1+1\"");
    expect(csv).toContain('"logo,""large"".png"');
    expect(csv).toContain('"hero.png"');
    expect(csv).toContain('"150"');
  });

  it('exports one row per benchmark policy', () => {
    const csv = benchmarkCsv({
      workloadMode: 'custom',
      requestCount: 2,
      capacity: 2,
      results: [
        { policy: 'LRU', hits: 1, misses: 1, hitRatio: 0.5, missRatio: 0.5, evictions: 0, averageLatencyMs: 77.5 },
        { policy: 'LFU', hits: 2, misses: 0, hitRatio: 1, missRatio: 0, evictions: 0, averageLatencyMs: 5 },
        { policy: 'FIFO', hits: 0, misses: 2, hitRatio: 0, missRatio: 1, evictions: 1, averageLatencyMs: 150 },
      ],
    });

    expect(csv.split('\r\n')).toHaveLength(5);
    expect(csv).toContain('"LFU","custom","2","2"');
    expect(csv).toContain('"FIFO","custom","2","2"');
  });

  it('creates a workload-specific benchmark report for all policies', () => {
    const report = benchmarkReport({
      workloadMode: 'custom',
      requestCount: 2,
      capacity: 2,
      results: [
        { policy: 'LRU', hits: 1, misses: 1, hitRatio: 0.5, missRatio: 0.5, evictions: 0, averageLatencyMs: 77.5 },
        { policy: 'LFU', hits: 2, misses: 0, hitRatio: 1, missRatio: 0, evictions: 0, averageLatencyMs: 5 },
        { policy: 'FIFO', hits: 0, misses: 2, hitRatio: 0, missRatio: 1, evictions: 1, averageLatencyMs: 150 },
      ],
    });
    expect(report).toContain('The benchmark replays the same workload per policy');
    expect(report).toContain('FIFO: 0.0% hit ratio, 1 evictions');
    expect(report).toContain('not measured network time');
  });

  it('exports versioned experiment configuration JSON', () => {
    const exported = JSON.parse(experimentJson(experiment)) as { version: number; experiment: SavedExperiment };
    expect(exported.version).toBe(2);
    expect(exported.experiment.configuration.requestSequence).toEqual(['=1+1', 'logo,"large".png']);
  });

  it('includes an explicit model-latency caveat in performance reports', () => {
    const report = performanceReport(experiment.title, experiment.configuration, experiment.stats, experiment.requests);
    expect(report).toContain('Hit ratio: 0.0%');
    expect(report).toContain('not measured network time');
    expect(report).toContain('evicted hero.png');
  });

  it('sanitizes download names and supplies a fallback', () => {
    expect(safeFilename('LRU / image results')).toBe('LRU-image-results');
    expect(safeFilename('///')).toBe('cachesphere-export');
  });
});
