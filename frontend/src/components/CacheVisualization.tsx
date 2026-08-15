import { useEffect, useRef, useState } from 'react';
import type { CacheItem, CacheState, Policy } from '../types';

interface Props {
  cache: CacheState | null;
}

const policyClass: Record<Policy, string> = {
  LRU: 'lru',
  LFU: 'lfu',
  FIFO: 'fifo',
};

export default function CacheVisualization({ cache }: Props) {
  const previousCache = useRef<CacheState | null>(null);
  const [displayedItems, setDisplayedItems] = useState<CacheItem[]>([]);
  const [leavingKeys, setLeavingKeys] = useState<Set<string>>(new Set());
  const [enteringKeys, setEnteringKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!cache) {
      previousCache.current = null;
      setDisplayedItems([]);
      setLeavingKeys(new Set());
      setEnteringKeys(new Set());
      return;
    }

    const previous = previousCache.current;
    previousCache.current = cache;
    if (!previous) {
      setDisplayedItems(cache.items);
      return;
    }

    const previousKeys = new Set(previous.items.map(item => item.key));
    const currentKeys = new Set(cache.items.map(item => item.key));
    const removed = previous.items.filter(item => !currentKeys.has(item.key));
    const added = cache.items.filter(item => !previousKeys.has(item.key));

    if (removed.length > 0) {
      setDisplayedItems(previous.items);
      setLeavingKeys(new Set(removed.map(item => item.key)));
      setEnteringKeys(new Set());

      const swapTimer = window.setTimeout(() => {
        setDisplayedItems(cache.items);
        setLeavingKeys(new Set());
        setEnteringKeys(new Set(added.map(item => item.key)));
      }, 190);
      const enterTimer = window.setTimeout(() => setEnteringKeys(new Set()), 430);
      return () => {
        window.clearTimeout(swapTimer);
        window.clearTimeout(enterTimer);
      };
    }

    setDisplayedItems(cache.items);
    setEnteringKeys(new Set(added.map(item => item.key)));
    const enterTimer = window.setTimeout(() => setEnteringKeys(new Set()), 240);
    return () => window.clearTimeout(enterTimer);
  }, [cache]);

  if (!cache) {
    return (
      <section className="cache-visualization panel">
        <div className="cache-header">
          <span className="panel-title">Cache workspace</span>
        </div>
        <p className="empty-state">Start a simulation to open the cache workspace.</p>
      </section>
    );
  }

  const { policy, capacity } = cache;
  const slotCount = Math.max(capacity, displayedItems.length);
  const slots = Array.from({ length: slotCount }, (_, index) => displayedItems[index] ?? null);

  return (
    <section className={`cache-visualization cache-visualization--${policyClass[policy]} panel`}>
      <div className="cache-header">
        <div>
          <span className="panel-title">Cache workspace</span>
          <p className="cache-description">Each slot is one file the cache chose to keep close.</p>
        </div>
        <div className="cache-meta">
          <span className="badge">{policy}</span>
          <span className="cache-count">{displayedItems.length} / {capacity}</span>
        </div>
      </div>

      <div className="capacity-bar-track">
        <div className="capacity-bar-fill" style={{ width: `${Math.min(100, (displayedItems.length / capacity) * 100)}%` }} />
      </div>

      <div className="cache-slot-grid" aria-label={`${slotCount} cache slots`}>
        {slots.map((item, index) => {
          const isLeaving = item ? leavingKeys.has(item.key) : false;
          const isEntering = item ? enteringKeys.has(item.key) : false;
          return (
            <div
              className={`cache-slot ${item ? 'cache-slot--filled' : 'cache-slot--empty'} ${isLeaving ? 'cache-slot--leaving' : ''} ${isEntering ? 'cache-slot--entering' : ''}`}
              key={index}
            >
              <span className="cache-slot-number">{String(index + 1).padStart(2, '0')}</span>
              {item ? (
                <div className="cache-slot-item">
                  <span className="cache-slot-key" title={item.key}>{item.key}</span>
                  <span className="cache-slot-hits">{item.hitCount} {item.hitCount === 1 ? 'hit' : 'hits'}</span>
                </div>
              ) : (
                <span className="cache-slot-empty-label">available</span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
