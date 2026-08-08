import { useState } from 'react';
import type { Policy } from '../types';
import { startSimulation, resetSimulation, sendRequest, changePolicy, changeCacheSize } from '../api/client';

// Weighted random asset generator — matches backend traffic generator exactly.
// logo.png 40%, index.html 25%, hero.png 15%, remaining 6 split evenly at ~3.33%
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
  onError: (msg: string) => void;
}

export default function SettingsPanel({
  active, currentPolicy, onStart, onReset, onRequestBatch, onError,
}: Props) {
  const [policy, setPolicy] = useState<Policy>('LRU');
  const [capacity, setCapacity] = useState(10);
  const [cacheMs, setCacheMs] = useState(5);
  const [originMs, setOriginMs] = useState(150);
  const [batchN, setBatchN] = useState(20);
  const [busy, setBusy] = useState(false);

  // For live resizing / policy change
  const [newPolicy, setNewPolicy] = useState<Policy>('LRU');
  const [newCapacity, setNewCapacity] = useState(10);

  async function handleStart() {
    setBusy(true);
    try {
      await startSimulation({ policy, capacity, cacheLatencyMs: cacheMs, originLatencyMs: originMs });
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
        await sendRequest(weightedRandom());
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
      onRequestBatch(); // trigger cache+stats refresh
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
    <aside className="settings-panel">
      {/* ── Simulation Setup ── */}
      <section className="panel-section">
        <h2 className="section-title">Simulation</h2>

        <label className="field-label">Policy</label>
        <select
          className="input-field"
          value={policy}
          onChange={e => setPolicy(e.target.value as Policy)}
          disabled={busy}
        >
          {(['LRU', 'LFU', 'FIFO'] as Policy[]).map(p => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>

        <label className="field-label">Cache capacity (items)</label>
        <input
          type="number" min={1} className="input-field"
          value={capacity} onChange={e => setCapacity(Number(e.target.value))}
          disabled={busy}
        />

        <label className="field-label">Cache hit delay (ms)</label>
        <input
          type="number" min={0} className="input-field"
          value={cacheMs} onChange={e => setCacheMs(Number(e.target.value))}
          disabled={busy}
        />

        <label className="field-label">Origin miss delay (ms)</label>
        <input
          type="number" min={0} className="input-field"
          value={originMs} onChange={e => setOriginMs(Number(e.target.value))}
          disabled={busy}
        />

        <div className="button-row">
          <button className="btn btn-primary" onClick={handleStart} disabled={busy}>
            {busy ? 'Working…' : 'Start'}
          </button>
          <button className="btn btn-ghost" onClick={handleReset} disabled={busy || !active}>
            Reset
          </button>
        </div>
      </section>

      {/* ── Traffic ── */}
      <section className={`panel-section ${!active ? 'disabled-section' : ''}`}>
        <h2 className="section-title">Traffic</h2>
        <p className="hint">Skewed distribution: logo.png 40%, index.html 25%, hero.png 15%, rest ~3.3% each.</p>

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

      {/* ── Live Controls ── */}
      <section className={`panel-section ${!active ? 'disabled-section' : ''}`}>
        <h2 className="section-title">Live controls</h2>

        <label className="field-label">Switch policy</label>
        <div className="inline-row">
          <select
            className="input-field"
            value={newPolicy}
            onChange={e => setNewPolicy(e.target.value as Policy)}
            disabled={!active || busy}
          >
            {(['LRU', 'LFU', 'FIFO'] as Policy[]).map(p => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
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
