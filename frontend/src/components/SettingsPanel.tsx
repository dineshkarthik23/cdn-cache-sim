import { useState } from 'react';
import type { Policy, RequestResult } from '../types';
import { startSimulation, resetSimulation, sendRequest, changePolicy, changeCacheSize } from '../api/client';
import ParameterGuide from './ParameterGuide';

const ASSETS = [
  'index.html', 'logo.png', 'hero.png',
  'style.css', 'app.js', 'avatar.png',
  'video.mp4', 'analytics.js', 'favicon.ico',
];
const CUMULATIVE = (() => {
  const weights = [0.25, 0.40, 0.15, ...Array(6).fill(0.20 / 6)];
  let cum = 0;
  return weights.map(w => (cum += w));
})();

function weightedRandom(): string {
  const r = Math.random();
  const idx = CUMULATIVE.findIndex(c => r < c);
  return ASSETS[idx >= 0 ? idx : ASSETS.length - 1];
}

interface Props {
  active: boolean;
  currentPolicy: Policy | null;
  onStart: () => void;
  onReset: () => void;
  onRequestBatch: () => void;
  onRequest: (result: RequestResult) => void;
  onError: (msg: string) => void;
  onPolicySelected: (policy: Policy) => void;
}

export default function SettingsPanel({
  active, currentPolicy, onStart, onReset, onRequestBatch, onRequest, onError, onPolicySelected,
}: Props) {
  const [policy, setPolicy] = useState<Policy>('LRU');
  const [capacity, setCapacity] = useState(10);
  const [cacheMs, setCacheMs] = useState(5);
  const [originMs, setOriginMs] = useState(150);
  const [batchN, setBatchN] = useState(20);
  const [busy, setBusy] = useState(false);

  const [newPolicy, setNewPolicy] = useState<Policy>('LRU');
  const [newCapacity, setNewCapacity] = useState(10);

  async function handleStart() {
    setBusy(true);
    try {
      await startSimulation({ policy, capacity, cacheLatencyMs: cacheMs, originLatencyMs: originMs });
      onPolicySelected(policy);
      onStart();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    setBusy(true);
    try {
      await resetSimulation();
      onReset();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendBatch() {
    setBusy(true);
    try {
      for (let i = 0; i < batchN; i++) {
        const result = await sendRequest(weightedRandom());
        onRequest(result);
      }
      onRequestBatch();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePolicy() {
    setBusy(true);
    try {
      await changePolicy(newPolicy);
      setPolicy(newPolicy);
      onPolicySelected(newPolicy);
      onRequestBatch();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleChangeSize() {
    setBusy(true);
    try {
      await changeCacheSize(newCapacity);
      onRequestBatch();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className={`settings-panel settings-panel--${policy.toLowerCase()}`}>
      <section className="panel-section">
        <h2 className="section-title">Simulation</h2>

        <label className="field-label">Policy</label>
        <div className="policy-segmented-control" role="group" aria-label="Cache policy">
          {(['LRU', 'LFU', 'FIFO'] as Policy[]).map(p => (
            <button
              className={`policy-segment policy-segment--${p.toLowerCase()} ${policy === p ? 'policy-segment--selected' : ''}`}
              key={p}
              type="button"
              onClick={() => {
                setPolicy(p);
                onPolicySelected(p);
              }}
              disabled={busy}
              aria-pressed={policy === p}
            >
              {p}
            </button>
          ))}
        </div>

        <label className="field-label">Cache capacity (items)</label>
        <div className="capacity-control">
          <input
            className="capacity-slider"
            type="range" min={2} max={50}
            value={capacity} onChange={e => setCapacity(Number(e.target.value))}
            disabled={busy}
          />
          <input
            type="number" min={2} max={50} className="input-field capacity-number"
            value={capacity} onChange={e => setCapacity(Number(e.target.value))}
            disabled={busy}
          />
        </div>
        <ParameterGuide topic="capacity" />

        <div className="latency-group">
          <div className="latency-heading">
            <span className="field-label latency-group-title">Latency gap</span>
            <span className="parameter-guide-icon" aria-hidden="true">i</span>
          </div>
          <div className="latency-fields">
            <label className="latency-field-label">
              Cache hit <span>ms</span>
              <input
                type="number" min={0} className="input-field"
                value={cacheMs} onChange={e => setCacheMs(Number(e.target.value))}
                disabled={busy}
              />
            </label>
            <label className="latency-field-label">
              Origin miss <span>ms</span>
              <input
                type="number" min={0} className="input-field"
                value={originMs} onChange={e => setOriginMs(Number(e.target.value))}
                disabled={busy}
              />
            </label>
          </div>
        </div>
        <ParameterGuide topic="latency" />

        <div className="button-row">
          <button className="btn btn-primary" onClick={handleStart} disabled={busy || active}>
            {active ? 'Running' : busy ? 'Working…' : 'Start'}
          </button>
          <button className="btn btn-ghost" onClick={handleReset} disabled={busy || !active}>
            Reset
          </button>
        </div>
      </section>

      <section className={`panel-section ${!active ? 'disabled-section' : ''}`}>
        <h2 className="section-title">Traffic</h2>
        <p className="hint">Skewed distribution: logo.png 40%, index.html 25%, hero.png 15%, rest ~3.3% each.</p>
        <ParameterGuide topic="traffic" />

        <label className="field-label">Requests per batch</label>
        <input
          type="number" min={1} max={500} className="input-field"
          value={batchN} onChange={e => setBatchN(Number(e.target.value))}
          disabled={!active || busy}
        />

        <button
          className="btn btn-primary w-full"
          onClick={handleSendBatch}
          disabled={!active || busy}
        >
          {busy ? 'Sending…' : `Send ${batchN} requests`}
        </button>
      </section>

      <section className={`panel-section ${!active ? 'disabled-section' : ''}`}>
        <h2 className="section-title">Live controls</h2>

        <label className="field-label">Switch policy</label>
        <div className="live-policy-row">
          <div className="policy-segmented-control policy-segmented-control--compact" role="group" aria-label="New cache policy">
            {(['LRU', 'LFU', 'FIFO'] as Policy[]).map(p => (
              <button
                className={`policy-segment policy-segment--${p.toLowerCase()} ${newPolicy === p ? 'policy-segment--selected' : ''}`}
                key={p}
                type="button"
                onClick={() => setNewPolicy(p)}
                disabled={!active || busy}
                aria-pressed={newPolicy === p}
              >
                {p}
              </button>
            ))}
          </div>
          <button
            className="btn btn-secondary"
            onClick={handleChangePolicy}
            disabled={!active || busy}
          >
            Apply
          </button>
        </div>
        {currentPolicy && (
          <p className="hint">Current: <span className="mono">{currentPolicy}</span></p>
        )}

        <label className="field-label mt-3">Resize cache</label>
        <div className="inline-row">
          <input
            type="number" min={1} className="input-field"
            value={newCapacity} onChange={e => setNewCapacity(Number(e.target.value))}
            disabled={!active || busy}
          />
          <button
            className="btn btn-secondary"
            onClick={handleChangeSize}
            disabled={!active || busy}
          >
            Apply
          </button>
        </div>
      </section>
    </aside>
  );
}
