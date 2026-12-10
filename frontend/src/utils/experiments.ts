import type { Policy, RequestTraceSummary, Stats, WorkloadMode } from '../types';

export interface SavedExperimentConfiguration {
  policy: Policy;
  capacity: number;
  cacheLatencyMs: number;
  originLatencyMs: number;
  workloadMode: WorkloadMode;
  workingSetSize?: number;
  burstSize?: number;
  requestSequence: string[];
}

export interface SavedExperiment {
  id: string;
  title: string;
  description: string;
  savedAt: string;
  policy: Policy;
  capacity: number;
  cacheItems: number;
  stats: Stats;
  configuration: SavedExperimentConfiguration;
  requests: RequestTraceSummary[];
}

const STORAGE_KEY = 'cachesphere-experiments';
const STORAGE_VERSION = 2;
const MAX_EXPERIMENTS = 20;
const MAX_SEQUENCE = 10000;
const MAX_REQUESTS = 1000;
const MAX_CAPACITY = 10000;
const MAX_LATENCY_MS = 60000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPolicy(value: unknown): value is Policy {
  return value === 'LRU' || value === 'LFU' || value === 'FIFO';
}

function isWorkloadMode(value: unknown): value is WorkloadMode {
  return value === 'uniform' || value === 'skewed' || value === 'sequential'
    || value === 'repeating' || value === 'burst' || value === 'custom';
}

function isValidKey(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 512;
}

function parseStats(value: unknown): Stats | null {
  if (!isRecord(value)) return null;
  const { totalRequests, hits, misses, hitRatio, missRatio, evictions, averageLatencyMs } = value;
  if (![totalRequests, hits, misses, evictions].every(item => Number.isSafeInteger(item) && Number(item) >= 0)
    || Number(hits) + Number(misses) !== Number(totalRequests)
    || !Number.isFinite(hitRatio) || Number(hitRatio) < 0 || Number(hitRatio) > 1
    || (missRatio !== undefined && (!Number.isFinite(missRatio) || Number(missRatio) < 0 || Number(missRatio) > 1))
    || !Number.isFinite(averageLatencyMs) || Number(averageLatencyMs) < 0) return null;

  const requests = Number(totalRequests);
  const hitCount = Number(hits);
  const missCount = Number(misses);
  return {
    totalRequests: requests,
    hits: hitCount,
    misses: missCount,
    hitRatio: Number(hitRatio),
    missRatio: missRatio === undefined
      ? requests > 0 ? missCount / requests : 0
      : Number(missRatio),
    evictions: Number(evictions),
    averageLatencyMs: Number(averageLatencyMs),
  };
}

function parseConfiguration(value: unknown): SavedExperimentConfiguration | null {
  if (!isRecord(value)
    || !isPolicy(value.policy)
    || !Number.isSafeInteger(value.capacity) || Number(value.capacity) < 1 || Number(value.capacity) > MAX_CAPACITY
    || !Number.isSafeInteger(value.cacheLatencyMs) || Number(value.cacheLatencyMs) < 0 || Number(value.cacheLatencyMs) > MAX_LATENCY_MS
    || !Number.isSafeInteger(value.originLatencyMs) || Number(value.originLatencyMs) < 0 || Number(value.originLatencyMs) > MAX_LATENCY_MS
    || !isWorkloadMode(value.workloadMode)
    || (value.workingSetSize !== undefined && (!Number.isSafeInteger(value.workingSetSize) || Number(value.workingSetSize) < 1 || Number(value.workingSetSize) > 9))
    || (value.burstSize !== undefined && (!Number.isSafeInteger(value.burstSize) || Number(value.burstSize) < 1 || Number(value.burstSize) > 500))
    || ((value.workloadMode === 'repeating' || value.workloadMode === 'burst') && value.workingSetSize === undefined)
    || (value.workloadMode === 'burst' && value.burstSize === undefined)
    || !Array.isArray(value.requestSequence)
    || value.requestSequence.length > MAX_SEQUENCE
    || !value.requestSequence.every(isValidKey)) return null;
  return {
    policy: value.policy,
    capacity: Number(value.capacity),
    cacheLatencyMs: Number(value.cacheLatencyMs),
    originLatencyMs: Number(value.originLatencyMs),
    workloadMode: value.workloadMode,
    ...(value.workingSetSize === undefined ? {} : { workingSetSize: Number(value.workingSetSize) }),
    ...(value.burstSize === undefined ? {} : { burstSize: Number(value.burstSize) }),
    requestSequence: value.requestSequence,
  };
}

