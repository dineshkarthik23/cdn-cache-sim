import { useState, useEffect, useCallback } from 'react';
import type { CacheState, Stats, Policy } from '../types';
import { getCache, getStats } from '../api/client';
import SettingsPanel from './SettingsPanel';
import CacheVisualization from './CacheVisualization';
import StatsPanel from './StatsPanel';
import ComparisonView from './ComparisonView';

const POLL_MS = 800;
type Tab = 'simulator' | 'compare';

export default function Dashboard() {
  const [tab, setTab] = useState<Tab>('simulator');
  const [active, setActive] = useState(false);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [cache, setCache] = useState<CacheState | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  function handleStart() {
    setActive(true);
    setCache(null);
    setStats(null);
    setError(null);
    setTimeout(refresh, 50);
  }

  function handleReset() {
    setActive(false);
    setCache(null);
    setStats(null);
    setPolicy(null);
    setError(null);
  }

  function handleRequestBatch() {
    refresh();
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <span className="logo">CacheSphere</span>
          <span className="logo-sub">eviction policy simulator</span>
        </div>
        <div className="header-right">
          {/* Tab switcher */}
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
          {active && policy && (
            <div className="header-status">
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
        <main className="main-layout">
          <SettingsPanel
            active={active}
            currentPolicy={policy}
            onStart={handleStart}
            onReset={handleReset}
            onRequestBatch={handleRequestBatch}
            onError={setError}
          />
          <div className="content-area">
            <StatsPanel stats={stats} />
            <CacheVisualization cache={cache} />
          </div>
        </main>
      ) : (
        <main className="compare-layout">
          <ComparisonView />
        </main>
      )}
    </div>
  );
}
