import type { Policy } from '../types';

interface PolicyDetails {
  policy: Policy;
  definition: string;
  analogy: string;
  wins: string;
  loses: string;
}

const POLICIES: PolicyDetails[] = [
  {
    policy: 'LRU',
    definition: 'Throws out the file that has gone untouched for the longest time.',
    analogy: 'Like clearing the paper buried deepest on your desk—the thing you have not reached for lately.',
    wins: 'Tends to win when recently used files are likely to be wanted again.',
    loses: 'Can lose when an old but consistently popular file gets pushed aside.',
  },
  {
    policy: 'LFU',
    definition: 'Throws out the file requested the fewest times.',
    analogy: 'Like keeping your most-played songs and deleting the ones you barely ever choose.',
    wins: 'Tends to win when a small set of files stays popular over time.',
    loses: 'Can hang on to yesterday’s favorites after people have moved on.',
  },
  {
    policy: 'FIFO',
    definition: 'Throws out the file that arrived first, regardless of what happened after.',
    analogy: 'Like a shop queue: first in is first out, even if that person suddenly becomes important.',
    wins: 'Tends to be predictable and simple when request patterns do not offer useful clues.',
    loses: 'Can discard a file people still ask for simply because it has been there longest.',
  },
];

interface Props {
  selectedPolicy: Policy;
}

export default function PolicyExplainer({ selectedPolicy }: Props) {
  return (
    <section className="policy-explainer" aria-labelledby="policy-explainer-title">
      <div className="explainer-heading">
        <p className="eyebrow">Choose the rule</p>
        <h2 id="policy-explainer-title">When space is tight, what should the cache forget?</h2>
      </div>
      <div className="policy-card-grid">
        {POLICIES.map(({ policy, definition, analogy, wins, loses }) => (
          <article
            key={policy}
            className={`policy-card policy-card--${policy.toLowerCase()} ${selectedPolicy === policy ? 'policy-card--selected' : ''}`}
            aria-current={selectedPolicy === policy ? 'true' : undefined}
          >
            <div className="policy-card-topline">
              <span className="policy-card-name">{policy}</span>
              {selectedPolicy === policy && <span className="policy-card-selected">selected</span>}
            </div>
            <p className="policy-definition">{definition}</p>
            <p className="policy-analogy">{analogy}</p>
            <dl className="policy-outcomes">
              <div><dt>Best at</dt><dd>{wins}</dd></div>
              <div><dt>Watch for</dt><dd>{loses}</dd></div>
            </dl>
          </article>
        ))}
      </div>
    </section>
  );
}
