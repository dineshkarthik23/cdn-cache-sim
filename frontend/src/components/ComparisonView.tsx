import { useState } from 'react';
import { runComparison } from '../api/client';
import type { ComparePolicyResult } from '../types';
import ParameterGuide from './ParameterGuide';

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

  async function handleRun() {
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
    <div className="panel compare-console">
      <div className="compare-controls">
        <div className="compare-field">
          <label className="field-label">TRAFFIC MODE</label>
          <select className="input-field" value={mode} onChange={e => setMode(e.target.value as 'skewed' | 'uniform')} disabled={loading}>
            <option value="skewed">SKEWED</option><option value="uniform">UNIFORM</option>
          </select>
        </div>
        <div className="compare-field">
          <label className="field-label">REQUEST COUNT</label>
          <input type="number" min={1} max={10000} className="input-field" value={requestCount} onChange={e => setRequestCount(Number(e.target.value))} disabled={loading} />
        </div>
        <div className="compare-field">
          <label className="field-label">BAY CAPACITY</label>
          <input type="number" min={1} className="input-field" value={capacity} onChange={e => setCapacity(Number(e.target.value))} disabled={loading} />
        </div>
        <div className="compare-field compare-field--action">
          <label className="field-label">COMMAND</label>
          <button className="btn btn-primary" onClick={handleRun} disabled={loading}>{loading ? 'RUNNING...' : 'EXECUTE'}</button>
        </div>
      </div>
      <div className="compare-parameter-guide"><ParameterGuide topic="comparisonTraffic" /></div>
      <p className="compare-intro">SYS:// ONE FIXED KEY SEQUENCE REPLAYED THROUGH THREE INDEPENDENT EVICTION MODULES. ACTIVE SIMULATION UNCHANGED.</p>
      {error && <p className="compare-error">SYS ERROR: {error}</p>}
      {!results && !loading && <p className="compare-empty">AWAITING EXECUTION COMMAND.</p>}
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
    </div>
  );
}
