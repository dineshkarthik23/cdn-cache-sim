import type { CacheState } from '../types';

interface Props {
  cache: CacheState | null;
}

export default function CacheVisualization({ cache }: Props) {
  if (!cache) {
    return (
      <div className="panel">
        <p className="empty-state">Start a simulation to see cache state.</p>
      </div>
    );
  }

  const { policy, capacity, items } = cache;
  const fillPct = Math.min(100, (items.length / capacity) * 100);

  return (
    <div className="panel">
      <div className="cache-header">
        <span className="panel-title">Cache contents</span>
        <div className="cache-meta">
          <span className="badge">{policy}</span>
          <span className="cache-count">{items.length} / {capacity}</span>
        </div>
      </div>

      {/* Full-width capacity bar — no padding, bleeds to edges */}
      <div className="capacity-bar-track">
        <div className="capacity-bar-fill" style={{ width: `${fillPct}%` }} />
      </div>

      {items.length === 0 ? (
        <p className="empty-state">Cache is empty.</p>
      ) : (
        <ul className="cache-list">
          {items.map(item => (
            <li key={item.key} className="cache-item">
              <span className="cache-item-key">{item.key}</span>
              <span className="cache-item-hits">
                {item.hitCount}&thinsp;{item.hitCount === 1 ? 'hit' : 'hits'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
