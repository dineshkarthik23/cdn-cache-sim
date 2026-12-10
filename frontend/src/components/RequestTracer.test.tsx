import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import RequestTracer from './RequestTracer';
import { getHistory, getHistoryDetail } from '../api/client';

vi.mock('../api/client', () => ({
  getHistory: vi.fn(),
  getHistoryDetail: vi.fn(),
}));

const requests = [
  { sequence: 1, key: 'a', policy: 'LRU' as const, hit: false, latencyMs: 150 },
  { sequence: 2, key: 'b', policy: 'LRU' as const, hit: false, latencyMs: 150, evictedKey: 'a', evictionReason: 'LRU eviction' },
];

const cacheBefore = {
  policy: 'LRU' as const,
  capacity: 1,
  items: [{ key: 'a', hitCount: 0 }],
  evictionOrder: ['a'],
};

const cacheAfter = {
  policy: 'LRU' as const,
  capacity: 1,
  items: [{ key: 'b', hitCount: 0 }],
  evictionOrder: ['b'],
};

describe('RequestTracer', () => {
  it('loads the backend history and inspects actual before/after cache states', async () => {
    vi.mocked(getHistory).mockResolvedValue({ requests, total: requests.length });
    vi.mocked(getHistoryDetail).mockImplementation(async sequence => ({
      sequence,
      key: sequence === 1 ? 'a' : 'b',
      policy: 'LRU',
      hit: false,
      latencyMs: 150,
      ...(sequence === 2 ? { evictedKey: 'a', evictionReason: 'LRU eviction' } : {}),
      beforeCache: sequence === 1 ? { ...cacheBefore, items: [], evictionOrder: [] } : cacheBefore,
      afterCache: sequence === 1 ? cacheBefore : cacheAfter,
      stats: {
        totalRequests: sequence,
        hits: 0,
        misses: sequence,
        hitRatio: 0,
        missRatio: 1,
        evictions: sequence === 2 ? 1 : 0,
        averageLatencyMs: 150,
      },
    }));

    render(<RequestTracer requests={[]} active onNavigate={vi.fn()} />);
    expect(await screen.findByRole('heading', { name: 'Request 2' })).toBeInTheDocument();
    expect(await screen.findByText('Evicted a')).toBeInTheDocument();
    expect(await screen.findByText('Before request')).toBeInTheDocument();
    expect(screen.getByText('After request')).toBeInTheDocument();
    expect(screen.getAllByText('b').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Inspect request 1: a' }));
    await waitFor(() => expect(getHistoryDetail).toHaveBeenLastCalledWith(1));
    expect(await screen.findByRole('heading', { name: 'Request 1' })).toBeInTheDocument();
  });
});
