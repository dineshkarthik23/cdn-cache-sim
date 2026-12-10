import type { CacheState, Stats } from '../types';

export function cacheSnapshotsEqual(left: CacheState | null, right: CacheState): boolean {
  return Boolean(
    left
    && left.policy === right.policy
    && left.capacity === right.capacity
    && left.evictionOrder.length === right.evictionOrder.length
    && left.evictionOrder.every((key, index) => key === right.evictionOrder[index])
    && left.items.length === right.items.length
    && left.items.every((item, index) => (
      item.key === right.items[index]?.key
      && item.hitCount === right.items[index]?.hitCount
    )),
  );
}

export function statsSnapshotsEqual(left: Stats | null, right: Stats): boolean {
  return Boolean(
    left
    && left.totalRequests === right.totalRequests
    && left.hits === right.hits
    && left.misses === right.misses
    && left.hitRatio === right.hitRatio
    && left.missRatio === right.missRatio
    && left.evictions === right.evictions
    && left.averageLatencyMs === right.averageLatencyMs,
  );
}
