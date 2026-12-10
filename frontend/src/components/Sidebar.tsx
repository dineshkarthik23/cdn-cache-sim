import { useState } from 'react';

type Tab = 'simulator' | 'compare';

interface Props {
  tab: Tab;
  onTabChange: (tab: Tab) => void;
}

export default function Sidebar({ tab, onTabChange }: Props) {
  const [open, setOpen] = useState(false);

  function navigate(nextTab: Tab) {
    onTabChange(nextTab);
    setOpen(false);
  }

  return (
    <>
      <button type="button" className="sidebar-toggle" aria-expanded={open} aria-controls="app-sidebar" onClick={() => setOpen(value => !value)}>
        {open ? 'Close' : 'Menu'}
      </button>
      <aside id="app-sidebar" className={`app-sidebar ${open ? 'app-sidebar--open' : ''}`}>
        <div className="sidebar-brand"><span>CS</span><div><strong>CacheSphere</strong><small>Policy lab</small></div></div>
        <nav aria-label="Workspace navigation">
          <button type="button" className={tab === 'simulator' ? 'sidebar-link sidebar-link--active' : 'sidebar-link'} aria-current={tab === 'simulator' ? 'page' : undefined} onClick={() => navigate('simulator')}>
            <span>01</span><div><strong>Simulator</strong><small>Run a workload</small></div>
          </button>
          <button type="button" className={tab === 'compare' ? 'sidebar-link sidebar-link--active' : 'sidebar-link'} aria-current={tab === 'compare' ? 'page' : undefined} onClick={() => navigate('compare')}>
            <span>02</span><div><strong>Compare</strong><small>Benchmark policies</small></div>
          </button>
        </nav>
        <div className="sidebar-footer"><span className="online-dot" />Local cache engine</div>
      </aside>
    </>
  );
}
