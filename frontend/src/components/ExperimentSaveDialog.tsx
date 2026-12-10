import { useState, type FormEvent } from 'react';
import AccessibleDialog from './AccessibleDialog';

interface Props {
  suggestedTitle: string;
  onClose: () => void;
  onSave: (title: string, description: string) => boolean;
}

export default function ExperimentSaveDialog({ suggestedTitle, onClose, onSave }: Props) {
  const [title, setTitle] = useState(suggestedTitle);
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedTitle = title.trim();
    if (!normalizedTitle) {
      setError('Enter an experiment name.');
      return;
    }
    if (normalizedTitle.length > 100 || description.length > 500) {
      setError('Use a name up to 100 characters and a description up to 500 characters.');
      return;
    }
    if (onSave(normalizedTitle, description.trim())) onClose();
  }

  return (
    <AccessibleDialog
      title="Save experiment"
      description="Keep the exact workload, settings, and measured results in this browser."
      onClose={onClose}
    >
      <form className="dialog-form" onSubmit={submit}>
        <label>
          <span>Experiment name</span>
          <input
            className="input-field"
            autoFocus
            maxLength={100}
            required
            value={title}
            onChange={event => setTitle(event.target.value)}
            aria-describedby={error ? 'experiment-save-error' : undefined}
          />
        </label>
        <label>
          <span>Description <small>Optional</small></span>
          <textarea
            className="input-field"
            maxLength={500}
            rows={4}
            value={description}
            onChange={event => setDescription(event.target.value)}
          />
        </label>
        {error && <p className="field-error" id="experiment-save-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="button button-primary">Save experiment</button>
        </div>
      </form>
    </AccessibleDialog>
  );
}
