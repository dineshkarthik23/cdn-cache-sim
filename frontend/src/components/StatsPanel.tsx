import type { Stats } from '../types';

interface TrendPoint {
  sequence: number;
  hitRatio: number;
  missRatio: number;
  averageLatencyMs: number;
}

interface Props {
  stats: Stats | null;
  trend: TrendPoint[];
}

function ratioPolyline(points: TrendPoint[], field: 'hitRatio' | 'missRatio'): string {
  if (points.length < 2) return '';
  return points.map((point, index) => {
    const x = (index / (points.length - 1)) * 100;
    const y = 44 - Math.max(0, Math.min(1, point[field])) * 40;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

function latencyPolyline(points: TrendPoint[]): string {
  if (points.length < 2) return '';
  const maximum = Math.max(1, ...points.map(point => point.averageLatencyMs));
  return points.map((point, index) => {
    const x = (index / (points.length - 1)) * 100;
    const y = 44 - (point.averageLatencyMs / maximum) * 40;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

export default function StatsPanel({ stats, trend }: Props) {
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
    ['Miss ratio', `${(stats.missRatio * 100).toFixed(1)}%`],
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
      <div className="performance-trend">
        <div className="performance-trend-heading">
          <strong>Hit / miss trend</strong>
          <span>Last {trend.length} requests</span>
        </div>
        {trend.length < 2 ? (
          <p className="trend-empty">A second request is needed to show a trend.</p>
        ) : (
          <>
            <svg className="trend-chart" viewBox="0 0 100 48" role="img" aria-label="Cumulative hit and miss ratio trend">
              <polyline className="trend-line trend-line--hit" points={ratioPolyline(trend, 'hitRatio')} />
              <polyline className="trend-line trend-line--miss" points={ratioPolyline(trend, 'missRatio')} />
            </svg>
            <div className="trend-legend"><span><i className="trend-legend-hit" />Hit ratio</span><span><i className="trend-legend-miss" />Miss ratio</span></div>
            <div className="performance-trend-heading latency-trend-heading"><strong>Average latency</strong><span>ms by request</span></div>
            <svg className="trend-chart trend-chart--latency" viewBox="0 0 100 48" role="img" aria-label="Average request latency trend">
              <polyline className="trend-line trend-line--latency" points={latencyPolyline(trend)} />
            </svg>
          </>
        )}
      </div>
    </section>
  );
}
