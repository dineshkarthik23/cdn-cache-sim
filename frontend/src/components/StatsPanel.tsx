import type { Stats } from '../types';

interface Props {
  stats: Stats | null;
}

const pct  = (n: number) => `${(n * 100).toFixed(1)}%`;
const fmt0 = (n: number) => String(n);
const ms   = (n: number) => `${n.toFixed(1)}`;

export default function StatsPanel({ stats }: Props) {
  if (!stats) {
    return (
      <div className="panel panel--stats">
        <p className="empty-state">Start a simulation to see statistics.</p>
      </div>
    );
  }

  const tiles: { label: string; value: string; accent?: boolean }[] = [
    { label: 'Total requests',  value: fmt0(stats.totalRequests) },
    { label: 'Hits',            value: fmt0(stats.hits),             accent: true },
    { label: 'Hit ratio',       value: pct(stats.hitRatio),          accent: true },
    { label: 'Misses',          value: fmt0(stats.misses) },
    { label: 'Evictions',       value: fmt0(stats.evictions) },
    { label: 'Avg latency ms',  value: ms(stats.averageLatencyMs) },
  ];

  return (
    <div className="panel panel--stats">
      <div className="panel-title-row">
        <span className="panel-title">Statistics</span>
      </div>
      <div className="stats-grid">
        {tiles.map(t => (
          <div key={t.label} className={`stat-tile${t.accent ? ' stat-tile--accent' : ''}`}>
            <span className="stat-value">{t.value}</span>
            <span className="stat-label">{t.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
