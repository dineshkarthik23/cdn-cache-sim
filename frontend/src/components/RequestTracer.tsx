import type { PageId } from './Sidebar';
import type { RequestFeedItem } from './RequestFeed';

interface Props {
  requests: RequestFeedItem[];
  active: boolean;
  onNavigate: (page: PageId) => void;
}

export default function RequestTracer({ requests, active, onNavigate }: Props) {
  const hits = requests.filter(request => request.hit).length;
  const misses = requests.length - hits;
  return (
    <div className="page-container tracer-page">
      <div className="page-heading page-heading--row"><div><span className="eyebrow">Session activity</span><h1>Request tracer</h1><p>Inspect the most recent request outcomes from the active simulation.</p></div><button type="button" className="button button-secondary" onClick={() => onNavigate('simulator')}>Back to simulator</button></div>
      <div className="tracer-summary">
        <div className="surface-card tracer-summary-card"><span>SESSION</span><strong>{active ? 'Active' : 'No active run'}</strong></div>
        <div className="surface-card tracer-summary-card"><span>RECENT REQUESTS</span><strong>{requests.length}</strong></div>
        <div className="surface-card tracer-summary-card"><span>HITS / MISSES</span><strong><i className="hit-text">{hits}</i><span> / </span><i className="miss-text">{misses}</i></strong></div>
      </div>
      <section className="surface-card tracer-table-wrap">
        <div className="section-title tracer-title"><div><span className="section-index">TRACE</span><h2>Latest requests</h2></div><span className="section-caption">Up to 50 · newest first</span></div>
        {requests.length ? <div className="table-scroll"><table className="tracer-table"><thead><tr><th>Result</th><th>Key</th><th>Latency</th><th>Outcome</th></tr></thead><tbody>{requests.map((request, index) => <tr key={request.id}><td className="trace-number">{String(index + 1).padStart(2, '0')}</td><td><code>{request.key}</code></td><td>{request.latencyMs} ms</td><td><span className={`result-chip ${request.hit ? 'result-chip--hit' : 'result-chip--miss'}`}>{request.hit ? 'Hit' : 'Miss'}</span></td></tr>)}</tbody></table></div> : <div className="empty-panel tracer-empty"><span className="empty-icon">⌁</span><h2>No requests to trace</h2><p>{active ? 'Send a request batch from the simulator to populate this view.' : 'Start a simulation and send requests to inspect their outcomes here.'}</p><button type="button" className="button button-primary" onClick={() => onNavigate('simulator')}>Open simulator <span aria-hidden="true">→</span></button></div>}
      </section>
      <p className="saved-footnote">Request details are kept in the current page session only. The backend response exposes key, hit/miss, and latency.</p>
    </div>
  );
}
