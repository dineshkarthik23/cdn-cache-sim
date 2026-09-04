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
        <span className="panel-title">SYS:// EVENT LOG</span>
        <span className="request-feed-count">BUFFER {requests.length}/8</span>
      </div>
      {requests.length === 0 ? (
        <p className="request-feed-empty">AWAITING REQUEST STREAM...</p>
      ) : (
        <ol className="request-feed-list">
          {requests.map((request, index) => (
            <li
              key={request.id}
              className={`request-feed-item request-feed-item--age-${Math.min(index, 5)}`}
            >
              <span className="request-feed-key">REQUEST {request.key} → {request.hit ? 'HIT' : 'MISS → FETCH'}</span>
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
