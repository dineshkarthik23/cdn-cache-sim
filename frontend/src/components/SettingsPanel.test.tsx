import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import SettingsPanel from './SettingsPanel';
import { generateWorkload, startSimulation } from '../api/client';

vi.mock('../api/client', () => ({
  changeCacheSize: vi.fn(),
  changePolicy: vi.fn(),
  generateWorkload: vi.fn(),
  resetSimulation: vi.fn(),
  startSimulation: vi.fn(),
}));

function renderPanel(overrides: Partial<ComponentProps<typeof SettingsPanel>> = {}) {
  const props: ComponentProps<typeof SettingsPanel> = {
    active: false,
    currentPolicy: null,
    currentCapacity: null,
    restoreConfiguration: null,
    playbackStatus: 'idle',
    requestCursor: 0,
    requestTotal: 0,
    canStepBack: false,
    processing: false,
    speed: 1,
    onSpeedChange: vi.fn(),
    onStart: vi.fn(),
    onQueueWorkload: vi.fn(),
    onPause: vi.fn(),
    onResume: vi.fn(),
    onStepNext: vi.fn(),
    onStepBack: vi.fn(),
    onReset: vi.fn(),
    onStateChange: vi.fn(),
    onResize: vi.fn(),
    onError: vi.fn(),
    ...overrides,
  };
  return { ...render(<SettingsPanel {...props} />), props };
}

describe('SettingsPanel workload and playback controls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not send an empty custom sequence to the API', () => {
    renderPanel();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'custom' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start simulation' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter at least one request key');
    expect(generateWorkload).not.toHaveBeenCalled();
    expect(startSimulation).not.toHaveBeenCalled();
  });

  it('generates the exact custom sequence before starting the backend', async () => {
    vi.mocked(generateWorkload).mockResolvedValue({
      trafficMode: 'custom',
      requestCount: 3,
      keys: ['index.html', 'logo.png', 'index.html'],
    });
    vi.mocked(startSimulation).mockResolvedValue({ status: 'started', policy: 'LRU', capacity: 10 });
    const { props } = renderPanel();

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'custom' } });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'index.html\nlogo.png\nindex.html' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start simulation' }));

    await waitFor(() => {
      expect(startSimulation).toHaveBeenCalledOnce();
      expect(props.onStart).toHaveBeenCalledWith({
        policy: 'LRU',
        capacity: 10,
        cacheLatencyMs: 5,
        originLatencyMs: 150,
        workloadMode: 'custom',
        requestSequence: ['index.html', 'logo.png', 'index.html'],
      });
    });
    expect(generateWorkload).toHaveBeenCalledWith({
      trafficMode: 'custom',
      requestCount: 3,
      keys: ['index.html', 'logo.png', 'index.html'],
    });
  });

  it('routes paused playback actions and speed changes to the controller', () => {
    const { props } = renderPanel({
      active: true,
      playbackStatus: 'paused',
      requestCursor: 1,
      requestTotal: 2,
      canStepBack: true,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next request' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    fireEvent.change(screen.getByLabelText('Playback speed'), { target: { value: '2' } });

    expect(props.onResume).toHaveBeenCalledOnce();
    expect(props.onStepNext).toHaveBeenCalledOnce();
    expect(props.onStepBack).toHaveBeenCalledOnce();
    expect(props.onSpeedChange).toHaveBeenCalledWith(2);
  });

  it('restores saved controls and exact custom request sequence', () => {
    renderPanel({
      restoreConfiguration: {
        policy: 'FIFO',
        capacity: 4,
        cacheLatencyMs: 2,
        originLatencyMs: 80,
        workloadMode: 'custom',
        requestSequence: ['index.html', 'logo.png'],
      },
    });

    expect(screen.getByRole('button', { name: /FIFO/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('spinbutton', { name: /Cache capacity/ })).toHaveValue(4);
    expect(screen.getByRole('textbox', { name: /Request keys/ })).toHaveValue('index.html\nlogo.png');
  });
});
