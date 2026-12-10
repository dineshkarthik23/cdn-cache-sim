import { useState } from 'react';
import { runComparison } from '../api/client';
import type { ComparePolicyResult } from '../types';
import { LIMITS, validateInteger } from '../utils/validation';

function comparisonTakeaway(results: ComparePolicyResult[], mode: 'skewed' | 'uniform'): string | null {
  if (results.length === 0) return null;
  const ranked = [...results].sort((a, b) => b.hitRatio - a.hitRatio);
  const winner = ranked[0];
  const runnerUp = ranked[1];
  const trafficExplanation = mode === 'skewed'
    ? 'A few files stay popular, so remembering popularity or recent demand has something useful to work with.'
    : 'Each file gets a more even chance, so there is less repeat behavior for any policy to exploit.';
  if (!runnerUp || Math.abs(winner.hitRatio - runnerUp.hitRatio) < 0.000001) {
    const tiedPolicies = ranked.filter(result => Math.abs(result.hitRatio - winner.hitRatio) < 0.000001).map(result => result.policy).join(', ');
    return `Under ${mode} traffic, ${tiedPolicies} finished level at ${(winner.hitRatio * 100).toFixed(1)}%. ${trafficExplanation}`;
  }
  return `Under ${mode} traffic, ${winner.policy} led ${runnerUp.policy} by ${((winner.hitRatio - runnerUp.hitRatio) * 100).toFixed(1)} percentage points. ${trafficExplanation}`;
}

export default function ComparisonView() {
  const [mode, setMode] = useState<'skewed' | 'uniform'>('skewed');
  const [requestCount, setRequestCount] = useState(100);
  const [capacity, setCapacity] = useState(5);
  const [results, setResults] = useState<ComparePolicyResult[] | null>(null);
  const [resultMode, setResultMode] = useState<'skewed' | 'uniform' | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  async function handleRun() {
    const nextErrors: Record<string, string> = {};
    const countError = validateInteger(requestCount, 'Request count', LIMITS.comparisonRequests.min, LIMITS.comparisonRequests.max);
    if (countError) nextErrors.requestCount = countError;
    const capacityError = validateInteger(capacity, 'Capacity', LIMITS.capacity.min, LIMITS.capacity.max);
    if (capacityError) nextErrors.capacity = capacityError;
    setValidationErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setLoading(true);
    setError(null);
    try {
      const res = await runComparison({ trafficMode: mode, requestCount, capacity });
      setResults(res.results);
      setResultMode(mode);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const takeaway = results && resultMode ? comparisonTakeaway(results, resultMode) : null;

  return (
    <div className="page-container compare-page">
      <section className="page-heading compare-header">
        <div><span className="eyebrow">Benchmark workspace</span><h1>Compare policies</h1><p>Replay one generated workload against LRU, LFU, and FIFO. Your active simulator run remains unchanged.</p></div>
        <div className="compare-assurance"><span className="status-dot" /><span>Isolated benchmark</span><small>Does not change the active simulator</small></div>
      </section>

      <section className="surface-card compare-console">
        <div className="section-title compare-section-title"><div><span className="section-index">01</span><h2>Workload configuration</h2></div><span className="section-caption">Apply identical traffic to each policy</span></div>
        <div className="compare-controls">
          <label>
            <span>Traffic pattern</span>
            <select className="input-field" value={mode} onChange={event => setMode(event.target.value as 'skewed' | 'uniform')} disabled={loading}>
              <option value="skewed">Skewed — popular assets</option>
              <option value="uniform">Uniform — equal chance</option>
            </select>
          </label>
          <label>
            <span>Request count</span>
            <input type="number" min={LIMITS.comparisonRequests.min} max={LIMITS.comparisonRequests.max} className="input-field" value={requestCount} onChange={event => setRequestCount(Number(event.target.value))} disabled={loading} />
          </label>
          <label>
            <span>Cache capacity</span>
            <input type="number" min={LIMITS.capacity.min} max={LIMITS.capacity.max} className="input-field" value={capacity} onChange={event => setCapacity(Number(event.target.value))} disabled={loading} />
          </label>
          <button type="button" className="button button-primary" onClick={handleRun} disabled={loading}>
            {loading ? 'Running comparison…' : 'Run comparison'}
          </button>
        </div>
        {(validationErrors.requestCount || validationErrors.capacity) && (
          <div className="validation-summary" role="alert">
            {Object.values(validationErrors).map(message => <p key={message}>{message}</p>)}
          </div>
        )}
        {error && <p className="compare-error" role="alert">{error}</p>}
        {!results && !loading && (
          <div className="empty-state compare-empty">
            <strong>Choose a workload and run the benchmark.</strong>
            <p>Skewed traffic usually highlights frequency and recency differences.</p>
          </div>
        )}
        {loading && <div className="loading-state" role="status">Running three independent simulations…</div>}
      {results && (
        <>
          <div className="section-title compare-results-title"><div><span className="section-index">02</span><h2>Performance results</h2></div><span className="section-caption">Hit ratio · higher is better</span></div>
          <div className="comparison-chart" role="img" aria-label="Hit ratio comparison for LRU, LFU, and FIFO">
            {results.map(result => <div className="comparison-bar-row" key={result.policy}><span className={`policy-marker policy-marker--${result.policy.toLowerCase()}`} /><strong>{result.policy}</strong><div className="comparison-bar-track"><span className={`comparison-bar comparison-bar--${result.policy.toLowerCase()}`} style={{ width: `${Math.min(100, Math.max(0, result.hitRatio * 100))}%` }} /></div><b>{(result.hitRatio * 100).toFixed(1)}%</b></div>)}
          </div>
          <div className="compare-screen-grid">
            {results.map(result => (
              <article className="compare-screen" key={result.policy}>
                <header className="compare-screen-header"><span className={`policy-marker policy-marker--${result.policy.toLowerCase()}`} />{result.policy}<span>POLICY RESULT</span></header>
                <p className="compare-hit-label">HIT RATIO</p>
                <p className="compare-hit-value">{(result.hitRatio * 100).toFixed(1)}<small>%</small></p>
                <dl className="compare-screen-metrics">
                  <div><dt>HITS</dt><dd>{result.hits}</dd></div>
                  <div><dt>MISSES</dt><dd>{result.misses}</dd></div>
                  <div><dt>EVICTIONS</dt><dd>{result.evictions}</dd></div>
                </dl>
              </article>
            ))}
          </div>
          {takeaway && <div className="compare-takeaway"><span className="analysis-label">READOUT</span><p>{takeaway}</p></div>}
        </>
      )}
      </section>
    </div>
  );
}
