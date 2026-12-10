import { useEffect, useState } from 'react';
import type { ChangeCacheSizeResult, Policy, WorkloadMode } from '../types';
import { changeCacheSize, changePolicy, generateWorkload, resetSimulation, startSimulation } from '../api/client';
import { LIMITS, parseCustomKeys, validateCustomKeys, validateInteger, validateStartSettings } from '../utils/validation';
import type { SavedExperimentConfiguration } from '../utils/experiments';

type PlaybackStatus = 'idle' | 'running' | 'paused' | 'complete';

const WORKLOAD_DESCRIPTIONS: Record<WorkloadMode, string> = {
  uniform: 'Every asset has an equal chance of being requested.',
  skewed: 'Popular assets recur more often, modeling uneven demand.',
  sequential: 'Requests move through new asset keys in order.',
  repeating: 'A small working set cycles repeatedly through the cache.',
  burst: 'Requests arrive in short bursts for a rotating hot asset.',
  custom: 'Replay the exact comma- or line-separated keys you provide.',
};

interface Props {
  active: boolean;
  currentPolicy: Policy | null;
  currentCapacity: number | null;
  restoreConfiguration: SavedExperimentConfiguration | null;
  playbackStatus: PlaybackStatus;
  requestCursor: number;
  requestTotal: number;
  canStepBack: boolean;
  processing: boolean;
  speed: number;
  onSpeedChange: (speed: number) => void;
  onStart: (configuration: SavedExperimentConfiguration) => void;
  onQueueWorkload: (keys: string[]) => void;
  onPause: () => void;
  onResume: () => void;
  onStepNext: () => void;
  onStepBack: () => void;
  onReset: () => void;
  onStateChange: () => void;
  onResize: (result: ChangeCacheSizeResult) => void;
  onError: (message: string) => void;
}

