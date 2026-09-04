import { useState } from 'react';

type Tab = 'simulator' | 'compare';

interface Props {
  tab: Tab;
  onTabChange: (tab: Tab) => void;
}

const items = [
  ['▦', 'Dashboard', 'simulator'],
  ['▷', 'Simulator', 'simulator'],
  ['▥', 'Compare', 'compare'],
  ['☷', 'Trace', ''],
  ['□', 'Saved Runs', ''],
  ['⚙', 'Settings', ''],
  ['ⓘ', 'About', ''],
] as const;

export default function Sidebar({ tab, onTabChange }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        className={`sidebar-launcher ${open ? 'sidebar-launcher--open' : ''}`}
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        aria-controls="app-sidebar"
        aria-label={open ? 'Close navigation' : 'Open navigation'}
      >
        {open ? '×' : <span className="sidebar-launcher-lines" aria-hidden="true"><i /><i /><i /></span>}
      </button>
      <aside id="app-sidebar" className={`app-sidebar ${open ? 'app-sidebar--open' : ''}`}>
        <div className="sidebar-mark"><small>MENU</small></div>
        <nav className="sidebar-nav" aria-label="Application navigation">
          {items.map(([icon, label, destination]) => destination ? (
            <button
              key={label}
              className={`sidebar-link ${tab === destination ? 'sidebar-link--active' : ''}`}
              onClick={() => { onTabChange(destination); setOpen(false); }}
            >
              <span>{icon}</span>{label}
            </button>
          ) : (
            <span key={label} className="sidebar-link sidebar-link--muted" aria-disabled="true"><span>{icon}</span>{label}</span>
          ))}
        </nav>
        <div className="sidebar-status"><i /> CACHE ENGINE<br /><strong>ONLINE</strong></div>
      </aside>
    </>
  );
}
