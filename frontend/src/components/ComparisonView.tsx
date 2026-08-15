import { useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, LabelList,
} from 'recharts';
import { runComparison } from '../api/client';
import type { ComparePolicyResult } from '../types';
import ParameterGuide from './ParameterGuide';

const POLICY_COLORS: Record<string, string> = {
  LRU:  '#2ec4b6',
  LFU:  '#e6a817',
  FIFO: '#a78bfa',
};

function comparisonTakeaway(
  results: ComparePolicyResult[],
  mode: 'skewed' | 'uniform',
): string | null {
  if (results.length === 0) return null;

  const ranked = [...results].sort((a, b) => b.hitRatio - a.hitRatio);
  const winner = ranked[0];
  const runnerUp = ranked[1];
  const trafficExplanation = mode === 'skewed'
    ? 'A few files stay popular, so remembering popularity or recent demand has something useful to work with.'
    : 'Each file gets a more even chance, so there is less repeat behavior for any policy to exploit.';

  if (!runnerUp || Math.abs(winner.hitRatio - runnerUp.hitRatio) < 0.000001) {
    const tiedPolicies = ranked
      .filter(result => Math.abs(result.hitRatio - winner.hitRatio) < 0.000001)
      .map(result => result.policy)
      .join(', ');
    return `Under ${mode} traffic, ${tiedPolicies} finished level at ${(winner.hitRatio * 100).toFixed(1)}%. ${trafficExplanation}`;
  }

  const margin = (winner.hitRatio - runnerUp.hitRatio) * 100;
  return `Under ${mode} traffic, ${winner.policy} led ${runnerUp.policy} by ${margin.toFixed(1)} percentage points. ${trafficExplanation}`;
}

interface TooltipPayload { payload?: ComparePolicyResult }

function CompareTooltip({ active, payload }: { active?: boolean; payload?: TooltipPayload[] }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload as ComparePolicyResult;
  if (!d) return null;
  return (
    <div className="compare-tooltip">
      <p className="compare-tooltip-title">{d.policy}</p>
      <table className="compare-tooltip-table">
        <tbody>
          <tr><td>Hit ratio</td><td>{(d.hitRatio * 100).toFixed(2)}%</td></tr>
          <tr><td>Hits</td><td>{d.hits}</td></tr>
          <tr><td>Misses</td><td>{d.misses}</td></tr>
          <tr><td>Evictions</td><td>{d.evictions}</td></tr>
        </tbody>
      </table>
    </div>
  );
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

  const chartData = results?.map(r => ({
    ...r,
    hitPct: parseFloat((r.hitRatio * 100).toFixed(2)),
  }));
  const takeaway = results && resultMode ? comparisonTakeaway(results, resultMode) : null;

  return (
    <div className="panel">
      <div className="compare-controls">
        <div className="compare-field">
          <label className="field-label">Traffic pattern</label>
          <select
            className="input-field"
            value={mode}
            onChange={e => setMode(e.target.value as 'skewed' | 'uniform')}
            disabled={loading}
          >
            <option value="skewed">skewed</option>
            <option value="uniform">uniform</option>
          </select>
        </div>
        <div className="compare-field">
          <label className="field-label">Request count</label>
          <input
            type="number" min={1} max={10000} className="input-field"
            value={requestCount}
            onChange={e => setRequestCount(Number(e.target.value))}
            disabled={loading}
          />
        </div>
        <div className="compare-field">
          <label className="field-label">Capacity</label>
          <input
            type="number" min={1} className="input-field"
            value={capacity}
            onChange={e => setCapacity(Number(e.target.value))}
            disabled={loading}
          />
        </div>
        <div className="compare-field compare-field--action">
          <label className="field-label">&nbsp;</label>
          <button className="btn btn-primary" onClick={handleRun} disabled={loading}>
            {loading ? 'Running…' : 'Run'}
          </button>
        </div>
      </div>
      <div className="compare-parameter-guide">
        <ParameterGuide topic="comparisonTraffic" />
      </div>

      <p className="compare-intro">
        One fixed key sequence, replayed independently through LRU, LFU, and FIFO.
        Does not affect the active simulation.
      </p>

      {error && <p className="compare-error">error: {error}</p>}

      {!chartData && !loading && (
        <p className="compare-empty">No data yet — configure and click Run.</p>
      )}

      {chartData && (
        <>
          <div className="compare-chart-wrap">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={chartData} margin={{ top: 24, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid
                  strokeDasharray="0"
                  stroke="rgba(255,255,255,0.04)"
                  vertical={false}
                />
                <XAxis
                  dataKey="policy"
                  tick={{ fontSize: 13, fontWeight: 700, fill: '#7a889e', fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={v => `${v}%`}
                  tick={{ fontSize: 12, fill: '#48566b', fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={false}
                  tickLine={false}
                  width={40}
                />
                <Tooltip
                  content={<CompareTooltip />}
                  cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                />
                <Bar dataKey="hitPct" radius={[3, 3, 0, 0]} maxBarSize={64}>
                  {chartData.map(entry => (
                    <Cell key={entry.policy} fill={POLICY_COLORS[entry.policy] ?? '#7a889e'} />
                  ))}
                  <LabelList
                    dataKey="hitPct"
                    position="top"
                    formatter={(v: unknown) =>
                      v != null ? `${Number(v).toFixed(1)}%` : ''
                    }
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      fill: '#c9d4e8',
                      fontFamily: 'JetBrains Mono, monospace',
                    }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <table className="compare-table">
            <thead>
              <tr>
                <th>Policy</th>
                <th>Hit ratio</th>
                <th>Hits</th>
                <th>Misses</th>
                <th>Evictions</th>
              </tr>
            </thead>
            <tbody>
              {results!.map(r => (
                <tr key={r.policy}>
                  <td>
                    <span className="policy-name-cell">
                      <span
                        className="policy-dot"
                        style={{ background: POLICY_COLORS[r.policy] ?? '#7a889e' }}
                      />
                      {r.policy}
                    </span>
                  </td>
                  <td>{(r.hitRatio * 100).toFixed(2)}%</td>
                  <td>{r.hits}</td>
                  <td>{r.misses}</td>
                  <td>{r.evictions}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {takeaway && <p className="compare-takeaway">{takeaway}</p>}
        </>
      )}
    </div>
  );
}
