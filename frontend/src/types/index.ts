export type Policy = 'LRU' | 'LFU' | 'FIFO';

export interface StartRequest {
  policy: Policy;
  capacity: number;
  cacheLatencyMs: number;
  originLatencyMs: number;
}

export interface RequestResult {
  hit: boolean;
  latencyMs: number;
  key: string;
}

export interface CacheItem {
  key: string;
  hitCount: number;
}

export interface CacheState {
  policy: Policy;
  capacity: number;
  items: CacheItem[];
}

export interface Stats {
  totalRequests: number;
  hits: number;
  misses: number;
  hitRatio: number;
  evictions: number;
  averageLatencyMs: number;
}

export interface ChangePolicyRequest {
  policy: Policy;
}

export interface ChangeCacheSizeRequest {
  capacity: number;
}

export interface CompareRequest {
  trafficMode: 'skewed' | 'uniform';
  requestCount: number;
  capacity: number;
  cacheLatencyMs?: number;
  originLatencyMs?: number;
}

export interface ComparePolicyResult {
  policy: Policy;
  hitRatio: number;
  hits: number;
  misses: number;
  evictions: number;
}

export interface CompareResult {
  results: ComparePolicyResult[];
}

export interface ChangeCacheSizeResult {
  status: string;
  capacity: number;
  evictions: number;
}
