import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedExperiment } from '../utils/experiments';
import SavedExperimentsPage from './SavedExperimentsPage';
import { downloadFile } from '../utils/exports';

vi.mock('../utils/exports', () => ({
  downloadFile: vi.fn(),
  experimentJson: vi.fn(() => '{"version":2}'),
  safeFilename: vi.fn((value: string) => value),
  simulationCsv: vi.fn(() => 'csv'),
}));

const sample: SavedExperiment = {
  id: 'one',
  title: 'Image workload',
  description: 'Repeated asset requests.',
  savedAt: '2026-12-10T10:00:00.000Z',
  policy: 'LRU',
  capacity: 2,
  cacheItems: 2,
  stats: { totalRequests: 2, hits: 1, misses: 1, hitRatio: 0.5, missRatio: 0.5, evictions: 0, averageLatencyMs: 77.5 },
  configuration: {
    policy: 'LRU',
    capacity: 2,
    cacheLatencyMs: 5,
    originLatencyMs: 150,
    workloadMode: 'custom',
    requestSequence: ['logo.svg', 'logo.svg'],
  },
  requests: [
    { sequence: 1, key: 'logo.svg', policy: 'LRU', hit: false, latencyMs: 150 },
    { sequence: 2, key: 'logo.svg', policy: 'LRU', hit: true, latencyMs: 5 },
  ],
};

function renderPage(experiments = [sample]) {
  const props = {
    experiments,
    onRemove: vi.fn(() => true),
    onRerun: vi.fn(async () => true),
    onNavigate: vi.fn(),
  };
  return { ...render(<SavedExperimentsPage {...props} />), props };
}

describe('SavedExperimentsPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reveals saved description, configuration, and request details', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));

    expect(screen.getByText('Repeated asset requests.')).toBeInTheDocument();
    expect(screen.getAllByText('150 ms')).toHaveLength(2);
    expect(screen.getByText('Recent requests')).toBeInTheDocument();
  });

  it('reruns the selected saved configuration', async () => {
    const { props } = renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Rerun' }));
    await waitFor(() => expect(props.onRerun).toHaveBeenCalledWith(sample));
  });

  it('compares selected stored results without rerunning the benchmark', () => {
    const second = {
      ...sample,
      id: 'two',
      title: 'Sequential workload',
      policy: 'FIFO' as const,
      configuration: { ...sample.configuration, policy: 'FIFO' as const, workloadMode: 'sequential' as const },
    };
    const { props } = renderPage([sample, second]);
    fireEvent.click(screen.getByLabelText('Select Image workload to compare'));
    fireEvent.click(screen.getByLabelText('Select Sequential workload to compare'));

    expect(screen.getByRole('region', { name: 'Saved experiment comparison' })).toBeInTheDocument();
    expect(screen.getAllByText('Sequential workload')).toHaveLength(2);
    expect(props.onRerun).not.toHaveBeenCalled();
  });

  it('requires confirmation before deleting a saved experiment', () => {
    const { props } = renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Image workload' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(props.onRemove).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Delete experiment' }));
    expect(props.onRemove).toHaveBeenCalledWith('one');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('exports experiment configuration and request results in reusable formats', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
    expect(downloadFile).toHaveBeenCalledWith('Image workload.json', '{"version":2}', 'application/json;charset=utf-8');

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(downloadFile).toHaveBeenCalledWith('Image workload.csv', 'csv', 'text/csv;charset=utf-8');
  });

  it('provides a useful empty state', () => {
    const { props } = renderPage([]);
    expect(screen.getByRole('heading', { name: 'No saved experiments yet' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Go to simulator' }));
    expect(props.onNavigate).toHaveBeenCalledWith('simulator');
  });
});
