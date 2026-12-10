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
    <div className="compare-page">
      <section className="compare-header">
        <div>
          <span className="eyebrow">Head-to-head benchmark</span>
          <h1>Compare eviction policies</h1>
        </div>
        <p>One generated request sequence is replayed against LRU, LFU, and FIFO. Your active simulation is unchanged.</p>
      </section>

      <section className="panel compare-console">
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
          <button type="button" className="btn btn-primary" onClick={handleRun} disabled={loading}>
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
          <div className="compare-screen-grid">
            {results.map(result => (
              <article className="compare-screen" key={result.policy}>
                <header className="compare-screen-header">SIM // {result.policy}<span>ACTIVE READOUT</span></header>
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
          {takeaway && <p className="compare-takeaway">ANALYSIS // {takeaway}</p>}
        </>
      )}
      </section>
    </div>
  );
}
