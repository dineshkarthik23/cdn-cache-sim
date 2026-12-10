import { useCallback, useEffect, useRef, useState } from 'react';
import type { CacheState, Policy, RequestResult, RequestTraceSummary, Stats, ChangeCacheSizeResult } from '../types';
import { getCache, getStats, sendRequest, startSimulation, stepBack } from '../api/client';
import type { SavedExperiment, SavedExperimentConfiguration } from '../utils/experiments';
import { readExperiments, writeExperiments } from '../utils/experiments';
import { downloadFile, performanceReport, safeFilename, simulationCsv } from '../utils/exports';
import SettingsPanel from './SettingsPanel';
import CacheVisualization from './CacheVisualization';
import StatsPanel from './StatsPanel';
import ComparisonView from './ComparisonView';
import RequestFeed, { type RequestFeedItem } from './RequestFeed';
import RequestTracer from './RequestTracer';
import Sidebar, { type PageId } from './Sidebar';
import OverviewPage from './OverviewPage';
import LearnPage from './LearnPage';
import SavedExperimentsPage from './SavedExperimentsPage';
import ExperimentSaveDialog from './ExperimentSaveDialog';

type Theme = 'light' | 'dark';
type PlaybackStatus = 'idle' | 'running' | 'paused' | 'complete';
type TrendPoint = Pick<Stats, 'hitRatio' | 'missRatio' | 'averageLatencyMs'> & { sequence: number };
type ResizeEvent = { id: number; evictedKeys: string[]; evictionReason?: string };

const pageTitles: Record<PageId, string> = {
  overview: 'Overview',
  simulator: 'Simulator',
  compare: 'Compare Policies',
  tracer: 'Request Tracer',
  learn: 'Learn',
  saved: 'Saved Experiments',
};

