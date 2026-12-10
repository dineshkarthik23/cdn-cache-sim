import { useState } from 'react';
import type { PageId } from './Sidebar';
import type { SavedExperiment } from '../utils/experiments';
import { downloadFile, experimentJson, safeFilename, simulationCsv } from '../utils/exports';
import AccessibleDialog from './AccessibleDialog';

interface Props {
  experiments: SavedExperiment[];
  onRemove: (id: string) => boolean;
  onRerun: (experiment: SavedExperiment) => Promise<boolean>;
  onNavigate: (page: PageId) => void;
}

export default function SavedExperimentsPage({ experiments, onRemove, onRerun, onNavigate }: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SavedExperiment | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [rerunningId, setRerunningId] = useState<string | null>(null);
  const selected = experiments.filter(experiment => selectedIds.includes(experiment.id));

  function toggleSelected(id: string) {
    setSelectedIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }

  async function rerun(experiment: SavedExperiment) {
    setRerunningId(experiment.id);
    if (!await onRerun(experiment)) setRerunningId(null);
  }

  function confirmDelete() {
    if (!pendingDelete) return;
    if (onRemove(pendingDelete.id)) {
      setSelectedIds(current => current.filter(id => id !== pendingDelete.id));
      setExpandedId(current => current === pendingDelete.id ? null : current);
      setPendingDelete(null);
    }
  }

  return (
    <div className="page-container saved-page">
      <div className="page-heading page-heading--row">
        <div>
          <span className="eyebrow">Local library</span>
          <h1>Saved experiments</h1>
          <p>Named snapshots include the exact request sequence and results. They stay in this browser.</p>
        </div>
        <button type="button" className="button button-primary" onClick={() => onNavigate('simulator')}>Open simulator <span aria-hidden="true">→</span></button>
      </div>

      {experiments.length > 1 && (
        <div className="experiment-compare-toolbar">
          <p>{selected.length < 2 ? 'Select at least two experiments to compare saved results.' : `${selected.length} saved results selected.`}</p>
          {selected.length > 0 && <button type="button" className="button button-quiet" onClick={() => setSelectedIds([])}>Clear selection</button>}
        </div>
      )}

      {!experiments.length ? (
        <section className="empty-panel surface-card">
          <span className="empty-icon" aria-hidden="true">◇</span>
          <h2>No saved experiments yet</h2>
          <p>Run a simulation, then choose “Save experiment” to name and describe a reusable snapshot.</p>
          <button type="button" className="button button-secondary" onClick={() => onNavigate('simulator')}>Go to simulator</button>
        </section>
      ) : (
        <div className="saved-list">
          {experiments.map(experiment => {
            const expanded = expandedId === experiment.id;
            const replayable = experiment.configuration.requestSequence.length > 0;
            return (
              <article className="saved-card surface-card" key={experiment.id}>
                <div className="saved-card-main">
                  <span className={`policy-marker policy-marker--${experiment.policy.toLowerCase()}`} aria-hidden="true" />
                  <div>
                    <span className="saved-policy">{experiment.policy} POLICY · {experiment.configuration.workloadMode.toUpperCase()}</span>
                    <h2>{experiment.title}</h2>
                    <p>Saved {new Date(experiment.savedAt).toLocaleString()} · capacity {experiment.capacity} · {experiment.cacheItems} items resident</p>
                  </div>
                </div>
                <div className="saved-metrics" aria-label={`${experiment.title} performance`}>
                  <div><strong>{(experiment.stats.hitRatio * 100).toFixed(1)}%</strong><span>Hit ratio</span></div>
                  <div><strong>{experiment.stats.totalRequests}</strong><span>Requests</span></div>
                  <div><strong>{experiment.stats.evictions}</strong><span>Evictions</span></div>
                  <div><strong>{experiment.stats.averageLatencyMs.toFixed(1)} ms</strong><span>Avg. latency</span></div>
                </div>
                <div className="saved-card-actions">
                  <label className="experiment-compare-select">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(experiment.id)}
                      onChange={() => toggleSelected(experiment.id)}
                      aria-label={`Select ${experiment.title} to compare`}
                    />
                    <span>Compare</span>
                  </label>
                  <button
                    type="button"
                    className="button button-quiet"
                    aria-expanded={expanded}
                    aria-controls={`experiment-details-${experiment.id}`}
                    onClick={() => setExpandedId(expanded ? null : experiment.id)}
                  >{expanded ? 'Hide details' : 'View details'}</button>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={!replayable || rerunningId !== null}
                    title={replayable ? 'Replay this exact request sequence' : 'This older snapshot has no replayable request sequence'}
                    onClick={() => void rerun(experiment)}
                  >{rerunningId === experiment.id ? 'Loading…' : 'Rerun'}</button>
                  <button
                    type="button"
                    className="button button-quiet"
                    onClick={() => downloadFile(`${safeFilename(experiment.title)}.json`, experimentJson(experiment), 'application/json;charset=utf-8')}
                  >Export JSON</button>
                  <button
                    type="button"
                    className="button button-quiet"
                    onClick={() => downloadFile(`${safeFilename(experiment.title)}.csv`, simulationCsv({
                      configuration: experiment.configuration,
                      stats: experiment.stats,
                      requests: experiment.requests,
                    }), 'text/csv;charset=utf-8')}
                  >Export CSV</button>
                  <button
                    type="button"
                    className="button button-quiet"
                    onClick={() => setPendingDelete(experiment)}
                    aria-label={`Delete ${experiment.title}`}
                  >Delete</button>
                </div>

                {expanded && (
                  <section className="experiment-details" id={`experiment-details-${experiment.id}`} aria-label={`${experiment.title} details`}>
                    {experiment.description && <p className="experiment-description">{experiment.description}</p>}
                    <dl className="experiment-configuration">
                      <div><dt>Capacity</dt><dd>{experiment.configuration.capacity}</dd></div>
                      <div><dt>Hit latency</dt><dd>{experiment.configuration.cacheLatencyMs} ms</dd></div>
                      <div><dt>Miss latency</dt><dd>{experiment.configuration.originLatencyMs} ms</dd></div>
                      <div><dt>Workload</dt><dd>{experiment.configuration.workloadMode}</dd></div>
                      <div><dt>Replay sequence</dt><dd>{experiment.configuration.requestSequence.length} keys</dd></div>
                    </dl>
                    {!replayable && <p className="saved-legacy-note">This snapshot predates request recording, so its original workload cannot be replayed.</p>}
                    {experiment.requests.length > 0 ? (
                      <div className="experiment-request-list">
                        <strong>Recent requests</strong>
                        <ol>
                          {experiment.requests.slice(-20).map(request => (
                            <li key={`${request.sequence}-${request.key}`}>
                              <span>{request.sequence}</span><code>{request.key}</code><span>{request.hit ? 'Hit' : 'Miss'}</span>
                              <span>{request.latencyMs} ms</span>{request.evictedKey && <small>Evicted {request.evictedKey}</small>}
                            </li>
                          ))}
                        </ol>
                        {experiment.requests.length > 20 && <small>Showing the latest 20 of {experiment.requests.length} recorded requests.</small>}
                      </div>
                    ) : <p className="muted-copy">No request trace was recorded for this saved snapshot.</p>}
                  </section>
                )}
              </article>
            );
          })}
        </div>
      )}

      {selected.length >= 2 && (
        <section className="surface-card saved-comparison" aria-label="Saved experiment comparison">
          <div className="section-title">
            <div><span className="section-index">01</span><h2>Compare saved results</h2></div>
            <span className="section-caption">Stored outcomes · no new requests are sent</span>
          </div>
          <p className="saved-comparison-note">Compare workload and capacity alongside results; hit ratios are meaningful only when the workloads are comparable.</p>
          <div className="table-scroll">
            <table className="saved-comparison-table">
              <thead><tr><th scope="col">Experiment</th><th scope="col">Policy</th><th scope="col">Workload</th><th scope="col">Capacity</th><th scope="col">Requests</th><th scope="col">Hit ratio</th><th scope="col">Evictions</th><th scope="col">Avg. latency</th></tr></thead>
              <tbody>
                {selected.map(experiment => (
                  <tr key={experiment.id}>
                    <th scope="row">{experiment.title}</th>
                    <td>{experiment.policy}</td>
                    <td>{experiment.configuration.workloadMode}</td>
                    <td>{experiment.capacity}</td>
                    <td>{experiment.stats.totalRequests}</td>
                    <td>{(experiment.stats.hitRatio * 100).toFixed(1)}%</td>
                    <td>{experiment.stats.evictions}</td>
                    <td>{experiment.stats.averageLatencyMs.toFixed(1)} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {experiments.length > 0 && <p className="saved-footnote">Experiments are versioned and stored locally; they are not uploaded or synchronized to a server.</p>}

      {pendingDelete && (
        <AccessibleDialog
          title="Delete saved experiment?"
          description={`“${pendingDelete.title}” and its local request history will be removed from this browser.`}
          role="alertdialog"
          onClose={() => setPendingDelete(null)}
        >
          <div className="dialog-actions">
            <button type="button" className="button button-secondary" onClick={() => setPendingDelete(null)}>Keep experiment</button>
            <button type="button" className="button button-danger" onClick={confirmDelete}>Delete experiment</button>
          </div>
        </AccessibleDialog>
      )}
    </div>
  );
}
