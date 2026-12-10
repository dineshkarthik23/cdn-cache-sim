export type Policy = 'LRU' | 'LFU' | 'FIFO';
export type WorkloadMode = 'uniform' | 'skewed' | 'sequential' | 'repeating' | 'burst' | 'custom';

export interface StartRequest {
  policy: Policy;
  capacity: number;
  cacheLatencyMs: number;
  originLatencyMs: number;
}

export interface RequestResult {
  sequence: number;
  hit: boolean;
  latencyMs: number;
  key: string;
  policy: Policy;
  evictedKey?: string;
  evictionReason?: string;
  beforeCache: CacheState;
  afterCache: CacheState;
  stats: Stats;
}

export interface RequestTraceSummary {
  sequence: number;
  key: string;
  policy: Policy;
  hit: boolean;
  latencyMs: number;
  evictedKey?: string;
  evictionReason?: string;
}

export interface CacheItem {
  key: string;
  hitCount: number;
}

export interface CacheState {
  policy: Policy;
  capacity: number;
  items: CacheItem[];
  evictionOrder: string[];
}

export interface Stats {
  totalRequests: number;
  hits: number;
  misses: number;
  hitRatio: number;
  missRatio: number;
  evictions: number;
  averageLatencyMs: number;
}

export interface WorkloadRequest {
  trafficMode: WorkloadMode;
  requestCount: number;
  workingSetSize?: number;
  burstSize?: number;
  keys?: string[];
}

export interface WorkloadResult {
  trafficMode: WorkloadMode;
  requestCount: number;
  keys: string[];
}

export interface RequestHistory {
  requests: RequestTraceSummary[];
  total: number;
}

export interface StepBackResult {
  cache: CacheState;
  stats: Stats;
}

export interface ChangePolicyRequest {
  policy: Policy;
}

export interface ChangeCacheSizeRequest {
  capacity: number;
}

export interface CompareRequest {
  trafficMode: WorkloadMode;
  requestCount: number;
  capacity: number;
  cacheLatencyMs?: number;
  originLatencyMs?: number;
  workingSetSize?: number;
  burstSize?: number;
  keys?: string[];
}

export interface ComparePolicyResult {
  policy: Policy;
  hitRatio: number;
  hits: number;
  misses: number;
  missRatio: number;
  evictions: number;
  averageLatencyMs: number;
}

export interface CompareResult {
  results: ComparePolicyResult[];
  trafficMode: WorkloadMode;
  requestCount: number;
}

export interface ChangeCacheSizeResult {
  status: string;
  capacity: number;
  evictions: number;
  evictedKeys: string[];
  evictionReason?: string;
  cache: CacheState;
  stats: Stats;
}
