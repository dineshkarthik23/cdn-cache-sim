import { useEffect, useState } from 'react';
import { getHistory, getHistoryDetail } from '../api/client';
import type { RequestResult, RequestTraceSummary } from '../types';
import type { PageId } from './Sidebar';

interface Props {
  requests: RequestTraceSummary[];
  active: boolean;
  onNavigate: (page: PageId) => void;
}

function CacheStateDetail({ title, state }: { title: string; state: RequestResult['beforeCache'] }) {
  const items = state.evictionOrder.map(key => state.items.find(item => item.key === key)).filter(item => item !== undefined);
  return (
    <section className="trace-cache-state">
      <div className="trace-cache-heading"><strong>{title}</strong><span>{state.policy} · {items.length}/{state.capacity} occupied</span></div>
      {items.length ? (
        <ol>{items.map((item, index) => <li key={item.key}><span>{String(index + 1).padStart(2, '0')}</span><code>{item.key}</code><small>{item.hitCount} hits</small></li>)}</ol>
      ) : <p className="trace-cache-empty">No items in cache.</p>}
    </section>
  );
}

export default function RequestTracer({ requests, active, onNavigate }: Props) {
  const [history, setHistory] = useState<RequestTraceSummary[]>(requests);
  const [selectedSequence, setSelectedSequence] = useState<number | null>(null);
  const [detail, setDetail] = useState<RequestResult | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) {
      setHistory([]);
      setSelectedSequence(null);
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingHistory(true);
    setError(null);
    getHistory().then(result => {
      if (cancelled) return;
      setHistory(result.requests);
      setSelectedSequence(result.requests.at(-1)?.sequence ?? null);
    }).catch(historyError => {
      if (cancelled) return;
      setError((historyError as Error).message);
    }).finally(() => {
      if (!cancelled) setLoadingHistory(false);
    });
    return () => {
      cancelled = true;
    };
  }, [active]);

  useEffect(() => {
    if (!active || selectedSequence === null) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    getHistoryDetail(selectedSequence).then(result => {
      if (!cancelled) setDetail(result);
    }).catch(detailError => {
      if (!cancelled) setError((detailError as Error).message);
    }).finally(() => {
      if (!cancelled) setLoadingDetail(false);
    });
    return () => {
      cancelled = true;
    };
  }, [active, selectedSequence]);

  const visibleHistory = history.slice(-200);
  const hits = history.filter(request => request.hit).length;
  const misses = history.length - hits;
  const selectedSummary = history.find(request => request.sequence === selectedSequence);

  return (
    <div className="page-container tracer-page">
      <div className="page-heading page-heading--row"><div><span className="eyebrow">Session activity</span><h1>Request tracer</h1><p>Inspect request outcomes, actual cache transitions, and the policy decision behind each eviction.</p></div><button type="button" className="button button-secondary" onClick={() => onNavigate('simulator')}>Back to simulator</button></div>
      <div className="tracer-summary">
        <div className="surface-card tracer-summary-card"><span>SESSION</span><strong>{active ? 'Active' : 'No active run'}</strong></div>
        <div className="surface-card tracer-summary-card"><span>RECORDED REQUESTS</span><strong>{history.length}</strong></div>
        <div className="surface-card tracer-summary-card"><span>HITS / MISSES</span><strong><i className="hit-text">{hits}</i><span> / </span><i className="miss-text">{misses}</i></strong></div>
      </div>
      {error && <p className="compare-error" role="alert">{error}</p>}
      <section className="surface-card tracer-table-wrap">
        <div className="section-title tracer-title"><div><span className="section-index">TRACE</span><h2>Chronological request log</h2></div><span className="section-caption">Oldest first · latest 200 shown</span></div>
        {loadingHistory ? <div className="loading-state" role="status">Loading backend request history…</div> : visibleHistory.length ? (
          <div className="table-scroll">
            <table className="tracer-table">
              <thead><tr><th>Seq.</th><th>Request key</th><th>Policy</th><th>Result</th><th>Latency</th><th>Evicted item</th></tr></thead>
              <tbody>
                {visibleHistory.map(request => (
                  <tr key={request.sequence} className={request.sequence === selectedSequence ? 'tracer-row--selected' : ''}>
                    <td className="trace-number">{String(request.sequence).padStart(3, '0')}</td>
                    <td><button type="button" className="trace-select" aria-label={`Inspect request ${request.sequence}: ${request.key}`} onClick={() => setSelectedSequence(request.sequence)}><code>{request.key}</code></button></td>
                    <td>{request.policy}</td>
                    <td><span className={`result-chip ${request.hit ? 'result-chip--hit' : 'result-chip--miss'}`}>{request.hit ? 'Hit' : 'Miss'}</span></td>
                    <td>{request.latencyMs} ms</td>
                    <td>{request.evictedKey ? <code>{request.evictedKey}</code> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="empty-panel tracer-empty"><span className="empty-icon">⌁</span><h2>No requests to trace</h2><p>{active ? 'Start playback or step through a workload to populate this view.' : 'Start a simulation and send requests to inspect their outcomes here.'}</p><button type="button" className="button button-primary" onClick={() => onNavigate('simulator')}>Open simulator <span aria-hidden="true">→</span></button></div>}
      </section>
      {selectedSummary && (
        <section className="surface-card trace-inspector">
          <div className="section-title"><div><span className="section-index">DETAIL</span><h2>Request {selectedSummary.sequence}</h2></div>{loadingDetail && <span className="section-caption" role="status">Loading transition…</span>}</div>
          <div className="trace-request-summary">
            <div><span>Key</span><code>{selectedSummary.key}</code></div>
            <div><span>Outcome</span><strong className={selectedSummary.hit ? 'hit-text' : 'miss-text'}>{selectedSummary.hit ? 'Cache hit' : 'Cache miss'}</strong></div>
            <div><span>Latency</span><strong>{selectedSummary.latencyMs} ms</strong></div>
            <div><span>Policy</span><strong>{selectedSummary.policy}</strong></div>
          </div>
          {selectedSummary.evictedKey && (
            <div className="trace-eviction-detail"><strong>Evicted {selectedSummary.evictedKey}</strong><p>{selectedSummary.evictionReason}</p></div>
          )}
          {detail && detail.sequence === selectedSequence && (
            <div className="trace-cache-comparison">
              <CacheStateDetail title="Before request" state={detail.beforeCache} />
              <CacheStateDetail title="After request" state={detail.afterCache} />
            </div>
          )}
          {!loadingDetail && !detail && <p className="saved-footnote">The selected request transition is unavailable.</p>}
        </section>
      )}
      <p className="saved-footnote">History is held by the running backend session. Cache states in the inspector are replayed from recorded operations.</p>
    </div>
  );
}
