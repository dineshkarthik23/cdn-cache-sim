import { useEffect, useState } from 'react';
import type { Policy, RequestResult } from '../types';
import { changeCacheSize, changePolicy, resetSimulation, sendRequest, startSimulation } from '../api/client';
import { LIMITS, validateInteger, validateStartSettings } from '../utils/validation';

const ASSETS = ['index.html', 'logo.png', 'hero.png', 'style.css', 'app.js', 'avatar.png', 'video.mp4', 'analytics.js', 'favicon.ico'];
const WEIGHTS = [0.25, 0.40, 0.15, ...Array(6).fill(0.20 / 6)];

function generateSkewedAsset(): string {
  let cumulative = 0;
  const random = Math.random();
  for (let index = 0; index < ASSETS.length; index++) {
    cumulative += WEIGHTS[index];
    if (random < cumulative) return ASSETS[index];
  }
  return ASSETS.at(-1) ?? 'favicon.ico';
}

interface Props {
  active: boolean;
  currentPolicy: Policy | null;
  onStart: (policy: Policy) => void;
  onReset: () => void;
  onRequestBatch: (results: RequestResult[]) => void;
  onStateChange: () => void;
  onError: (message: string) => void;
}

export default function SettingsPanel({
  active,
  currentPolicy,
  onStart,
  onReset,
  onRequestBatch,
  onStateChange,
  onError,
}: Props) {
  const [policy, setPolicy] = useState<Policy>('LRU');
  const [capacity, setCapacity] = useState(10);
  const [cacheLatency, setCacheLatency] = useState(5);
  const [originLatency, setOriginLatency] = useState(150);
  const [batchSize, setBatchSize] = useState(20);
  const [livePolicy, setLivePolicy] = useState<Policy>('LRU');
  const [liveCapacity, setLiveCapacity] = useState(10);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [batchError, setBatchError] = useState<string | null>(null);

  useEffect(() => {
    if (currentPolicy) setLivePolicy(currentPolicy);
  }, [currentPolicy]);

  useEffect(() => {
    if (active) setLiveCapacity(capacity);
  }, [active, capacity]);

  async function handleStart() {
    const nextErrors = validateStartSettings(policy, capacity, cacheLatency, originLatency);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy('start');
    try {
      await startSimulation({
        policy,
        capacity,
        cacheLatencyMs: cacheLatency,
        originLatencyMs: originLatency,
      });
      setLivePolicy(policy);
      setLiveCapacity(capacity);
      onStart(policy);
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function handleReset() {
    setBusy('reset');
    try {
      await resetSimulation();
      onReset();
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function handleSendBatch() {
    const batchValidation = validateInteger(batchSize, 'Requests per batch', LIMITS.batch.min, LIMITS.batch.max);
    setBatchError(batchValidation);
    if (batchValidation) return;

    setBusy('batch');
    setBatchError(null);
    const results: RequestResult[] = [];
    try {
      for (let index = 0; index < batchSize; index++) {
        results.push(await sendRequest(generateSkewedAsset()));
      }
      onRequestBatch(results);
    } catch (error) {
      onError((error as Error).message);
      if (results.length > 0) onRequestBatch(results);
    } finally {
      setBusy(null);
    }
  }

  async function handleChangePolicy() {
    setBusy('policy');
    try {
      await changePolicy(livePolicy);
      onStateChange();
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function handleResize() {
    const validation = validateInteger(liveCapacity, 'Live capacity', LIMITS.capacity.min, LIMITS.capacity.max);
    setErrors(previous => ({ ...previous, liveCapacity: validation || '' }));
    if (validation) return;

    setBusy('resize');
    try {
      await changeCacheSize(liveCapacity);
      onStateChange();
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="settings-panel" aria-label="Simulation controls">
      <div className="control-section">
        <div className="section-heading">
          <span>Policy and capacity</span>
          <span className={`run-status ${active ? 'run-status--active' : ''}`}>{active ? 'Running' : 'Idle'}</span>
        </div>

        <fieldset className="policy-fieldset" disabled={active || busy !== null}>
          <legend>Eviction policy</legend>
          <div className="policy-options">
            {(['LRU', 'LFU', 'FIFO'] as Policy[]).map(option => (
              <button key={option} type="button" className={`policy-option ${policy === option ? 'policy-option--active' : ''}`} aria-pressed={policy === option} onClick={() => setPolicy(option)}>
                <strong>{option}</strong>
                <span>{option === 'LRU' ? 'Recent use' : option === 'LFU' ? 'Popular items' : 'Insertion order'}</span>
              </button>
            ))}
          </div>
          {errors.policy && <p className="field-error">{errors.policy}</p>}
        </fieldset>

        <div className="form-grid">
          <label>
            <span>Cache capacity</span>
            <input className="input-field" type="number" min={LIMITS.capacity.min} max={LIMITS.capacity.max} step={1} value={capacity} disabled={active || busy !== null} onChange={event => setCapacity(Number(event.target.value))} />
            <small>Items</small>
          </label>
          <label>
            <span>Hit latency</span>
            <input className="input-field" type="number" min={0} max={LIMITS.latency.max} step={1} value={cacheLatency} disabled={active || busy !== null} onChange={event => setCacheLatency(Number(event.target.value))} />
            <small>Milliseconds</small>
          </label>
          <label>
            <span>Miss latency</span>
            <input className="input-field" type="number" min={0} max={LIMITS.latency.max} step={1} value={originLatency} disabled={active || busy !== null} onChange={event => setOriginLatency(Number(event.target.value))} />
            <small>Milliseconds</small>
          </label>
        </div>
        {(errors.capacity || errors.cacheLatency || errors.originLatency) && (
          <div className="validation-summary" role="alert">
            {[errors.capacity, errors.cacheLatency, errors.originLatency].filter(Boolean).map(message => <p key={message}>{message}</p>)}
          </div>
        )}

        <button type="button" className="button button-primary w-full" disabled={active || busy !== null} onClick={handleStart}>
          {busy === 'start' ? 'Starting…' : active ? 'Simulation running' : 'Start simulation'}
        </button>
        <button type="button" className="button button-quiet w-full" disabled={!active || busy !== null} onClick={handleReset}>
          {busy === 'reset' ? 'Resetting…' : 'Reset simulation'}
        </button>
      </div>

      <div className={`control-section ${active ? '' : 'control-section--disabled'}`}>
        <div className="section-heading"><span>Workload</span></div>
        <label className="batch-control">
          <span>Requests per batch</span>
          <input className="input-field" type="number" min={LIMITS.batch.min} max={LIMITS.batch.max} step={1} value={batchSize} disabled={!active || busy !== null} onChange={event => setBatchSize(Number(event.target.value))} />
        </label>
        {batchError && <p className="field-error" role="alert">{batchError}</p>}
        <button type="button" className="button button-secondary w-full" disabled={!active || busy !== null} onClick={handleSendBatch}>
          {busy === 'batch' ? 'Sending…' : `Send ${batchSize || 0} requests`}
        </button>
        <p className="control-note">Skewed traffic favors popular assets; the sequence is generated in the browser.</p>
      </div>

      <div className={`control-section ${active ? '' : 'control-section--disabled'}`}>
        <div className="section-heading"><span>Live settings</span></div>
        <label>
          <span>Switch policy</span>
          <select className="input-field" value={livePolicy} disabled={!active || busy !== null} onChange={event => setLivePolicy(event.target.value as Policy)}>
            <option value="LRU">LRU</option>
            <option value="LFU">LFU</option>
            <option value="FIFO">FIFO</option>
          </select>
        </label>
        <button type="button" className="button button-secondary w-full" disabled={!active || busy !== null} onClick={handleChangePolicy}>
          {busy === 'policy' ? 'Applying…' : 'Apply policy'}
        </button>

        <label>
          <span>Resize capacity</span>
          <input className="input-field" type="number" min={LIMITS.capacity.min} max={LIMITS.capacity.max} step={1} value={liveCapacity} disabled={!active || busy !== null} onChange={event => setLiveCapacity(Number(event.target.value))} />
        </label>
        {errors.liveCapacity && <p className="field-error" role="alert">{errors.liveCapacity}</p>}
        <button type="button" className="button button-secondary w-full" disabled={!active || busy !== null} onClick={handleResize}>
          {busy === 'resize' ? 'Resizing…' : 'Resize cache'}
        </button>
      </div>
    </div>
  );
}
