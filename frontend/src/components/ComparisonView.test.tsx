import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ComparisonView from './ComparisonView';
import { runComparison } from '../api/client';

vi.mock('../api/client', () => ({
  runComparison: vi.fn(),
}));

describe('ComparisonView', () => {
  it('blocks invalid comparison requests', () => {
    render(<ComparisonView />);
    fireEvent.change(screen.getByLabelText('Request count'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run comparison' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Request count must be at least 1');
    expect(runComparison).not.toHaveBeenCalled();
  });

  it('submits valid comparison settings', async () => {
    vi.mocked(runComparison).mockResolvedValue({
      trafficMode: 'skewed',
      requestCount: 100,
      results: [
        { policy: 'LRU', hitRatio: 0.5, missRatio: 0.5, hits: 50, misses: 50, evictions: 45, averageLatencyMs: 77.5 },
        { policy: 'LFU', hitRatio: 0.6, missRatio: 0.4, hits: 60, misses: 40, evictions: 35, averageLatencyMs: 63 },
        { policy: 'FIFO', hitRatio: 0.4, missRatio: 0.6, hits: 40, misses: 60, evictions: 55, averageLatencyMs: 92 },
      ],
    });
    render(<ComparisonView />);
    fireEvent.click(screen.getByRole('button', { name: 'Run comparison' }));

    expect(await screen.findByText(/LFU/)).toBeInTheDocument();
  });

  it('submits one exact custom sequence for every policy', async () => {
    vi.mocked(runComparison).mockResolvedValue({
      trafficMode: 'custom',
      requestCount: 3,
      results: [
        { policy: 'LRU', hitRatio: 2 / 3, missRatio: 1 / 3, hits: 2, misses: 1, evictions: 0, averageLatencyMs: 53.3 },
        { policy: 'LFU', hitRatio: 2 / 3, missRatio: 1 / 3, hits: 2, misses: 1, evictions: 0, averageLatencyMs: 53.3 },
        { policy: 'FIFO', hitRatio: 1 / 3, missRatio: 2 / 3, hits: 1, misses: 2, evictions: 1, averageLatencyMs: 101.7 },
      ],
    });
    render(<ComparisonView />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'custom' } });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'a\nb\na' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run comparison' }));

    await screen.findByText('Highest hit ratio for this workload');
    expect(runComparison).toHaveBeenCalledWith({
      trafficMode: 'custom',
      requestCount: 3,
      capacity: 5,
      cacheLatencyMs: 5,
      originLatencyMs: 150,
      keys: ['a', 'b', 'a'],
    });
  });
});
