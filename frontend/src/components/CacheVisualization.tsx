import type { CacheState } from '../types';

interface Props {
  cache: CacheState | null;
}

export default function CacheVisualization({ cache }: Props) {
  if (!cache) {
    return (
      <section className="panel cache-panel">
        <div className="panel-heading"><div><span>Cache contents</span><small>Waiting for backend state</small></div></div>
        <div className="loading-state">Start a simulation to load cache state.</div>
      </section>
    );
  }

  return (
    <section className={`panel cache-panel cache-panel--${cache.policy.toLowerCase()}`}>
      <div className="panel-heading">
        <div><span>Cache contents</span><small>Backend snapshot · entries shown alphabetically</small></div>
        <div className="cache-summary">
          <span className="policy-badge">{cache.policy}</span>
          <span>{cache.items.length}/{cache.capacity}</span>
        </div>
      </div>
      <div className="capacity-track" aria-label={`${cache.items.length} of ${cache.capacity} cache slots used`}>
        <span style={{ width: `${Math.min(100, (cache.items.length / cache.capacity) * 100)}%` }} />
      </div>
      {cache.items.length === 0 ? (
        <div className="empty-state">
          <strong>Cache is empty</strong>
          <p>Send a batch to populate it.</p>
        </div>
      ) : (
        <div className="cache-grid" role="list" aria-label="Cache entries">
          {cache.items.map((item, index) => (
            <div key={item.key} className="cache-slot cache-slot--occupied" role="listitem">
              <span className="cache-slot-index">{String(index + 1).padStart(2, '0')}</span>
              <strong title={item.key}>{item.key}</strong>
              <small>{item.hitCount} {item.hitCount === 1 ? 'hit' : 'hits'}</small>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