export default function SettingsPanel({
  active,
  currentPolicy,
  currentCapacity,
  restoreConfiguration,
  playbackStatus,
  requestCursor,
  requestTotal,
  canStepBack,
  processing,
  speed,
  onSpeedChange,
  onStart,
  onQueueWorkload,
  onPause,
  onResume,
  onStepNext,
  onStepBack,
  onReset,
  onStateChange,
  onResize,
  onError,
}: Props) {
  const [policy, setPolicy] = useState<Policy>('LRU');
  const [capacity, setCapacity] = useState(10);
  const [cacheLatency, setCacheLatency] = useState(5);
  const [originLatency, setOriginLatency] = useState(150);
  const [batchSize, setBatchSize] = useState(20);
  const [workloadMode, setWorkloadMode] = useState<WorkloadMode>('skewed');
  const [workingSetSize, setWorkingSetSize] = useState(3);
  const [burstSize, setBurstSize] = useState(5);
  const [customSequence, setCustomSequence] = useState('');
  const [livePolicy, setLivePolicy] = useState<Policy>('LRU');
  const [liveCapacity, setLiveCapacity] = useState(10);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [workloadError, setWorkloadError] = useState<string | null>(null);
  const customKeys = parseCustomKeys(customSequence);
  const requestCount = workloadMode === 'custom' ? customKeys.length : batchSize;

  useEffect(() => {
    if (currentPolicy) setLivePolicy(currentPolicy);
  }, [currentPolicy]);

  useEffect(() => {
    if (currentCapacity !== null) setLiveCapacity(currentCapacity);
  }, [currentCapacity]);

  useEffect(() => {
    if (!restoreConfiguration) return;
    setPolicy(restoreConfiguration.policy);
    setCapacity(restoreConfiguration.capacity);
    setCacheLatency(restoreConfiguration.cacheLatencyMs);
    setOriginLatency(restoreConfiguration.originLatencyMs);
    setWorkloadMode(restoreConfiguration.workloadMode);
    setWorkingSetSize(restoreConfiguration.workingSetSize ?? 3);
    setBurstSize(restoreConfiguration.burstSize ?? 5);
    setBatchSize(Math.max(LIMITS.batch.min, Math.min(LIMITS.batch.max, restoreConfiguration.requestSequence.length || 20)));
    setCustomSequence(restoreConfiguration.workloadMode === 'custom' ? restoreConfiguration.requestSequence.join('\n') : '');
  }, [restoreConfiguration]);

  function validateWorkload() {
    const nextErrors: Record<string, string> = {};
    const countError = validateInteger(requestCount, 'Requests per batch', LIMITS.batch.min, LIMITS.batch.max);
    if (countError) nextErrors.batchSize = countError;
    if (workloadMode === 'repeating' || workloadMode === 'burst') {
      const workingSetError = validateInteger(workingSetSize, 'Working set size', 1, 9);
      if (workingSetError) nextErrors.workingSetSize = workingSetError;
    }
    if (workloadMode === 'burst') {
      const burstError = validateInteger(burstSize, 'Burst length', 1, requestCount);
      if (burstError) nextErrors.burstSize = burstError;
    }
    if (workloadMode === 'custom') {
      const customError = validateCustomKeys(customKeys, LIMITS.batch.max);
      if (customError) nextErrors.customSequence = customError;
    }
    return nextErrors;
  }

  function workloadRequest() {
    return {
      trafficMode: workloadMode,
      requestCount,
      ...(workloadMode === 'repeating' || workloadMode === 'burst' ? { workingSetSize } : {}),
      ...(workloadMode === 'burst' ? { burstSize } : {}),
      ...(workloadMode === 'custom' ? { keys: customKeys } : {}),
    };
  }

  async function handleStart() {
    const nextErrors = {
      ...validateStartSettings(policy, capacity, cacheLatency, originLatency),
      ...validateWorkload(),
    };
    setErrors(nextErrors);
    setWorkloadError(null);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy('start');
    try {
      const workload = await generateWorkload(workloadRequest());
      await startSimulation({
        policy,
        capacity,
        cacheLatencyMs: cacheLatency,
        originLatencyMs: originLatency,
      });
      setLivePolicy(policy);
      setLiveCapacity(capacity);
      onStart({
        policy,
        capacity,
        cacheLatencyMs: cacheLatency,
        originLatencyMs: originLatency,
        workloadMode,
        ...((workloadMode === 'repeating' || workloadMode === 'burst') ? { workingSetSize } : {}),
        ...(workloadMode === 'burst' ? { burstSize } : {}),
        requestSequence: workload.keys,
      });
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function handleQueueWorkload() {
    const nextErrors = validateWorkload();
    setErrors(nextErrors);
    setWorkloadError(null);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy('workload');
    try {
      const workload = await generateWorkload(workloadRequest());
      onQueueWorkload(workload.keys);
    } catch (error) {
      setWorkloadError((error as Error).message);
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
      onResize(await changeCacheSize(liveCapacity));
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const controlsBusy = busy !== null;

  return (
    <div className="settings-panel" aria-label="Simulation controls">
      <div className="control-section">
        <div className="section-heading">
          <span>Initial configuration</span>
          <span className={`run-status ${active ? 'run-status--active' : ''}`}>{active ? 'Configured' : 'Ready'}</span>
        </div>

        <fieldset className="policy-fieldset" disabled={active || controlsBusy}>
          <legend>Eviction policy</legend>
          <div className="policy-options">
            {(['LRU', 'LFU', 'FIFO'] as Policy[]).map(option => (
              <button key={option} type="button" className={`policy-option ${policy === option ? 'policy-option--active' : ''}`} aria-pressed={policy === option} onClick={() => setPolicy(option)}>
                <strong>{option}</strong>
                <span>{option === 'LRU' ? 'Recent use' : option === 'LFU' ? 'Popular items' : 'Insertion order'}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <div className="form-grid">
          <label>
            <span>Cache capacity</span>
            <input className="input-field" type="number" min={LIMITS.capacity.min} max={LIMITS.capacity.max} step={1} value={capacity} disabled={active || controlsBusy} onChange={event => setCapacity(Number(event.target.value))} />
            <small>Items</small>
          </label>
          <label>
            <span>Hit latency</span>
            <input className="input-field" type="number" min={0} max={LIMITS.latency.max} step={1} value={cacheLatency} disabled={active || controlsBusy} onChange={event => setCacheLatency(Number(event.target.value))} />
            <small>Milliseconds</small>
          </label>
          <label>
            <span>Miss latency</span>
            <input className="input-field" type="number" min={0} max={LIMITS.latency.max} step={1} value={originLatency} disabled={active || controlsBusy} onChange={event => setOriginLatency(Number(event.target.value))} />
            <small>Milliseconds</small>
          </label>
        </div>
        {(errors.policy || errors.capacity || errors.cacheLatency || errors.originLatency) && (
          <div className="validation-summary" role="alert">
            {[errors.policy, errors.capacity, errors.cacheLatency, errors.originLatency].filter(Boolean).map(message => <p key={message}>{message}</p>)}
          </div>
        )}

        <button type="button" className="button button-primary w-full" disabled={active || controlsBusy} onClick={handleStart}>
          {busy === 'start' ? 'Preparing simulation…' : 'Start simulation'}
        </button>
        <button type="button" className="button button-quiet w-full" disabled={!active || controlsBusy || processing || playbackStatus === 'running'} onClick={handleReset}>
          {busy === 'reset' ? 'Resetting…' : 'Reset simulation'}
        </button>
      </div>

      <div className={`control-section ${active ? '' : 'control-section--disabled'}`}>
        <div className="section-heading"><span>Workload</span><span className="section-caption">{requestCount} request{requestCount === 1 ? '' : 's'}</span></div>
        <label>
          <span>Traffic pattern</span>
          <select className="input-field" value={workloadMode} disabled={controlsBusy} onChange={event => setWorkloadMode(event.target.value as WorkloadMode)}>
            <option value="uniform">Uniform traffic</option>
            <option value="skewed">Skewed traffic</option>
            <option value="sequential">Sequential requests</option>
            <option value="repeating">Repeating working set</option>
            <option value="burst">Burst traffic</option>
            <option value="custom">Custom sequence</option>
          </select>
          <small>{WORKLOAD_DESCRIPTIONS[workloadMode]}</small>
        </label>
        {workloadMode !== 'custom' && (
          <label className="batch-control">
            <span>Requests per batch</span>
            <input className="input-field" type="number" min={LIMITS.batch.min} max={LIMITS.batch.max} step={1} value={batchSize} disabled={controlsBusy} onChange={event => setBatchSize(Number(event.target.value))} />
          </label>
        )}
        {workloadMode === 'repeating' && (
          <label>
            <span>Working set size</span>
            <input className="input-field" type="number" min={1} max={9} step={1} value={workingSetSize} disabled={controlsBusy} onChange={event => setWorkingSetSize(Number(event.target.value))} />
            <small>Number of distinct asset keys to cycle through.</small>
          </label>
        )}
        {workloadMode === 'burst' && (
          <div className="form-grid workload-parameters">
            <label>
              <span>Hot assets</span>
              <input className="input-field" type="number" min={1} max={9} step={1} value={workingSetSize} disabled={controlsBusy} onChange={event => setWorkingSetSize(Number(event.target.value))} />
            </label>
            <label>
              <span>Requests per burst</span>
              <input className="input-field" type="number" min={1} max={LIMITS.batch.max} step={1} value={burstSize} disabled={controlsBusy} onChange={event => setBurstSize(Number(event.target.value))} />
            </label>
          </div>
        )}
        {workloadMode === 'custom' && (
          <label>
            <span>Request keys</span>
            <textarea className="input-field workload-textarea" value={customSequence} disabled={controlsBusy} onChange={event => setCustomSequence(event.target.value)} placeholder={'index.html\nlogo.png\nindex.html'} rows={5} />
            <small>Separate keys with commas or new lines. Up to {LIMITS.batch.max} requests.</small>
          </label>
        )}
        {(errors.batchSize || errors.workingSetSize || errors.burstSize || errors.customSequence) && (
          <div className="validation-summary" role="alert">
            {[errors.batchSize, errors.workingSetSize, errors.burstSize, errors.customSequence].filter(Boolean).map(message => <p key={message}>{message}</p>)}
          </div>
        )}
        {workloadError && <p className="field-error" role="alert">{workloadError}</p>}
        {active ? (
          <button type="button" className="button button-secondary w-full" disabled={controlsBusy || processing} onClick={handleQueueWorkload}>
            {busy === 'workload' ? 'Generating workload…' : 'Add workload batch'}
          </button>
        ) : <p className="control-note">Choose a pattern now; the same generated sequence will be used throughout playback.</p>}
      </div>

      {active && (
        <div className="control-section">
          <div className="section-heading"><span>Playback</span><span className={`run-status ${playbackStatus === 'running' ? 'run-status--active' : ''}`}>{playbackStatus}</span></div>
          <div className="playback-progress" aria-label={`${requestCursor} of ${requestTotal} queued requests processed`}>
            <span style={{ width: `${requestTotal ? Math.min(100, (requestCursor / requestTotal) * 100) : 0}%` }} />
          </div>
          <p className="control-note">{requestCursor} of {requestTotal} queued requests processed</p>
          <div className="playback-buttons">
            {playbackStatus === 'running' ? (
              <button type="button" className="button button-secondary" disabled={processing} onClick={onPause}>Pause</button>
            ) : (
              <button type="button" className="button button-secondary" disabled={playbackStatus === 'complete' || processing} onClick={onResume}>Resume</button>
            )}
            <button type="button" className="button button-secondary" disabled={playbackStatus === 'running' || processing || requestCursor >= requestTotal} onClick={onStepNext}>Next request</button>
            <button type="button" className="button button-quiet" disabled={playbackStatus === 'running' || processing || !canStepBack} onClick={onStepBack}>Previous</button>
          </div>
          <label>
            <span>Playback speed</span>
            <select className="input-field" value={speed} disabled={processing} onChange={event => onSpeedChange(Number(event.target.value))}>
              <option value={0.25}>0.25×</option>
              <option value={0.5}>0.5×</option>
              <option value={1}>1×</option>
              <option value={2}>2×</option>
              <option value={4}>4×</option>
            </select>
          </label>
        </div>
      )}

      {active && (
        <div className="control-section">
          <div className="section-heading"><span>Live settings</span></div>
          {playbackStatus === 'running' && <p className="control-note">Pause playback before changing cache settings.</p>}
          <label>
            <span>Switch policy</span>
            <select className="input-field" value={livePolicy} disabled={controlsBusy || processing || playbackStatus === 'running'} onChange={event => setLivePolicy(event.target.value as Policy)}>
              <option value="LRU">LRU</option>
              <option value="LFU">LFU</option>
              <option value="FIFO">FIFO</option>
            </select>
          </label>
          <button type="button" className="button button-secondary w-full" disabled={controlsBusy || processing || playbackStatus === 'running'} onClick={handleChangePolicy}>
            {busy === 'policy' ? 'Applying…' : 'Apply policy'}
          </button>
          <label>
            <span>Resize capacity</span>
            <input className="input-field" type="number" min={LIMITS.capacity.min} max={LIMITS.capacity.max} step={1} value={liveCapacity} disabled={controlsBusy || processing || playbackStatus === 'running'} onChange={event => setLiveCapacity(Number(event.target.value))} />
          </label>
          {errors.liveCapacity && <p className="field-error" role="alert">{errors.liveCapacity}</p>}
          <button type="button" className="button button-secondary w-full" disabled={controlsBusy || processing || playbackStatus === 'running'} onClick={handleResize}>
            {busy === 'resize' ? 'Resizing…' : 'Resize cache'}
          </button>
        </div>
      )}
    </div>
  );
}
