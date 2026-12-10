import type { RequestTraceSummary } from '../types';

export interface RequestFeedItem extends RequestTraceSummary {
  id: number;
}

interface Props {
  requests: RequestFeedItem[];
}

export default function RequestFeed({ requests }: Props) {
  return (
    <section className="panel request-feed" aria-label="Recent requests">
      <div className="panel-heading"><div><span>Recent requests</span><small>Newest first · current run</small></div></div>
      {requests.length === 0 ? (
        <div className="empty-state compact"><strong>Awaiting requests</strong><p>Send a batch to begin.</p></div>
      ) : (
        <ol>
          {requests.map(request => (
            <li key={request.id}>
              <span className={`request-indicator ${request.hit ? 'request-indicator--hit' : 'request-indicator--miss'}`} aria-hidden="true" />
              <div><strong>{request.key}</strong><small>{request.latencyMs} ms</small></div>
              <span className={`result-chip ${request.hit ? 'result-chip--hit' : 'result-chip--miss'}`}>{request.hit ? 'Hit' : 'Miss'}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
