import { useState } from 'react';
import { runComparison } from '../api/client';
import type { ComparePolicyResult, WorkloadMode } from '../types';
import { LIMITS, parseCustomKeys, validateCustomKeys, validateInteger } from '../utils/validation';
import { benchmarkCsv, benchmarkReport, downloadFile, safeFilename } from '../utils/exports';

const WORKLOAD_DESCRIPTIONS: Record<WorkloadMode, string> = {
  uniform: 'All keys have an equal chance of appearing.',
  skewed: 'Popular assets recur more frequently.',
  sequential: 'Every request moves to the next new key.',
  repeating: 'A configurable working set cycles through the cache.',
  burst: 'Requests arrive in bursts for a rotating hot asset.',
  custom: 'Use the exact same supplied sequence for all three policies.',
};

function policyWinners(results: ComparePolicyResult[], selector: (result: ComparePolicyResult) => number, descending: boolean): string[] {
  if (results.length === 0) return [];
  const sorted = [...results].sort((a, b) => descending ? selector(b) - selector(a) : selector(a) - selector(b));
  const best = selector(sorted[0]);
  return sorted.filter(result => Math.abs(selector(result) - best) < 0.000001).map(result => result.policy);
}

function comparisonTakeaway(results: ComparePolicyResult[], mode: WorkloadMode, requestCount: number): string | null {
  if (results.length === 0) return null;
  const hitWinners = policyWinners(results, result => result.hitRatio, true);
  const latencyWinners = policyWinners(results, result => result.averageLatencyMs, false);
  const hitReadout = hitWinners.length === results.length
    ? 'All three policies finished with the same hit ratio.'
    : `${hitWinners.join(', ')} had the highest hit ratio.`;
  const latencyReadout = latencyWinners.length === results.length
    ? 'Average latency was tied across policies.'
    : `${latencyWinners.join(', ')} had the lowest average latency.`;
  return `For this ${mode} workload (${requestCount} requests), ${hitReadout} ${latencyReadout} Results describe only this sequence; another workload can produce a different outcome.`;
}

