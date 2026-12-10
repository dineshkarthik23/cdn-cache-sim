import type { PageId } from './Sidebar';

interface Props { onNavigate: (page: PageId) => void }

const lessons = [
  { code: 'LRU', title: 'Least recently used', color: 'lru', rule: 'When the cache is full, remove the item whose last access was furthest in the past.', strength: 'Adapts quickly when demand shifts to a new group of items.', tradeoff: 'A one-off scan can displace useful items that were recently active.' },
  { code: 'LFU', title: 'Least frequently used', color: 'lfu', rule: 'When space is needed, remove the item with the fewest accesses.', strength: 'Keeps consistently popular items resident across repeated workloads.', tradeoff: 'Past popularity can linger even after the workload changes.' },
  { code: 'FIFO', title: 'First in, first out', color: 'fifo', rule: 'When the cache is full, remove the item that has been resident the longest.', strength: 'Simple and predictable; a useful baseline for comparison.', tradeoff: 'Does not account for whether an item was accessed recently or often.' },
];

export default function LearnPage({ onNavigate }: Props) {
  return (
    <div className="page-container learn-page">
      <div className="page-heading"><span className="eyebrow">Field guide</span><h1>Cache policies, explained.</h1><p>A cache has limited space. An eviction policy decides which item leaves when a new one needs to enter.</p></div>
      <section className="learning-intro surface-card"><span className="learning-icon">i</span><div><h2>Why the policy matters</h2><p>A cache hit avoids a slower origin fetch; a miss must go back to the source. The policy cannot prevent every miss, but it changes which future requests are likely to hit. The best choice depends on the shape of your workload.</p></div></section>
      <div className="lesson-list">{lessons.map((lesson, index) => <article className={`lesson-card lesson-card--${lesson.color}`} key={lesson.code}>
        <div className="lesson-id"><span>0{index + 1}</span><strong>{lesson.code}</strong></div>
        <div className="lesson-content"><div className="lesson-heading"><h2>{lesson.title}</h2><span className={`policy-marker policy-marker--${lesson.code.toLowerCase()}`} /></div><p className="lesson-rule">{lesson.rule}</p><div className="lesson-notes"><div><span>GOOD FIT</span><p>{lesson.strength}</p></div><div><span>TRADE-OFF</span><p>{lesson.tradeoff}</p></div></div></div>
      </article>)}</div>
      <section className="learn-next"><div><span className="eyebrow">Put it into practice</span><h2>See how the same workload changes the result.</h2><p>Run a benchmark and compare hit ratios, misses, and evictions across all three policies.</p></div><button type="button" className="button button-primary" onClick={() => onNavigate('compare')}>Compare policies <span aria-hidden="true">→</span></button></section>
    </div>
  );
}