function pageFromHash(hash: string): PageId {
  const page = hash.replace(/^#\/?/, '');
  return Object.hasOwn(pageTitles, page) ? page as PageId : 'overview';
}

function emptyStats(): Stats {
  return {
    totalRequests: 0,
    hits: 0,
    misses: 0,
    hitRatio: 0,
    missRatio: 0,
    evictions: 0,
    averageLatencyMs: 0,
  };
}

function summarizeRequest(result: RequestResult): RequestTraceSummary {
  return {
    sequence: result.sequence,
    key: result.key,
    policy: result.policy,
    hit: result.hit,
    latencyMs: result.latencyMs,
    evictedKey: result.evictedKey,
    evictionReason: result.evictionReason,
  };
}

export default function Dashboard() {
  const [page, setPage] = useState<PageId>(() => pageFromHash(window.location.hash));
  const [active, setActive] = useState(false);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [cache, setCache] = useState<CacheState | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requests, setRequests] = useState<RequestTraceSummary[]>([]);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [lastRequest, setLastRequest] = useState<RequestResult | null>(null);
  const [resizeEvent, setResizeEvent] = useState<ResizeEvent | null>(null);
  const [workloadSequence, setWorkloadSequence] = useState<string[]>([]);
  const [requestCursor, setRequestCursor] = useState(0);
  const [playbackStatus, setPlaybackStatus] = useState<PlaybackStatus>('idle');
  const [processing, setProcessing] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [runConfiguration, setRunConfiguration] = useState<SavedExperimentConfiguration | null>(null);
  const [restoreConfiguration, setRestoreConfiguration] = useState<SavedExperimentConfiguration | null>(null);
  const [experiments, setExperiments] = useState<SavedExperiment[]>(() => readExperiments(window.localStorage));
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = window.localStorage.getItem('cachesphere-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return 'light';
  });
  const requestInFlight = useRef(false);
  const refreshInFlight = useRef(false);
  const resizeEventSequence = useRef(0);

  useEffect(() => {
    function syncPageFromUrl() {
      setPage(pageFromHash(window.location.hash));
    }
    window.addEventListener('popstate', syncPageFromUrl);
    return () => window.removeEventListener('popstate', syncPageFromUrl);
  }, []);

  useEffect(() => {
    function syncExperiments(event: StorageEvent) {
      if (event.key === null || event.key === 'cachesphere-experiments') setExperiments(readExperiments(window.localStorage));
    }
    window.addEventListener('storage', syncExperiments);
    return () => window.removeEventListener('storage', syncExperiments);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('cachesphere-theme', theme);
  }, [theme]);

  const refresh = useCallback(async () => {
    if (!active || refreshInFlight.current) return;
    refreshInFlight.current = true;
    try {
      const [nextCache, nextStats] = await Promise.all([getCache(), getStats()]);
      setCache(nextCache);
      setStats(nextStats);
      setPolicy(nextCache.policy);
      setRunConfiguration(current => current ? { ...current, policy: nextCache.policy, capacity: nextCache.capacity } : current);
      setLastRequest(null);
      setResizeEvent(null);
      setError(null);
    } catch (refreshError) {
      setError((refreshError as Error).message);
    } finally {
      refreshInFlight.current = false;
    }
  }, [active]);

  const processRequestAt = useCallback(async (index: number, key: string) => {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setProcessing(true);
    try {
      const result = await sendRequest(key);
      setCache(result.afterCache);
      setStats(result.stats);
      setPolicy(result.afterCache.policy);
      setLastRequest(result);
      setResizeEvent(null);
      setRequests(previous => [...previous, summarizeRequest(result)].slice(-1000));
      setTrend(previous => [...previous, {
        sequence: result.sequence,
        hitRatio: result.stats.hitRatio,
        missRatio: result.stats.missRatio,
        averageLatencyMs: result.stats.averageLatencyMs,
      }].slice(-100));
      setRequestCursor(current => current === index ? current + 1 : current);
      setError(null);
    } catch (requestError) {
      setError((requestError as Error).message);
      setPlaybackStatus('paused');
    } finally {
      requestInFlight.current = false;
      setProcessing(false);
    }
  }, []);

  useEffect(() => {
    if (playbackStatus !== 'running') return;
    if (requestCursor >= workloadSequence.length) {
      setPlaybackStatus('complete');
      return;
    }
    const timer = window.setTimeout(
      () => void processRequestAt(requestCursor, workloadSequence[requestCursor]),
      1000 / speed,
    );
    return () => window.clearTimeout(timer);
  }, [playbackStatus, processRequestAt, requestCursor, speed, workloadSequence]);

  function initializeRun(configuration: SavedExperimentConfiguration, status: PlaybackStatus) {
    setActive(true);
    setPolicy(configuration.policy);
    setCache({ policy: configuration.policy, capacity: configuration.capacity, items: [], evictionOrder: [] });
    setStats(emptyStats());
    setRequests([]);
    setTrend([]);
    setLastRequest(null);
    setResizeEvent(null);
    setRunConfiguration(configuration);
    setWorkloadSequence(configuration.requestSequence);
    setRequestCursor(0);
    setPlaybackStatus(status);
    setError(null);
  }

  function handleStart(configuration: SavedExperimentConfiguration) {
    initializeRun(configuration, 'running');
  }

  function handleQueueWorkload(keys: string[]) {
    setWorkloadSequence(previous => [...previous, ...keys]);
    setRunConfiguration(current => current
      ? { ...current, workloadMode: 'custom', requestSequence: [...current.requestSequence, ...keys] }
      : current);
    setPlaybackStatus(current => current === 'complete' ? 'paused' : current);
  }

  async function handleStepBack() {
    setProcessing(true);
    try {
      const result = await stepBack();
      setCache(result.cache);
      setStats(result.stats);
      setPolicy(result.cache.policy);
      setRequests(previous => previous.filter(request => request.sequence <= result.stats.totalRequests));
      setTrend(previous => previous.filter(point => point.sequence <= result.stats.totalRequests));
      setRequestCursor(current => Math.max(0, current - 1));
      setLastRequest(null);
      setResizeEvent(null);
      setPlaybackStatus('paused');
      setError(null);
    } catch (stepError) {
      setError((stepError as Error).message);
    } finally {
      setProcessing(false);
    }
  }

  function handleResize(result: ChangeCacheSizeResult) {
    setCache(result.cache);
    setStats(result.stats);
    setPolicy(result.cache.policy);
    setRunConfiguration(current => current ? { ...current, policy: result.cache.policy, capacity: result.capacity } : current);
    setLastRequest(null);
    setResizeEvent({
      id: ++resizeEventSequence.current,
      evictedKeys: result.evictedKeys,
      evictionReason: result.evictionReason,
    });
  }

  function navigate(nextPage: PageId) {
    if (nextPage !== page) window.history.pushState(null, '', `#/${nextPage}`);
    setPage(nextPage);
  }

  function handleReset() {
    setActive(false);
    setPolicy(null);
    setCache(null);
    setStats(null);
    setRunConfiguration(null);
    setRequests([]);
    setTrend([]);
    setLastRequest(null);
    setResizeEvent(null);
    setWorkloadSequence([]);
    setRequestCursor(0);
    setPlaybackStatus('idle');
    setError(null);
  }

  function saveExperiment(title: string, description: string): boolean {
    if (!active || !policy || !cache || !stats || !runConfiguration || stats.totalRequests === 0) return false;
    const savedAt = new Date();
    const nextExperiment: SavedExperiment = {
      id: window.crypto?.randomUUID?.() ?? `${savedAt.getTime()}-${Math.random().toString(36).slice(2)}`,
      title,
      description,
      savedAt: savedAt.toISOString(),
      policy,
      capacity: cache.capacity,
      cacheItems: cache.items.length,
      stats: { ...stats },
      configuration: {
        ...runConfiguration,
        policy,
        capacity: cache.capacity,
        requestSequence: [...workloadSequence],
      },
      requests: [...requests],
    };
    const nextExperiments = [nextExperiment, ...experiments].slice(0, 20);
    try {
      writeExperiments(window.localStorage, nextExperiments);
      setExperiments(nextExperiments);
      setNotice('Experiment saved in this browser.');
      window.setTimeout(() => setNotice(null), 2800);
      return true;
    } catch (saveError) {
      setError(`Could not save this experiment: ${(saveError as Error).message}`);
      return false;
    }
  }

  function removeExperiment(id: string): boolean {
    const nextExperiments = experiments.filter(experiment => experiment.id !== id);
    try {
      writeExperiments(window.localStorage, nextExperiments);
      setExperiments(nextExperiments);
      return true;
    } catch (saveError) {
      setError(`Could not remove this experiment: ${(saveError as Error).message}`);
      return false;
    }
  }

  async function rerunExperiment(experiment: SavedExperiment): Promise<boolean> {
    const configuration = experiment.configuration;
    if (configuration.requestSequence.length === 0) {
      setError('This older experiment does not include a replayable request sequence.');
      return false;
    }
    try {
      await startSimulation({
        policy: configuration.policy,
        capacity: configuration.capacity,
        cacheLatencyMs: configuration.cacheLatencyMs,
        originLatencyMs: configuration.originLatencyMs,
      });
      setRestoreConfiguration({ ...configuration, requestSequence: [...configuration.requestSequence] });
      initializeRun(configuration, 'paused');
      navigate('simulator');
      setNotice(`Loaded “${experiment.title}”. Resume playback when ready.`);
      window.setTimeout(() => setNotice(null), 2800);
      return true;
    } catch (rerunError) {
      setError(`Could not rerun this experiment: ${(rerunError as Error).message}`);
      return false;
    }
  }

  function requestSaveExperiment() {
    if (active && stats?.totalRequests) setSaveDialogOpen(true);
  }

  function exportSimulationCsv() {
    if (!runConfiguration || !stats) return;
    downloadFile(`${safeFilename(policy ?? 'simulation')}-simulation.csv`, simulationCsv({
      configuration: {
        ...runConfiguration,
        policy: policy ?? runConfiguration.policy,
        capacity: cache?.capacity ?? runConfiguration.capacity,
        requestSequence: workloadSequence,
      },
      stats,
      requests,
    }), 'text/csv;charset=utf-8');
  }

  function exportSimulationReport() {
    if (!runConfiguration || !stats) return;
    const title = `${policy ?? runConfiguration.policy} cache simulation`;
    downloadFile(`${safeFilename(title)}-report.md`, performanceReport(title, {
      ...runConfiguration,
      policy: policy ?? runConfiguration.policy,
      capacity: cache?.capacity ?? runConfiguration.capacity,
      requestSequence: workloadSequence,
    }, stats, requests), 'text/markdown;charset=utf-8');
  }

  const feedRequests: RequestFeedItem[] = requests.slice(-6).reverse().map(request => ({
    ...request,
    id: request.sequence,
  }));
  const latestRunLabel = playbackStatus === 'idle' ? 'Ready' : playbackStatus;

  return (
    <div className="app-shell">
      <Sidebar page={page} onPageChange={navigate} />
      <div className="app-workspace">
        <header className="app-header">
          <div className="header-context">
            <span className="header-breadcrumb">{pageTitles[page]}</span>
          </div>
          <div className="header-actions">
            <span className={`service-state ${active ? 'service-state--active' : ''}`}><i />{active ? 'Simulation active' : 'Engine ready'}</span>
            <button type="button" className="theme-toggle" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} aria-pressed={theme === 'dark'} onClick={() => setTheme(value => value === 'dark' ? 'light' : 'dark')}>
              <span aria-hidden="true">{theme === 'dark' ? '☼' : '◐'}</span>{theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </div>
        </header>

        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">Dismiss</button>
          </div>
        )}
        {notice && <div className="notice-banner" role="status">{notice}</div>}

        <main className="page-content">
          {page === 'overview' && (
            <OverviewPage
              active={active}
              experiments={experiments}
              onNavigate={navigate}
              onSave={requestSaveExperiment}
              canSave={Boolean(active && cache && stats && stats.totalRequests > 0)}
            />
          )}
          <div hidden={page !== 'simulator'}>
            <div className="page-container">
              <div className="page-heading page-heading--row">
                <div><span className="eyebrow">Live workspace</span><h1>Simulator</h1><p>Configure a cache, run a workload, and inspect its behavior as requests arrive.</p></div>
                <div className="page-heading-actions">
                  <button type="button" className="button button-secondary" disabled={!active || !stats?.totalRequests} onClick={requestSaveExperiment}>Save experiment</button>
                  <button type="button" className="button button-quiet" disabled={!runConfiguration || !stats?.totalRequests} onClick={exportSimulationCsv}>Export CSV</button>
                  <button type="button" className="button button-quiet" disabled={!runConfiguration || !stats?.totalRequests} onClick={exportSimulationReport}>Download report</button>
                </div>
              </div>
              <div className="simulator-layout">
                <section className="surface-card configuration-card">
                  <div className="section-title"><div><span className="section-index">01</span><h2>Configuration</h2></div><span className={`run-status ${playbackStatus === 'running' ? 'run-status--active' : ''}`}>{latestRunLabel}</span></div>
                  <SettingsPanel
                    active={active}
                    currentPolicy={policy}
                    currentCapacity={cache?.capacity ?? null}
                    restoreConfiguration={restoreConfiguration}
                    playbackStatus={playbackStatus}
                    requestCursor={requestCursor}
                    requestTotal={workloadSequence.length}
                    canStepBack={Boolean(stats && stats.totalRequests > 0)}
                    processing={processing}
                    speed={speed}
                    onSpeedChange={setSpeed}
                    onStart={handleStart}
                    onQueueWorkload={handleQueueWorkload}
                    onPause={() => setPlaybackStatus('paused')}
                    onResume={() => setPlaybackStatus(requestCursor < workloadSequence.length ? 'running' : 'complete')}
                    onStepNext={() => void processRequestAt(requestCursor, workloadSequence[requestCursor])}
                    onStepBack={() => void handleStepBack()}
                    onReset={handleReset}
                    onStateChange={() => void refresh()}
                    onResize={handleResize}
                    onError={setError}
                  />
                </section>
                <div className="simulator-workspace">
                  <section className="workspace-section">
                    <div className="section-title"><div><span className="section-index">02</span><h2>Cache workspace</h2></div><span className="section-caption">Live backend snapshot</span></div>
                    <CacheVisualization cache={cache} lastRequest={lastRequest} resizeEvent={resizeEvent} />
                  </section>
                  <section className="workspace-section">
                    <div className="section-title"><div><span className="section-index">03</span><h2>Performance</h2></div><span className="section-caption">Current run</span></div>
                    <StatsPanel stats={stats} trend={trend} />
                  </section>
                  <section className="workspace-section">
                    <div className="section-title"><div><span className="section-index">04</span><h2>Request activity</h2></div><button type="button" className="text-link" onClick={() => navigate('tracer')}>Open tracer <span aria-hidden="true">→</span></button></div>
                    <RequestFeed requests={feedRequests} />
                  </section>
                </div>
              </div>
            </div>
          </div>
          {page === 'compare' && <ComparisonView />}
          {page === 'tracer' && <RequestTracer requests={requests} onNavigate={navigate} active={active} />}
          {page === 'learn' && <LearnPage onNavigate={navigate} />}
          {page === 'saved' && <SavedExperimentsPage
            experiments={experiments}
            onRemove={removeExperiment}
            onRerun={rerunExperiment}
            onNavigate={navigate}
          />}
          {saveDialogOpen && (
            <ExperimentSaveDialog
              suggestedTitle={`${policy ?? 'Cache'} · ${stats?.totalRequests ?? 0} requests`}
              onClose={() => setSaveDialogOpen(false)}
              onSave={saveExperiment}
            />
          )}
        </main>
      </div>
    </div>
  );
}
