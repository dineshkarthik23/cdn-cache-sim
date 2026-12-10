import type { Stats } from '../types';

interface Props {
  stats: Stats | null;
}

export default function StatsPanel({ stats }: Props) {
  if (!stats) {
    return (
      <section className="panel stats-panel">
        <div className="panel-heading"><div><span>Statistics</span><small>Waiting for first snapshot</small></div></div>
        <div className="loading-state">Run requests to see performance metrics.</div>
      </section>
    );
  }

  const tiles = [
    ['Requests', stats.totalRequests],
    ['Hits', stats.hits],
    ['Misses', stats.misses],
    ['Hit ratio', `${(stats.hitRatio * 100).toFixed(1)}%`],
    ['Evictions', stats.evictions],
    ['Avg latency', `${stats.averageLatencyMs.toFixed(1)} ms`],
  ] as const;

  return (
    <section className="panel stats-panel">
      <div className="panel-heading"><div><span>Statistics</span><small>Current simulation</small></div></div>
      <div className="stats-grid">
        {tiles.map(([label, value]) => (
          <div className="stat-card" key={label}>
            <strong>{value}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
