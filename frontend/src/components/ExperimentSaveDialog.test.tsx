import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ExperimentSaveDialog from './ExperimentSaveDialog';

describe('ExperimentSaveDialog', () => {
  it('requires a name and trims saved metadata', () => {
    const onClose = vi.fn();
    const onSave = vi.fn(() => true);
    const { container } = render(<ExperimentSaveDialog suggestedTitle="LRU · 4 requests" onClose={onClose} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText('Experiment name'), { target: { value: '  Asset test  ' } });
    fireEvent.change(screen.getByLabelText(/Description/), { target: { value: '  repeated images  ' } });
    fireEvent.submit(container.querySelector('form')!);

    expect(onSave).toHaveBeenCalledWith('Asset test', 'repeated images');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('shows validation feedback when a name is blank', () => {
    const onSave = vi.fn(() => true);
    const { container } = render(<ExperimentSaveDialog suggestedTitle="" onClose={vi.fn()} onSave={onSave} />);

    fireEvent.submit(container.querySelector('form')!);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an experiment name');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('keeps the dialog open when persistence fails', () => {
    const onClose = vi.fn();
    const onSave = vi.fn(() => false);
    render(<ExperimentSaveDialog suggestedTitle="Saved run" onClose={onClose} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: 'Save experiment' }));
    expect(onSave).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape for keyboard users', () => {
    const onClose = vi.fn();
    render(<ExperimentSaveDialog suggestedTitle="Saved run" onClose={onClose} onSave={() => true} />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