function parseRequests(value: unknown): RequestTraceSummary[] | null {
  if (!Array.isArray(value) || value.length > MAX_REQUESTS) return null;
  const requests: RequestTraceSummary[] = [];
  for (const item of value) {
    if (!isRecord(item)
      || !Number.isSafeInteger(item.sequence) || Number(item.sequence) < 1
      || !isValidKey(item.key)
      || !isPolicy(item.policy)
      || typeof item.hit !== 'boolean'
      || !Number.isFinite(item.latencyMs) || Number(item.latencyMs) < 0
      || (item.evictedKey !== undefined && !isValidKey(item.evictedKey))
      || (item.evictionReason !== undefined && (typeof item.evictionReason !== 'string' || item.evictionReason.length > 512))) return null;
    requests.push({
      sequence: Number(item.sequence),
      key: item.key,
      policy: item.policy,
      hit: item.hit,
      latencyMs: Number(item.latencyMs),
      ...(item.evictedKey === undefined ? {} : { evictedKey: item.evictedKey }),
      ...(typeof item.evictionReason === 'string' ? { evictionReason: item.evictionReason } : {}),
    });
  }
  return requests;
}

function parseSavedExperiment(value: unknown): SavedExperiment | null {
  if (!isRecord(value)
    || typeof value.id !== 'string' || value.id.length === 0 || value.id.length > 128
    || typeof value.title !== 'string' || value.title.trim().length === 0 || value.title.length > 100
    || typeof value.description !== 'string' || value.description.length > 500
    || typeof value.savedAt !== 'string' || value.savedAt.length > 40 || !Number.isFinite(Date.parse(value.savedAt))
    || !isPolicy(value.policy)
    || !Number.isSafeInteger(value.capacity) || Number(value.capacity) < 1 || Number(value.capacity) > MAX_CAPACITY
    || !Number.isSafeInteger(value.cacheItems) || Number(value.cacheItems) < 0 || Number(value.cacheItems) > Number(value.capacity)) return null;

  const stats = parseStats(value.stats);
  const configuration = parseConfiguration(value.configuration);
  const requests = parseRequests(value.requests);
  if (!stats || !configuration || !requests
    || configuration.policy !== value.policy
    || configuration.capacity !== value.capacity
    || stats.totalRequests < requests.length) return null;
  return {
    id: value.id,
    title: value.title.trim(),
    description: value.description,
    savedAt: value.savedAt,
    policy: value.policy,
    capacity: Number(value.capacity),
    cacheItems: Number(value.cacheItems),
    stats,
    configuration,
    requests,
  };
}

function migrateLegacyExperiment(value: unknown): SavedExperiment | null {
  if (!isRecord(value)
    || typeof value.id !== 'string'
    || typeof value.title !== 'string'
    || typeof value.savedAt !== 'string'
    || !isPolicy(value.policy)
    || !Number.isSafeInteger(value.capacity)
    || !Number.isSafeInteger(value.cacheItems)) return null;
  const stats = parseStats(value.stats);
  if (!stats) return null;
  return parseSavedExperiment({
    id: value.id,
    title: value.title,
    description: typeof value.description === 'string' ? value.description : '',
    savedAt: value.savedAt,
    policy: value.policy,
    capacity: value.capacity,
    cacheItems: value.cacheItems,
    stats,
    configuration: {
      policy: value.policy,
      capacity: value.capacity,
      cacheLatencyMs: 5,
      originLatencyMs: 150,
      workloadMode: 'custom',
      requestSequence: [],
    },
    requests: [],
  });
}

function readEnvelope(value: unknown): SavedExperiment[] {
  if (Array.isArray(value)) {
    return value.map(migrateLegacyExperiment).filter((experiment): experiment is SavedExperiment => experiment !== null).slice(0, MAX_EXPERIMENTS);
  }
  if (!isRecord(value) || !Array.isArray(value.experiments)) return [];
  if (value.version === 1) {
    return value.experiments.map(migrateLegacyExperiment).filter((experiment): experiment is SavedExperiment => experiment !== null).slice(0, MAX_EXPERIMENTS);
  }
  if (value.version !== STORAGE_VERSION) return [];
  return value.experiments.map(parseSavedExperiment).filter((experiment): experiment is SavedExperiment => experiment !== null).slice(0, MAX_EXPERIMENTS);
}

export function readExperiments(storage: Pick<Storage, 'getItem'>): SavedExperiment[] {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return readEnvelope(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export function writeExperiments(storage: Pick<Storage, 'setItem'>, experiments: SavedExperiment[]): void {
  if (experiments.length > MAX_EXPERIMENTS || experiments.some(experiment => !parseSavedExperiment(experiment))) {
    throw new Error('Experiment data is invalid or exceeds the local storage limit.');
  }
  storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, experiments }));
}

export const experimentStorageVersion = STORAGE_VERSION;
