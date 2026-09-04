import { useEffect, useState } from 'react';

interface Props {
  onReady: () => void;
}

const LINES = [
  'SYS:// CACHESPHERE TERMINAL',
  'INITIALIZING CACHE SUBSYSTEM...',
  'MOUNTING EVICTION POLICY MODULES...',
  'READY.',
];

export default function BootSequence({ onReady }: Props) {
  const [visibleLines, setVisibleLines] = useState(0);

  useEffect(() => {
    if (visibleLines >= LINES.length) {
      const readyTimer = window.setTimeout(onReady, 420);
      return () => window.clearTimeout(readyTimer);
    }
    const lineTimer = window.setTimeout(() => setVisibleLines(count => count + 1), 360);
    return () => window.clearTimeout(lineTimer);
  }, [onReady, visibleLines]);

  return (
    <main className="boot-sequence" aria-live="polite" aria-label="CacheSphere boot sequence">
      <div className="boot-sequence-screen">
        {LINES.slice(0, visibleLines).map(line => <p key={line}>{line}</p>)}
        <span className="boot-cursor" aria-hidden="true">█</span>
      </div>
    </main>
  );
}
