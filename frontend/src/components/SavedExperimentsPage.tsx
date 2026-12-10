import type { PageId } from './Sidebar';
import type { SavedExperiment } from '../utils/experiments';

interface Props {
  experiments: SavedExperiment[];
  onRemove: (id: string) => void;
  onNavigate: (page: PageId) => void;
}

export default function SavedExperimentsPage({ experiments, onRemove, onNavigate }: Props) {
  return (
    <div className="page-container saved-page">
      <div className="page-heading page-heading--row"><div><span className="eyebrow">Local library</span><h1>Saved experiments</h1><p>Snapshots are stored in this browser and stay available between visits.</p></div><button type="button" className="button button-primary" onClick={() => onNavigate('simulator')}>Open simulator <span aria-hidden="true">→</span></button></div>
      {!experiments.length ? <section className="empty-panel surface-card"><span className="empty-icon">◇</span><h2>No saved experiments yet</h2><p>Run a simulation, then choose “Save experiment” to keep a snapshot of its results here.</p><button type="button" className="button button-secondary" onClick={() => onNavigate('simulator')}>Go to simulator</button></section> : (
        <div className="saved-list">{experiments.map(experiment => <article className="saved-card surface-card" key={experiment.id}>
          <div className="saved-card-main"><span className={`policy-marker policy-marker--${experiment.policy.toLowerCase()}`} /><div><span className="saved-policy">{experiment.policy} POLICY</span><h2>{experiment.title}</h2><p>Saved {new Date(experiment.savedAt).toLocaleString()} · capacity {experiment.capacity} · {experiment.cacheItems} items resident</p></div></div>
          <div className="saved-metrics"><div><strong>{(experiment.stats.hitRatio * 100).toFixed(1)}%</strong><span>Hit ratio</span></div><div><strong>{experiment.stats.totalRequests}</strong><span>Requests</span></div><div><strong>{experiment.stats.evictions}</strong><span>Evictions</span></div></div>
          <button type="button" className="button button-quiet" onClick={() => onRemove(experiment.id)} aria-label={`Remove ${experiment.title}`}>Remove</button>
        </article>)}</div>
      )}
      <p className="saved-footnote">Experiments are saved locally; they are not uploaded or synchronized to a server.</p>
    </div>
  );
}
