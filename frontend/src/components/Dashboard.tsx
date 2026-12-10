import { useCallback, useEffect, useRef, useState } from 'react';
import type { CacheState, Policy, RequestResult, Stats } from '../types';
import { getCache, getStats } from '../api/client';
import { cacheSnapshotsEqual, statsSnapshotsEqual } from '../utils/snapshots';
import SettingsPanel from './SettingsPanel';
import CacheVisualization from './CacheVisualization';
import StatsPanel from './StatsPanel';
import ComparisonView from './ComparisonView';
import IntroSection from './IntroSection';
import RequestFeed, { type RequestFeedItem } from './RequestFeed';
import Sidebar from './Sidebar';

const POLL_MS = 1000;
type Tab = 'simulator' | 'compare';
type Theme = 'light' | 'dark';

export default function Dashboard() {
  const [tab, setTab] = useState<Tab>('simulator');
  const [active, setActive] = useState(false);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [cache, setCache] = useState<CacheState | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requests, setRequests] = useState<RequestFeedItem[]>([]);
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = window.localStorage.getItem('cachesphere-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  });
  const refreshInFlight = useRef(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('cachesphere-theme', theme);
  }, [theme]);

  const refresh = useCallback(async () => {
    if (!active || tab !== 'simulator' || refreshInFlight.current) return;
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
  }, [active, tab]);

  useEffect(() => {
    if (!active || tab !== 'simulator') return;
    void refresh();
    const interval = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(interval);
  }, [active, tab, refresh]);

  function handleStart(nextPolicy: Policy) {
    setActive(true);
    setPolicy(nextPolicy);
    setCache(null);
    setStats(null);
    setRequests([]);
    setError(null);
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
    const feedItems = results.map((result, index) => ({
      ...result,
      id: Date.now() + index,
    })).reverse();
    setRequests(previous => [...feedItems, ...previous].slice(0, 10));
    void refresh();
  }

  function handleStateChange() {
    void refresh();
  }

  return (
    <div className="app-shell">
      <Sidebar tab={tab} onTabChange={setTab} />
      <div className="app-workspace">
        <header className="app-header">
          <div className="header-inner">
            <span className="logo">CacheSphere</span>
            <span className="header-status-text">Eviction policy simulator</span>
          </div>
          <div className="header-actions">
            <nav className="tab-nav" aria-label="Primary">
              <button type="button" className={`tab-btn ${tab === 'simulator' ? 'tab-btn--active' : ''}`} aria-current={tab === 'simulator' ? 'page' : undefined} onClick={() => setTab('simulator')}>
                Simulator
              </button>
              <button type="button" className={`tab-btn ${tab === 'compare' ? 'tab-btn--active' : ''}`} aria-current={tab === 'compare' ? 'page' : undefined} onClick={() => setTab('compare')}>
                Compare policies
              </button>
            </nav>
            <button type="button" className="theme-toggle" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} aria-pressed={theme === 'dark'} onClick={() => setTheme(value => value === 'dark' ? 'light' : 'dark')}>
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </div>
        </header>

        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">Dismiss</button>
          </div>
        )}

        {tab === 'simulator' ? (
          <main className="simulator-page">
            <section className="page-intro">
              <IntroSection />
            </section>
            <div className="main-layout">
              <SettingsPanel
                active={active}
                currentPolicy={policy}
                onStart={handleStart}
                onReset={handleReset}
                onRequestBatch={handleRequestBatch}
                onStateChange={handleStateChange}
                onError={setError}
              />
              <div className="content-area" aria-live="polite">
                {!active ? (
                  <section className="workspace-empty panel">
                    <span className="workspace-empty-kicker">Ready to run</span>
                    <h2>Configure a workload, then start the simulation.</h2>
                    <p>Choose an eviction policy and cache size to see how repeat requests, misses, and capacity affect performance.</p>
                  </section>
                ) : (
                  <div className="live-dashboard-grid">
                    <RequestFeed requests={requests} />
                    <CacheVisualization cache={cache} />
                    <StatsPanel stats={stats} />
                  </div>
                )}
              </div>
            </div>
          </main>
        ) : (
          <main className="compare-layout">
            <ComparisonView />
          </main>
        )}
      </div>
    </div>
  );
}
