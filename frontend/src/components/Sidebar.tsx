import { useState } from 'react';

export type PageId = 'overview' | 'simulator' | 'compare' | 'tracer' | 'learn' | 'saved';

interface Props {
  page: PageId;
  onPageChange: (page: PageId) => void;
}

const navigation: { id: PageId; label: string; group: string }[] = [
  { id: 'overview', label: 'Overview', group: 'Workspace' },
  { id: 'simulator', label: 'Simulator', group: 'Workspace' },
  { id: 'compare', label: 'Compare policies', group: 'Workspace' },
  { id: 'tracer', label: 'Request tracer', group: 'Workspace' },
  { id: 'learn', label: 'Learn', group: 'Resources' },
  { id: 'saved', label: 'Saved experiments', group: 'Resources' },
];

const symbols: Record<PageId, string> = {
  overview: '⌂',
  simulator: '▦',
  compare: '⇄',
  tracer: '⌁',
  learn: 'i',
  saved: '◇',
};

export default function Sidebar({ page, onPageChange }: Props) {
  const [open, setOpen] = useState(false);

  function navigate(nextPage: PageId) {
    onPageChange(nextPage);
    setOpen(false);
  }

  return (
    <>
      <button type="button" className="mobile-menu-toggle" aria-expanded={open} aria-controls="app-sidebar" onClick={() => setOpen(value => !value)}>
        <span aria-hidden="true">{open ? '×' : '☰'}</span><span className="sr-only">{open ? 'Close navigation' : 'Open navigation'}</span>
      </button>
      {open && <button type="button" className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setOpen(false)} />}
      <aside id="app-sidebar" className={`app-sidebar ${open ? 'app-sidebar--open' : ''}`}>
        <button type="button" className="brand-lockup" onClick={() => navigate('overview')} aria-label="CacheSphere overview">
          <span className="brand-mark"><i /><i /><i /></span>
          <span><strong>CacheSphere</strong><small>PERFORMANCE LAB</small></span>
        </button>
        <div className="navigation-groups">
          {(['Workspace', 'Resources'] as const).map(group => (
            <nav aria-label={`${group} navigation`} key={group}>
              <span className="navigation-label">{group}</span>
              {navigation.filter(item => item.group === group).map(item => (
                <button key={item.id} type="button" className={`navigation-link ${page === item.id ? 'navigation-link--active' : ''}`} aria-label={item.label} title={item.label} aria-current={page === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}>
                  <span className="navigation-icon" aria-hidden="true">{symbols[item.id]}</span><span>{item.label}</span>
                </button>
              ))}
            </nav>
          ))}
        </div>
        <div className="sidebar-bottom">
          <div className="engine-indicator"><span className="status-dot" /><span><strong>Local Go engine</strong><small>In-memory cache backend</small></span></div>
          <span className="sidebar-version">CACHE WORKSPACE <b>v1</b></span>
        </div>
      </aside>
    </>
  );
}
