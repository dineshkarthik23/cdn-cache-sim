import { useCallback, useEffect, useRef, useState } from 'react';
import type { CacheState, Policy, RequestResult, Stats } from '../types';
import { getCache, getStats } from '../api/client';
import { cacheSnapshotsEqual, statsSnapshotsEqual } from '../utils/snapshots';
import type { SavedExperiment } from '../utils/experiments';
import { readExperiments, writeExperiments } from '../utils/experiments';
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

const POLL_MS = 1000;
type Theme = 'light' | 'dark';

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

export default function Dashboard() {
  const [page, setPage] = useState<PageId>(() => pageFromHash(window.location.hash));
  const [active, setActive] = useState(false);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [cache, setCache] = useState<CacheState | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requests, setRequests] = useState<RequestFeedItem[]>([]);
  const [experiments, setExperiments] = useState<SavedExperiment[]>(() => readExperiments(window.localStorage));
  const [notice, setNotice] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = window.localStorage.getItem('cachesphere-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return 'light';
  });
  const refreshInFlight = useRef(false);

  useEffect(() => {
    function syncPageFromUrl() {
      setPage(pageFromHash(window.location.hash));
    }
    window.addEventListener('popstate', syncPageFromUrl);
    return () => window.removeEventListener('popstate', syncPageFromUrl);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('cachesphere-theme', theme);
  }, [theme]);

  const refresh = useCallback(async () => {
    if (!active || page !== 'simulator' || refreshInFlight.current) return;
    refreshInFlight.current = true;
    try {
      const [nextCache, nextStats] = await Promise.all([getCache(), getStats()]);
      setCache(current => cacheSnapshotsEqual(current, nextCache) ? current : nextCache);
      setStats(current => statsSnapshotsEqual(current, nextStats) ? current : nextStats);
      setPolicy(nextCache.policy);
      setError(null);
    } catch (refreshError) {
      setError((refreshError as Error).message);
    } finally {
      refreshInFlight.current = false;
    }
  }, [active, page]);

  useEffect(() => {
    if (!active || page !== 'simulator') return;
    void refresh();
    const interval = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(interval);
  }, [active, page, refresh]);

  function handleStart(nextPolicy: Policy) {
    setActive(true);
    setPolicy(nextPolicy);
    setCache(null);
    setStats(null);
    setRequests([]);
    setError(null);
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
    setRequests([]);
    setError(null);
  }

  function handleRequestBatch(results: RequestResult[]) {
    const timestamp = Date.now();
    const feedItems = results.map((result, index) => ({
      ...result,
      id: timestamp + index,
    })).reverse();
    setRequests(previous => [...feedItems, ...previous].slice(0, 50));
    void refresh();
  }

  function saveExperiment() {
    if (!active || !policy || !cache || !stats) return;
    const now = new Date();
    const nextExperiment: SavedExperiment = {
      id: `${now.getTime()}`,
      title: `${policy} · ${stats.totalRequests} requests`,
      savedAt: now.toISOString(),
      policy,
      capacity: cache.capacity,
      cacheItems: cache.items.length,
      stats,
    };
    const nextExperiments = [nextExperiment, ...experiments].slice(0, 20);
    writeExperiments(window.localStorage, nextExperiments);
    setExperiments(nextExperiments);
    setNotice('Experiment snapshot saved.');
    window.setTimeout(() => setNotice(null), 2800);
  }

  function removeExperiment(id: string) {
    const nextExperiments = experiments.filter(experiment => experiment.id !== id);
    writeExperiments(window.localStorage, nextExperiments);
    setExperiments(nextExperiments);
  }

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

        <main className="page-content" key={page}>
          {page === 'overview' && (
            <OverviewPage
              active={active}
              experiments={experiments}
              onNavigate={navigate}
              onSave={saveExperiment}
              canSave={Boolean(active && cache && stats)}
            />
          )}
          {page === 'simulator' && (
            <div className="page-container">
              <div className="page-heading page-heading--row">
                <div><span className="eyebrow">Live workspace</span><h1>Simulator</h1><p>Configure a cache, run a workload, and inspect its behavior as requests arrive.</p></div>
                <button type="button" className="button button-secondary" disabled={!active || !cache || !stats} onClick={saveExperiment}>Save experiment</button>
              </div>
              <div className="simulator-layout">
                <section className="surface-card configuration-card">
                  <div className="section-title"><div><span className="section-index">01</span><h2>Configuration</h2></div><span className={`run-status ${active ? 'run-status--active' : ''}`}>{active ? 'Running' : 'Ready'}</span></div>
                  <SettingsPanel
                    active={active}
                    currentPolicy={policy}
                    onStart={handleStart}
                    onReset={handleReset}
                    onRequestBatch={handleRequestBatch}
                    onStateChange={() => void refresh()}
                    onError={setError}
                  />
                </section>
                <div className="simulator-workspace">
                  <section className="workspace-section">
                    <div className="section-title"><div><span className="section-index">02</span><h2>Cache workspace</h2></div><span className="section-caption">Live backend snapshot</span></div>
                    <CacheVisualization cache={cache} />
                  </section>
                  <section className="workspace-section">
                    <div className="section-title"><div><span className="section-index">03</span><h2>Performance</h2></div><span className="section-caption">Current run</span></div>
                    <StatsPanel stats={stats} />
                  </section>
                  <section className="workspace-section">
                  <div className="section-title"><div><span className="section-index">04</span><h2>Request activity</h2></div><button type="button" className="text-link" onClick={() => navigate('tracer')}>Open tracer <span aria-hidden="true">→</span></button></div>
                    <RequestFeed requests={requests.slice(0, 6)} />
                  </section>
                </div>
              </div>
            </div>
          )}
          {page === 'compare' && <ComparisonView />}
          {page === 'tracer' && <RequestTracer requests={requests} onNavigate={navigate} active={active} />}
          {page === 'learn' && <LearnPage onNavigate={navigate} />}
          {page === 'saved' && <SavedExperimentsPage experiments={experiments} onRemove={removeExperiment} onNavigate={navigate} />}
        </main>
      </div>
    </div>
  );
}
