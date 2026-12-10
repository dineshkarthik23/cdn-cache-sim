import type { PageId } from './Sidebar';
import type { SavedExperiment } from '../utils/experiments';

interface Props {
  active: boolean;
  experiments: SavedExperiment[];
  onNavigate: (page: PageId) => void;
  onSave: () => void;
  canSave: boolean;
}

const policies = [
  { code: 'LRU', name: 'Least recently used', summary: 'Evicts the item that has gone the longest without a request.', detail: 'A practical choice when recent demand is a strong signal of near-future demand.', tone: 'lru' },
  { code: 'LFU', name: 'Least frequently used', summary: 'Evicts the item with the fewest recorded accesses.', detail: 'Useful when a stable set of popular items should remain available.', tone: 'lfu' },
  { code: 'FIFO', name: 'First in, first out', summary: 'Evicts the item that entered the cache earliest.', detail: 'A simple baseline that ignores request frequency and recency.', tone: 'fifo' },
];

export default function OverviewPage({ active, experiments, onNavigate, onSave, canSave }: Props) {
  return (
    <div className="page-container overview-page">
      <section className="overview-hero">
        <div className="hero-copy">
          <span className="eyebrow">Cache performance lab</span>
          <h1>Make cache behavior<br />measurable.</h1>
          <p>Explore how eviction policies respond to real request patterns. Run a simulation, compare outcomes, and understand the trade-offs behind every cache hit.</p>
          <div className="hero-actions">
            <button type="button" className="button button-primary" onClick={() => onNavigate('simulator')}>Start a simulation <span aria-hidden="true">→</span></button>
            <button type="button" className="button button-secondary" onClick={() => onNavigate('compare')}>Compare policies</button>
          </div>
          {active && <div className="hero-active-note"><span className="status-dot" /> A simulation is currently active. Continue in Simulator or save a snapshot.</div>}
          {canSave && <button type="button" className="text-link hero-save-link" onClick={onSave}>Save current experiment</button>}
        </div>
        <div className="hero-visual" aria-label="Conceptual cache request flow">
          <div className="flow-label">REQUEST FLOW <span>01 — 03</span></div>
          <div className="flow-node"><span className="flow-node-icon">01</span><div><strong>Incoming request</strong><small>asset / stylesheet.css</small></div><span className="flow-arrow">↓</span></div>
          <div className="flow-node flow-node--cache"><span className="flow-node-icon">02</span><div><strong>Cache lookup</strong><small>policy decides what stays</small></div><span className="flow-arrow">↓</span></div>
          <div className="flow-outcomes"><div><span className="outcome-mark outcome-mark--hit">✓</span><strong>Hit</strong><small>Serve from cache</small></div><div><span className="outcome-mark outcome-mark--miss">↗</span><strong>Miss</strong><small>Fetch from origin</small></div></div>
        </div>
      </section>

      <section className="overview-section">
        <div className="section-title"><div><span className="section-index">01</span><h2>Choose a direction</h2></div><span className="section-caption">A practical toolkit for understanding cache behavior</span></div>
        <div className="quick-links">
          <button type="button" className="quick-link-card" onClick={() => onNavigate('simulator')}><span className="quick-link-number">01</span><strong>Run a simulation</strong><p>Configure capacity and latency, then send a workload through the cache.</p><span className="quick-link-arrow">Open simulator →</span></button>
          <button type="button" className="quick-link-card" onClick={() => onNavigate('compare')}><span className="quick-link-number">02</span><strong>Benchmark policies</strong><p>Replay the same workload against LRU, LFU, and FIFO side by side.</p><span className="quick-link-arrow">Compare results →</span></button>
          <button type="button" className="quick-link-card" onClick={() => onNavigate('learn')}><span className="quick-link-number">03</span><strong>Learn the fundamentals</strong><p>Understand the rules each policy follows and when they are useful.</p><span className="quick-link-arrow">Explore concepts →</span></button>
        </div>
      </section>

      <section className="overview-section">
        <div className="section-title"><div><span className="section-index">02</span><h2>Three policies, different trade-offs</h2></div><button type="button" className="text-link" onClick={() => onNavigate('learn')}>Learn more <span aria-hidden="true">→</span></button></div>
        <div className="policy-overview-grid">
          {policies.map(item => <article className={`policy-overview-card policy-overview-card--${item.tone}`} key={item.code}>
            <div className="policy-card-top"><span className="policy-code">{item.code}</span><span className="policy-type">EVICTION POLICY</span></div>
            <h3>{item.name}</h3><p>{item.summary}</p><small>{item.detail}</small>
          </article>)}
        </div>
      </section>

      <section className="overview-section overview-bottom">
        <div className="feature-note"><span className="feature-mark">✓</span><div><strong>Understand the full request path</strong><p>Watch cache contents, hit ratio, latency, and recent requests update as the backend processes your workload.</p></div><button type="button" className="text-link" onClick={() => onNavigate('tracer')}>View request tracer →</button></div>
        <div className="recent-saves">
          <div className="section-title"><div><span className="section-index">03</span><h2>Recently saved</h2></div><button type="button" className="text-link" onClick={() => onNavigate('saved')}>View all <span aria-hidden="true">→</span></button></div>
          {experiments.length ? <div className="recent-experiment-list">{experiments.slice(0, 3).map(item => <div className="recent-experiment" key={item.id}><span className={`policy-marker policy-marker--${item.policy.toLowerCase()}`} /><div><strong>{item.title}</strong><small>{new Date(item.savedAt).toLocaleString()}</small></div><span>{(item.stats.hitRatio * 100).toFixed(1)}% hit ratio</span></div>)}</div> : <p className="muted-copy">Saved snapshots will appear here after you run and save an experiment.</p>}
        </div>
      </section>
    </div>
  );
}
