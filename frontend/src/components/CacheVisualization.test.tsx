import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CacheState, RequestResult, Stats } from '../types';
import CacheVisualization from './CacheVisualization';

const stats: Stats = {
  totalRequests: 3,
  hits: 0,
  misses: 3,
  hitRatio: 0,
  missRatio: 1,
  evictions: 1,
  averageLatencyMs: 0,
};

describe('CacheVisualization eviction state', () => {
  it('keeps the evicted key separate from authoritative cache slots', () => {
    const beforeCache: CacheState = {
      policy: 'LRU',
      capacity: 2,
      items: [{ key: 'a', hitCount: 0 }, { key: 'b', hitCount: 0 }],
      evictionOrder: ['a', 'b'],
    };
    const afterCache: CacheState = {
      policy: 'LRU',
      capacity: 2,
      items: [{ key: 'b', hitCount: 0 }, { key: 'c', hitCount: 0 }],
      evictionOrder: ['b', 'c'],
    };
    const lastRequest: RequestResult = {
      sequence: 3,
      hit: false,
      latencyMs: 0,
      key: 'c',
      policy: 'LRU',
      evictedKey: 'a',
      evictionReason: 'LRU evicted the least recently used item.',
      beforeCache,
      afterCache,
      stats,
    };

    render(<CacheVisualization cache={afterCache} lastRequest={lastRequest} resizeEvent={null} />);

    const slots = screen.getByRole('list', { name: 'Cache slots in LRU eviction order' });
    expect(within(slots).getByRole('listitem', { name: 'Slot 1, b, 0 hits' })).toBeInTheDocument();
    expect(within(slots).queryByText('a')).not.toBeInTheDocument();
    expect(screen.getByText('a', { selector: '.cache-evicted-item' })).toBeInTheDocument();
  });
});
