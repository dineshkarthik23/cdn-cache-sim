import type { RequestResult } from '../types';

export interface RequestFeedItem extends RequestResult {
  id: number;
}

interface Props {
  requests: RequestFeedItem[];
  highlighted: boolean;
}

export default function RequestFeed({ requests, highlighted }: Props) {
  return (
    <aside className={`request-feed panel ${highlighted ? 'request-feed--highlighted' : ''}`} aria-live="polite" aria-label="Recent requests">
      <div className="request-feed-header">
        <span className="panel-title">Request feed</span>
        <span className="request-feed-count">latest {requests.length}/8</span>
      </div>
      {requests.length === 0 ? (
        <p className="request-feed-empty">Send a batch to watch requests arrive.</p>
      ) : (
        <ol className="request-feed-list">
          {requests.map((request, index) => (
            <li
              key={request.id}
              className={`request-feed-item request-feed-item--age-${Math.min(index, 5)}`}
            >
              <span className="request-feed-key">{request.key}</span>
              <span className={`request-result-badge ${request.hit ? 'request-result-badge--hit' : 'request-result-badge--miss'}`}>
                {request.hit ? 'HIT' : 'MISS'}
              </span>
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}
