import type { CacheState, RequestResult } from '../types';

interface Props {
  cache: CacheState | null;
  lastRequest: RequestResult | null;
  resizeEvent: { id: number; evictedKeys: string[]; evictionReason?: string } | null;
}

const MAX_VISIBLE_SLOTS = 100;

export default function CacheVisualization({ cache, lastRequest, resizeEvent }: Props) {
  if (!cache) {
    return (
      <section className="panel cache-panel">
        <div className="panel-heading"><div><span>Cache memory</span><small>Waiting for backend state</small></div></div>
        <div className="loading-state">Start a simulation to load cache state.</div>
      </section>
    );
  }

  const itemsByKey = new Map(cache.items.map(item => [item.key, item]));
  const orderedItems = cache.evictionOrder.map(key => itemsByKey.get(key)).filter(item => item !== undefined);
  const slotCount = Math.min(cache.capacity, MAX_VISIBLE_SLOTS);
  const inserted = Boolean(
    lastRequest
    && !lastRequest.hit
    && lastRequest.afterCache.items.some(item => item.key === lastRequest.key)
    && !lastRequest.beforeCache.items.some(item => item.key === lastRequest.key),
  );
  const evictedKeys = resizeEvent?.evictedKeys ?? (lastRequest?.evictedKey ? [lastRequest.evictedKey] : []);
  const evictionReason = resizeEvent?.evictionReason ?? lastRequest?.evictionReason;

  return (
    <section className={`panel cache-panel cache-panel--${cache.policy.toLowerCase()}`}>
      <div className="panel-heading">
        <div><span>Cache memory</span><small>Backend eviction priority · first slot is next to be evicted</small></div>
        <div className="cache-summary">
          <span className="policy-badge">{cache.policy}</span>
          <span>{cache.items.length}/{cache.capacity} occupied</span>
        </div>
      </div>
      <div className="capacity-track" aria-label={`${cache.items.length} of ${cache.capacity} cache slots used`}>
        <span style={{ width: `${Math.min(100, (cache.items.length / cache.capacity) * 100)}%` }} />
      </div>
      {lastRequest && (
        <div className={`cache-current-request ${lastRequest.hit ? 'cache-current-request--hit' : 'cache-current-request--miss'}`} role="status">
          <span className={`result-chip ${lastRequest.hit ? 'result-chip--hit' : 'result-chip--miss'}`}>{lastRequest.hit ? 'Hit' : 'Miss'}</span>
          <span>Current request</span>
          <code>{lastRequest.key}</code>
          <span className="cache-current-latency">{lastRequest.latencyMs} ms</span>
        </div>
      )}
      {evictedKeys.length > 0 && (
        <div
          key={resizeEvent ? `resize-${resizeEvent.id}` : `request-${lastRequest?.sequence ?? 0}`}
          className="cache-eviction-notice"
          role="status"
        >
          <div><span>Evicted</span>{evictedKeys.map(key => <code className="cache-evicted-item" key={key}>{key}</code>)}</div>
          {evictionReason && <p>{evictionReason}</p>}
        </div>
      )}
      {cache.items.length === 0 && (
        <div className="empty-state cache-empty-state">
          <strong>Cache is empty</strong>
          <p>Step through a workload to fill the available slots.</p>
        </div>
      )}
      <div className="cache-grid" role="list" aria-label={`Cache slots in ${cache.policy} eviction order`}>
        {Array.from({ length: slotCount }, (_, index) => {
          const item = orderedItems[index];
          const isCurrent = Boolean(item && lastRequest?.key === item.key);
          const isInserted = Boolean(item && inserted && lastRequest?.key === item.key);
          return (
            <div key={item?.key ?? `empty-${index}`} className={`cache-slot ${item ? 'cache-slot--occupied' : ''} ${isCurrent ? 'cache-slot--current' : ''} ${isInserted ? 'cache-slot--inserted' : ''}`} role="listitem" aria-label={item ? `Slot ${index + 1}, ${item.key}, ${item.hitCount} hits` : `Slot ${index + 1}, empty`}>
              <span className="cache-slot-index">SLOT {String(index + 1).padStart(2, '0')}</span>
              {item ? <><strong title={item.key}>{item.key}</strong><small>{item.hitCount} {item.hitCount === 1 ? 'hit' : 'hits'}</small></> : <span className="cache-slot-empty">Available</span>}
            </div>
          );
        })}
      </div>
      {(cache.capacity > slotCount || orderedItems.length > slotCount) && (
        <p className="cache-window-note">
          Showing the first {slotCount} slots. {orderedItems.length > slotCount ? `${orderedItems.length - slotCount} occupied slots` : `${cache.capacity - slotCount} additional slots`} are outside this view.
        </p>
      )}
      <div className="cache-capacity-summary">
        <span><strong>{cache.capacity - cache.items.length}</strong> available</span>
        <span><strong>{cache.items.length}</strong> occupied</span>
      </div>
    </section>
  );
}