function MetricComparison({ results }: { results: ComparePolicyResult[] }) {
  const metrics = [
    { key: 'hitRatio', label: 'Hit ratio', note: 'Higher is better', value: (result: ComparePolicyResult) => result.hitRatio, format: (value: number) => `${(value * 100).toFixed(1)}%` },
    { key: 'evictions', label: 'Evictions', note: 'Fewer is better', value: (result: ComparePolicyResult) => result.evictions, format: (value: number) => String(value) },
    { key: 'averageLatencyMs', label: 'Average latency', note: 'Lower is better', value: (result: ComparePolicyResult) => result.averageLatencyMs, format: (value: number) => `${value.toFixed(1)} ms` },
  ];

  return (
    <div className="comparison-metrics">
      {metrics.map(metric => {
        const maximum = Math.max(1, ...results.map(metric.value));
        return (
          <section className="comparison-metric" key={metric.key}>
            <div className="comparison-metric-heading"><strong>{metric.label}</strong><span>{metric.note}</span></div>
            {results.map(result => {
              const value = metric.value(result);
              return (
                <div className="comparison-bar-row" key={`${metric.key}-${result.policy}`}>
                  <span className={`policy-marker policy-marker--${result.policy.toLowerCase()}`} />
                  <strong>{result.policy}</strong>
                  <div className="comparison-bar-track"><span className={`comparison-bar comparison-bar--${result.policy.toLowerCase()}`} style={{ width: `${Math.min(100, Math.max(value === 0 ? 0 : 2, (value / maximum) * 100))}%` }} /></div>
                  <b>{metric.format(value)}</b>
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

export default function ComparisonView() {
  const [mode, setMode] = useState<WorkloadMode>('skewed');
  const [requestCount, setRequestCount] = useState(100);
  const [capacity, setCapacity] = useState(5);
  const [workingSetSize, setWorkingSetSize] = useState(3);
  const [burstSize, setBurstSize] = useState(5);
  const [customSequence, setCustomSequence] = useState('');
  const [cacheLatency, setCacheLatency] = useState(5);
  const [originLatency, setOriginLatency] = useState(150);
  const [results, setResults] = useState<ComparePolicyResult[] | null>(null);
  const [resultMode, setResultMode] = useState<WorkloadMode | null>(null);
  const [resultCount, setResultCount] = useState(0);
  const [resultCapacity, setResultCapacity] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const customKeys = parseCustomKeys(customSequence);
  const effectiveCount = mode === 'custom' ? customKeys.length : requestCount;

  async function handleRun() {
    const nextErrors: Record<string, string> = {};
    const countError = validateInteger(effectiveCount, 'Request count', LIMITS.comparisonRequests.min, LIMITS.comparisonRequests.max);
    if (countError) nextErrors.requestCount = countError;
    const capacityError = validateInteger(capacity, 'Capacity', LIMITS.capacity.min, LIMITS.capacity.max);
    if (capacityError) nextErrors.capacity = capacityError;
    const cacheLatencyError = validateInteger(cacheLatency, 'Cache hit latency', LIMITS.latency.min, LIMITS.latency.max);
    if (cacheLatencyError) nextErrors.cacheLatency = cacheLatencyError;
    const originLatencyError = validateInteger(originLatency, 'Origin miss latency', LIMITS.latency.min, LIMITS.latency.max);
    if (originLatencyError) nextErrors.originLatency = originLatencyError;
    if (mode === 'repeating' || mode === 'burst') {
      const workingSetError = validateInteger(workingSetSize, 'Working set size', 1, 9);
      if (workingSetError) nextErrors.workingSetSize = workingSetError;
    }
    if (mode === 'burst') {
      const burstError = validateInteger(burstSize, 'Burst length', 1, effectiveCount);
      if (burstError) nextErrors.burstSize = burstError;
    }
    if (mode === 'custom') {
      const customError = validateCustomKeys(customKeys, LIMITS.comparisonRequests.max);
      if (customError) nextErrors.customSequence = customError;
    }
    setValidationErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setLoading(true);
    setError(null);
    try {
      const result = await runComparison({
        trafficMode: mode,
        requestCount: effectiveCount,
        capacity,
        cacheLatencyMs: cacheLatency,
        originLatencyMs: originLatency,
        ...(mode === 'repeating' || mode === 'burst' ? { workingSetSize } : {}),
        ...(mode === 'burst' ? { burstSize } : {}),
        ...(mode === 'custom' ? { keys: customKeys } : {}),
      });
      setResults(result.results);
      setResultMode(result.trafficMode);
      setResultCount(result.requestCount);
      setResultCapacity(capacity);
    } catch (comparisonError) {
      setError((comparisonError as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const takeaway = results && resultMode ? comparisonTakeaway(results, resultMode, resultCount) : null;
  const hitWinners = results ? policyWinners(results, result => result.hitRatio, true) : [];
  const latencyWinners = results ? policyWinners(results, result => result.averageLatencyMs, false) : [];

  function exportBenchmarkCsv() {
    if (!results || !resultMode) return;
    downloadFile(`${safeFilename(resultMode)}-benchmark.csv`, benchmarkCsv({
      workloadMode: resultMode,
      requestCount: resultCount,
      capacity: resultCapacity,
      results,
    }), 'text/csv;charset=utf-8');
  }

  function exportBenchmarkReport() {
    if (!results || !resultMode) return;
    downloadFile(`${safeFilename(resultMode)}-benchmark-report.md`, benchmarkReport({
      workloadMode: resultMode,
      requestCount: resultCount,
      capacity: resultCapacity,
      results,
    }), 'text/markdown;charset=utf-8');
  }

  return (
    <div className="page-container compare-page">
      <section className="page-heading compare-header">
        <div><span className="eyebrow">Benchmark workspace</span><h1>Compare policies</h1><p>Replay one identical workload against LRU, LFU, and FIFO. The active simulator run remains unchanged.</p></div>
        <div className="compare-assurance"><span className="status-dot" /><span>Isolated benchmark</span><small>One generated sequence · three policies</small></div>
      </section>

      <section className="surface-card compare-console">
        <div className="section-title compare-section-title"><div><span className="section-index">01</span><h2>Workload configuration</h2></div><span className="section-caption">Apply identical traffic to each policy</span></div>
        <div className="compare-controls">
          <label>
            <span>Traffic pattern</span>
            <select className="input-field" value={mode} onChange={event => setMode(event.target.value as WorkloadMode)} disabled={loading}>
              <option value="uniform">Uniform traffic</option>
              <option value="skewed">Skewed traffic</option>
              <option value="sequential">Sequential requests</option>
              <option value="repeating">Repeating working set</option>
              <option value="burst">Burst traffic</option>
              <option value="custom">Custom sequence</option>
            </select>
            <small>{WORKLOAD_DESCRIPTIONS[mode]}</small>
          </label>
          <label>
            <span>{mode === 'custom' ? 'Sequence length' : 'Request count'}</span>
            <input type="number" min={LIMITS.comparisonRequests.min} max={LIMITS.comparisonRequests.max} className="input-field" value={effectiveCount} onChange={event => setRequestCount(Number(event.target.value))} disabled={loading || mode === 'custom'} />
          </label>
          <label>
            <span>Cache capacity</span>
            <input type="number" min={LIMITS.capacity.min} max={LIMITS.capacity.max} className="input-field" value={capacity} onChange={event => setCapacity(Number(event.target.value))} disabled={loading} />
          </label>
          {(mode === 'repeating' || mode === 'burst') && (
            <label>
              <span>Working set size</span>
              <input type="number" min={1} max={9} className="input-field" value={workingSetSize} onChange={event => setWorkingSetSize(Number(event.target.value))} disabled={loading} />
            </label>
          )}
          {mode === 'burst' && (
            <label>
              <span>Requests per burst</span>
              <input type="number" min={1} max={LIMITS.comparisonRequests.max} className="input-field" value={burstSize} onChange={event => setBurstSize(Number(event.target.value))} disabled={loading} />
            </label>
          )}
          <label>
            <span>Hit latency (ms)</span>
            <input type="number" min={0} max={LIMITS.latency.max} className="input-field" value={cacheLatency} onChange={event => setCacheLatency(Number(event.target.value))} disabled={loading} />
          </label>
          <label>
            <span>Miss latency (ms)</span>
            <input type="number" min={0} max={LIMITS.latency.max} className="input-field" value={originLatency} onChange={event => setOriginLatency(Number(event.target.value))} disabled={loading} />
          </label>
          <button type="button" className="button button-primary" onClick={handleRun} disabled={loading}>
            {loading ? 'Running comparison…' : 'Run comparison'}
          </button>
        </div>
        {mode === 'custom' && (
          <label className="compare-custom-input">
            <span>Request keys</span>
            <textarea className="input-field workload-textarea" value={customSequence} onChange={event => setCustomSequence(event.target.value)} disabled={loading} placeholder={'index.html\nlogo.png\nindex.html'} rows={4} />
            <small>Separate keys with commas or new lines. Up to {LIMITS.comparisonRequests.max} requests.</small>
          </label>
        )}
        {Object.keys(validationErrors).length > 0 && (
          <div className="validation-summary" role="alert">
            {Object.values(validationErrors).map(message => <p key={message}>{message}</p>)}
          </div>
        )}
        {error && <p className="compare-error" role="alert">{error}</p>}
        {!results && !loading && (
          <div className="empty-state compare-empty">
            <strong>Choose a workload and run the benchmark.</strong>
            <p>Every policy receives the same request sequence; results are specific to this workload.</p>
          </div>
        )}
        {loading && <div className="loading-state" role="status">Replaying one sequence in three isolated caches…</div>}
        {results && (
          <>
            <div className="section-title compare-results-title">
              <div><span className="section-index">02</span><h2>Performance results</h2></div>
              <span className="section-caption">{resultCount} requests · {resultMode}</span>
              <div className="compare-result-actions">
                <button type="button" className="button button-quiet" onClick={exportBenchmarkCsv}>Export CSV</button>
                <button type="button" className="button button-quiet" onClick={exportBenchmarkReport}>Download report</button>
              </div>
            </div>
            <MetricComparison results={results} />
            <div className="compare-screen-grid">
              {results.map(result => (
                <article className="compare-screen" key={result.policy}>
                  <header className="compare-screen-header"><span className={`policy-marker policy-marker--${result.policy.toLowerCase()}`} />{result.policy}<span>POLICY RESULT</span></header>
                  <p className="compare-hit-label">HIT RATIO</p>
                  <p className="compare-hit-value">{(result.hitRatio * 100).toFixed(1)}<small>%</small></p>
                  <dl className="compare-screen-metrics">
                    <div><dt>HITS</dt><dd>{result.hits}</dd></div>
                    <div><dt>MISSES</dt><dd>{result.misses}</dd></div>
                    <div><dt>MISS RATIO</dt><dd>{(result.missRatio * 100).toFixed(1)}%</dd></div>
                    <div><dt>EVICTIONS</dt><dd>{result.evictions}</dd></div>
                    <div><dt>AVG LATENCY</dt><dd>{result.averageLatencyMs.toFixed(1)} ms</dd></div>
                  </dl>
                </article>
              ))}
            </div>
            <div className="comparison-winners">
              <span><strong>Highest hit ratio for this workload</strong>{hitWinners.join(', ')}</span>
              <span><strong>Lowest latency for this workload</strong>{latencyWinners.join(', ')}</span>
            </div>
            {takeaway && <div className="compare-takeaway"><span className="analysis-label">READOUT</span><p>{takeaway}</p></div>}
          </>
        )}
      </section>
    </div>
  );
}
