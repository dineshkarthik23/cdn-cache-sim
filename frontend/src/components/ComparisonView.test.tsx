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
      results: [
        { policy: 'LRU', hitRatio: 0.5, hits: 50, misses: 50, evictions: 45 },
        { policy: 'LFU', hitRatio: 0.6, hits: 60, misses: 40, evictions: 35 },
        { policy: 'FIFO', hitRatio: 0.4, hits: 40, misses: 60, evictions: 55 },
      ],
    });
    render(<ComparisonView />);
    fireEvent.click(screen.getByRole('button', { name: 'Run comparison' }));

    expect(await screen.findByText(/LFU/)).toBeInTheDocument();
  });
});
