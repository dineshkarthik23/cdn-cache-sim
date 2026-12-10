import type { Policy, Stats } from '../types';

export interface SavedExperiment {
  id: string;
  title: string;
  savedAt: string;
  policy: Policy;
  capacity: number;
  cacheItems: number;
  stats: Stats;
}

const STORAGE_KEY = 'cachesphere-experiments';

function isSavedExperiment(value: unknown): value is SavedExperiment {
  if (!value || typeof value !== 'object') return false;
  const experiment = value as Partial<SavedExperiment>;
  const stats = experiment.stats;
  return typeof experiment.id === 'string'
    && typeof experiment.title === 'string'
    && typeof experiment.savedAt === 'string'
    && (experiment.policy === 'LRU' || experiment.policy === 'LFU' || experiment.policy === 'FIFO')
    && Number.isFinite(experiment.capacity)
    && Number.isFinite(experiment.cacheItems)
    && Boolean(
      stats
      && Number.isFinite(stats.totalRequests)
      && Number.isFinite(stats.hits)
      && Number.isFinite(stats.misses)
      && Number.isFinite(stats.hitRatio)
      && Number.isFinite(stats.evictions)
      && Number.isFinite(stats.averageLatencyMs),
    );
}

export function readExperiments(storage: Pick<Storage, 'getItem'>): SavedExperiment[] {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isSavedExperiment).map(experiment => ({
      ...experiment,
      stats: {
        ...experiment.stats,
        missRatio: Number.isFinite(experiment.stats.missRatio)
          ? experiment.stats.missRatio
          : experiment.stats.totalRequests > 0
            ? experiment.stats.misses / experiment.stats.totalRequests
            : 0,
      },
    }));
  } catch {
    return [];
  }
}

export function writeExperiments(storage: Pick<Storage, 'setItem'>, experiments: SavedExperiment[]): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(experiments));
}
