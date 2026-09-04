import { useState } from 'react';
import type { Policy, RequestResult } from '../types';
import { startSimulation, resetSimulation, sendRequest, changePolicy, changeCacheSize } from '../api/client';
import ParameterGuide from './ParameterGuide';

const ASSETS = ['index.html', 'logo.png', 'hero.png', 'style.css', 'app.js', 'avatar.png', 'video.mp4', 'analytics.js', 'favicon.ico'];
const CUMULATIVE = (() => {
  const weights = [0.25, 0.40, 0.15, ...Array(6).fill(0.20 / 6)];
  let cumulative = 0;
  return weights.map(weight => (cumulative += weight));
})();

function weightedRandom(): string {
  const index = CUMULATIVE.findIndex(weight => Math.random() < weight);
  return ASSETS[index >= 0 ? index : ASSETS.length - 1];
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

export default function SettingsPanel({ active, currentPolicy, onStart, onReset, onRequestBatch, onRequest, onError, onPolicySelected }: Props) {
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
    } catch (error) {
      onError((error as Error).message);
    } finally { setBusy(false); }
  }

  async function handleReset() {
    setBusy(true);
    try { await resetSimulation(); onReset(); } catch (error) { onError((error as Error).message); } finally { setBusy(false); }
  }

  async function handleSendBatch() {
    setBusy(true);
    try {
      for (let index = 0; index < batchN; index++) onRequest(await sendRequest(weightedRandom()));
      onRequestBatch();
    } catch (error) { onError((error as Error).message); } finally { setBusy(false); }
  }

  async function handleChangePolicy() {
    setBusy(true);
    try { await changePolicy(newPolicy); setPolicy(newPolicy); onPolicySelected(newPolicy); onRequestBatch(); } catch (error) { onError((error as Error).message); } finally { setBusy(false); }
  }

  async function handleChangeSize() {
    setBusy(true);
    try { await changeCacheSize(newCapacity); onRequestBatch(); } catch (error) { onError((error as Error).message); } finally { setBusy(false); }
  }

  return (
    <section className={`settings-panel setup-panel settings-panel--${policy.toLowerCase()}`} aria-label="Simulation setup">
      <div className="setup-policy">
        <div className="setup-heading"><span>1. POLICY</span><small>CHOOSE AN EVICTION POLICY</small></div>
        <div className="policy-choice-list" role="group" aria-label="Cache policy">
          {(['LRU', 'LFU', 'FIFO'] as Policy[]).map(item => (
            <button className={`policy-choice ${policy === item ? 'policy-choice--selected' : ''}`} key={item} type="button" disabled={busy} onClick={() => { setPolicy(item); onPolicySelected(item); }}>
              <span className="policy-choice-icon">{item === 'LRU' ? '◷' : item === 'LFU' ? '▥' : '≡'}</span>
              <span><strong>{item}</strong><small>{item === 'LRU' ? 'LAST RECENTLY USED' : item === 'LFU' ? 'LEAST FREQUENTLY USED' : 'FIRST IN, FIRST OUT'}</small></span>
              <i aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>

      <div className="setup-main">
        <div className="setup-heading"><span>2. SIMULATION SETUP</span><small>{active && currentPolicy ? `RUNNING // ${currentPolicy}` : 'CONFIGURE A WORKLOAD'}</small></div>
        <div className="setup-fields">
          <label>CACHE CAPACITY <span>(ITEMS)</span><input type="number" min={2} max={50} className="input-field" value={capacity} onChange={event => setCapacity(Number(event.target.value))} disabled={busy || active} /></label>
          <label>CACHE HIT LATENCY <span>(MS)</span><input type="number" min={0} className="input-field" value={cacheMs} onChange={event => setCacheMs(Number(event.target.value))} disabled={busy || active} /></label>
          <label>ORIGIN MISS LATENCY <span>(MS)</span><input type="number" min={0} className="input-field" value={originMs} onChange={event => setOriginMs(Number(event.target.value))} disabled={busy || active} /></label>
          <label>REQUESTS / BATCH<input type="number" min={1} max={500} className="input-field" value={batchN} onChange={event => setBatchN(Number(event.target.value))} disabled={busy || !active} /></label>
        </div>
        <div className="setup-foot">
          <div className="traffic-readout"><span>TRAFFIC PATTERN</span><strong>SKEWED</strong><small>POPULAR FILES RECUR MORE OFTEN</small><ParameterGuide topic="traffic" /></div>
          <div className={`live-adjustments ${!active ? 'live-adjustments--disabled' : ''}`}>
            <select className="input-field" value={newPolicy} onChange={event => setNewPolicy(event.target.value as Policy)} disabled={!active || busy}><option>LRU</option><option>LFU</option><option>FIFO</option></select>
            <button className="btn btn-secondary" onClick={handleChangePolicy} disabled={!active || busy}>APPLY POLICY</button>
            <input type="number" min={1} className="input-field" value={newCapacity} onChange={event => setNewCapacity(Number(event.target.value))} disabled={!active || busy} />
            <button className="btn btn-secondary" onClick={handleChangeSize} disabled={!active || busy}>RESIZE</button>
          </div>
        </div>
      </div>

      <div className="setup-actions">
        <button className="btn btn-primary setup-start" onClick={handleStart} disabled={busy || active}>{active ? '● RUNNING' : busy ? 'STARTING...' : '▶ START SIMULATION'}</button>
        <button className="btn btn-secondary" onClick={handleSendBatch} disabled={!active || busy}>{busy ? 'SENDING...' : `SEND ${batchN}`}</button>
        <button className="btn btn-ghost" onClick={handleReset} disabled={!active || busy}>RESET</button>
      </div>
    </section>
  );
}
