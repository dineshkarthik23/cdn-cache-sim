import { useState, useEffect, useCallback, useRef } from 'react';
import type { CacheState, Stats, Policy, RequestResult } from '../types';
import { getCache, getStats } from '../api/client';
import SettingsPanel from './SettingsPanel';
import CacheVisualization from './CacheVisualization';
import StatsPanel from './StatsPanel';
import ComparisonView from './ComparisonView';
import IntroSection from './IntroSection';
import RequestFeed, { type RequestFeedItem } from './RequestFeed';
import Sidebar from './Sidebar';

const POLL_MS = 800;
type Tab = 'simulator' | 'compare';

export default function Dashboard() {
  const [tab, setTab] = useState<Tab>('simulator');
  const [active, setActive] = useState(false);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [, setSelectedPolicy] = useState<Policy>('LRU');
  const [cache, setCache] = useState<CacheState | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requests, setRequests] = useState<RequestFeedItem[]>([]);
  const [feedHighlighted, setFeedHighlighted] = useState(false);
  const [crtEnabled, setCrtEnabled] = useState(true);
  const [softTheme, setSoftTheme] = useState(false);
  const feedHighlightTimer = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    if (!active) return;
    try {
      const [c, s] = await Promise.all([getCache(), getStats()]);
      setCache(c);
      setStats(s);
      setPolicy(c.policy);
      setError(null);
    } catch (e) {
      console.error('poll error:', e);
    }
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const id = setInterval(refresh, POLL_MS);
    return () => clearInterval(id);
  }, [active, refresh]);

  useEffect(() => () => {
    if (feedHighlightTimer.current !== null) window.clearTimeout(feedHighlightTimer.current);
  }, []);

  function handleStart() {
    setActive(true);
    setCache(null);
    setStats(null);
    setRequests([]);
    setFeedHighlighted(false);
    setError(null);
    setTimeout(refresh, 50);
  }

  function handleReset() {
    setActive(false);
    setCache(null);
    setStats(null);
    setPolicy(null);
    setError(null);
    setRequests([]);
    setFeedHighlighted(false);
  }

  function handleRequestBatch() {
    refresh();
    setFeedHighlighted(true);
    if (feedHighlightTimer.current !== null) window.clearTimeout(feedHighlightTimer.current);
    feedHighlightTimer.current = window.setTimeout(() => setFeedHighlighted(false), 550);
  }

  function handleRequest(result: RequestResult) {
    setRequests(previous => [{ ...result, id: Date.now() + Math.random() }, ...previous].slice(0, 8));
  }

  return (
    <div className={`app-shell cyber-shell ${crtEnabled ? '' : 'crt-disabled'} ${softTheme ? 'theme-soft' : ''}`}>
      <Sidebar tab={tab} onTabChange={setTab} />
      <div className="app-workspace">
      <header className="app-header">
        <div className="header-inner">
          <span className="logo">CacheSphere</span>
          <span className="logo-sub">eviction policy simulator</span>
        </div>
        <div className="header-right">
          <button
            className="crt-toggle"
            type="button"
            onClick={() => setCrtEnabled(enabled => !enabled)}
            aria-pressed={crtEnabled}
          >
            <span className="crt-led" /> CRT MODE&nbsp;&nbsp;{crtEnabled ? 'ON' : 'OFF'}
          </button>
          <nav className="tab-nav">
            <button
              className={`tab-btn ${tab === 'simulator' ? 'tab-btn--active' : ''}`}
              onClick={() => setTab('simulator')}
            >
              Simulator
            </button>
            <button
              className={`tab-btn ${tab === 'compare' ? 'tab-btn--active' : ''}`}
              onClick={() => setTab('compare')}
            >
              Compare
            </button>
          </nav>
          <button className="theme-toggle" type="button" onClick={() => setSoftTheme(value => !value)} aria-pressed={softTheme} aria-label="Toggle interface contrast">◔</button>
          {active && policy && (
            <div className={`header-status header-status--${policy.toLowerCase()}`}>
              <span className="status-dot" />
              <span className="status-text">{policy} active</span>
            </div>
          )}
        </div>
      </header>

      {error && (
        <div className="error-banner">
          <span>⚠ {error}</span>
          <button onClick={() => setError(null)} className="error-dismiss">✕</button>
        </div>
      )}

      {tab === 'simulator' ? (
        <main className="simulator-page">
          <div className="simulator-explainer">
            <IntroSection />
          </div>
          <div className="main-layout">
            <SettingsPanel
              active={active}
              currentPolicy={policy}
              onStart={handleStart}
              onReset={handleReset}
              onRequestBatch={handleRequestBatch}
              onRequest={handleRequest}
              onError={setError}
              onPolicySelected={setSelectedPolicy}
            />
            <div className="content-area">
              {!active ? (
                <section className="workspace-empty-state panel">
                  <span className="workspace-empty-kicker">Ready when you are</span>
                  <p>Configure your simulation on the left, then hit Start to watch the cache fill up.</p>
                </section>
              ) : (
                <>
                  <div className="live-dashboard-grid">
                    <RequestFeed requests={requests} highlighted={feedHighlighted} />
                    <CacheVisualization cache={cache} />
                    <StatsPanel stats={stats} />
                  </div>
                </>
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
