import { useState } from 'react';
import type { PageId } from './Sidebar';

interface Props { onNavigate: (page: PageId) => void }

const lessons = [
  { code: 'LRU', title: 'Least recently used', color: 'lru', rule: 'When the cache is full, remove the item whose last access was furthest in the past.', strength: 'Adapts quickly when demand shifts to a new group of items.', tradeoff: 'A one-off scan can displace useful items that were recently active.' },
  { code: 'LFU', title: 'Least frequently used', color: 'lfu', rule: 'When space is needed, remove the item with the fewest accesses.', strength: 'Keeps consistently popular items resident across repeated workloads.', tradeoff: 'Past popularity can linger even after the workload changes.' },
  { code: 'FIFO', title: 'First in, first out', color: 'fifo', rule: 'When the cache is full, remove the item that has been resident the longest.', strength: 'Simple and predictable; a useful baseline for comparison.', tradeoff: 'Does not account for whether an item was accessed recently or often.' },
];

const complexity = [
  { policy: 'LRU', lookup: 'O(1)', insertion: 'O(1)', eviction: 'O(1)', detail: 'Typical hash map + doubly linked list.' },
  { policy: 'LFU', lookup: 'O(1)', insertion: 'O(1)', eviction: 'O(1)', detail: 'Typical frequency buckets + recency tie-break.' },
  { policy: 'FIFO', lookup: 'O(1)', insertion: 'O(1)', eviction: 'O(1)', detail: 'Typical hash map + insertion-order queue.' },
];

const demoAssets = ['article.html', 'logo.svg'];

export default function LearnPage({ onNavigate }: Props) {
  const [cachedAssets, setCachedAssets] = useState<string[]>([]);
  const [demoMessage, setDemoMessage] = useState<string | null>(null);

  function requestAsset(asset: string) {
    const hit = cachedAssets.includes(asset);
    if (!hit) setCachedAssets(current => [...current, asset]);
    setDemoMessage(hit
      ? `Hit: ${asset} was already in the cache, so it can be served without an origin fetch.`
      : `Miss: ${asset} was not cached. The demo fetches it from the origin and stores it for the next request.`);
  }

  function clearDemo() {
    setCachedAssets([]);
    setDemoMessage('The learning cache is empty.');
  }

  return (
    <div className="page-container learn-page">
      <div className="page-heading">
        <span className="eyebrow">Field guide</span>
        <h1>Cache concepts, made practical.</h1>
        <p>Learn how a cache avoids repeat work, then see how an eviction policy affects what stays available.</p>
      </div>

      <section className="learning-fundamentals" aria-labelledby="fundamentals-heading">
        <div className="section-title"><div><span className="section-index">01</span><h2 id="fundamentals-heading">The fundamentals</h2></div><span className="section-caption">A small, faster copy near the request</span></div>
        <div className="fundamental-grid">
          <article className="surface-card fundamental-card"><span className="fundamental-number">01</span><h3>Cache</h3><p>A cache keeps copies of recently or frequently used data so future requests can avoid a slower source.</p></article>
          <article className="surface-card fundamental-card"><span className="fundamental-number">02</span><h3>Hit</h3><p>The requested key is present. The cached copy is returned using the configured cache latency.</p></article>
          <article className="surface-card fundamental-card"><span className="fundamental-number">03</span><h3>Miss</h3><p>The key is absent. The application fetches it from the origin and may store it for later requests.</p></article>
          <article className="surface-card fundamental-card"><span className="fundamental-number">04</span><h3>Eviction</h3><p>When capacity is full, a policy chooses a resident item to remove before another key can enter.</p></article>
        </div>
      </section>

      <section className="surface-card request-flow-section">
        <div className="section-title"><div><span className="section-index">02</span><h2>A request through the cache</h2></div><span className="section-caption">Conceptual flow</span></div>
        <figure className="request-flow-diagram" role="img" aria-label="A request looks up a key in the cache. A hit returns the cached value; a miss fetches the origin and may populate the cache.">
          <div className="flow-step"><span>1</span><strong>Request key</strong><small>article.html</small></div>
          <span className="flow-connector" aria-hidden="true">→</span>
          <div className="flow-step flow-step--cache"><span>2</span><strong>Cache lookup</strong><small>Key present?</small></div>
          <span className="flow-connector" aria-hidden="true">→</span>
          <div className="flow-branches">
            <div className="flow-branch flow-branch--hit"><strong>Hit</strong><small>Return cached value</small></div>
            <div className="flow-branch flow-branch--miss"><strong>Miss</strong><small>Fetch origin · store if allowed</small></div>
          </div>
          <figcaption className="learn-caption">If a miss needs space, the selected eviction policy decides which cached key leaves.</figcaption>
        </figure>
      </section>

      <section className="learning-demo surface-card" aria-labelledby="learning-demo-heading">
        <div className="section-title"><div><span className="section-index">03</span><h2 id="learning-demo-heading">Try a hit and a miss</h2></div><span className="section-caption">A small concept demo · separate from the live simulator</span></div>
        <p className="learn-demo-copy">Request an asset once to load it into this tiny learning cache. Request it again to see a hit.</p>
        <div className="learning-demo-workspace">
          <div className="learning-demo-actions">
            {demoAssets.map(asset => <button type="button" className="button button-secondary" key={asset} onClick={() => requestAsset(asset)}>Request <code>{asset}</code></button>)}
            <button type="button" className="button button-quiet" onClick={clearDemo}>Clear demo cache</button>
          </div>
          <div className="learning-demo-cache" aria-label={`Learning cache contains ${cachedAssets.length} assets`}>
            <span>LEARNING CACHE</span>
            {cachedAssets.length
              ? <ul>{cachedAssets.map(asset => <li key={asset}><code>{asset}</code><span>cached</span></li>)}</ul>
              : <p>Empty · make a request to populate it.</p>}
          </div>
        </div>
        {demoMessage && <p className="learning-demo-result" role="status">{demoMessage}</p>}
      </section>

      <section className="policy-learning-section">
        <div className="section-title"><div><span className="section-index">04</span><h2>Three policies, different trade-offs</h2></div><span className="section-caption">No policy wins for every workload</span></div>
        <div className="lesson-list">{lessons.map((lesson, index) => (
          <article className={`lesson-card lesson-card--${lesson.color}`} key={lesson.code}>
            <div className="lesson-id"><span>0{index + 1}</span><strong>{lesson.code}</strong></div>
            <div className="lesson-content">
              <div className="lesson-heading"><h3>{lesson.title}</h3><span className={`policy-marker policy-marker--${lesson.code.toLowerCase()}`} /></div>
              <p className="lesson-rule">{lesson.rule}</p>
              <div className="lesson-notes"><div><span>GOOD FIT</span><p>{lesson.strength}</p></div><div><span>TRADE-OFF</span><p>{lesson.tradeoff}</p></div></div>
            </div>
          </article>
        ))}</div>
      </section>

      <section className="surface-card complexity-section">
        <div className="section-title"><div><span className="section-index">05</span><h2>Typical operation costs</h2></div><span className="section-caption">Big-O time · implementation dependent</span></div>
        <div className="table-scroll">
          <table className="learning-complexity-table">
            <thead><tr><th scope="col">Policy</th><th scope="col">Lookup</th><th scope="col">Insert</th><th scope="col">Evict</th><th scope="col">Typical data structure</th></tr></thead>
            <tbody>{complexity.map(row => <tr key={row.policy}><th scope="row">{row.policy}</th><td>{row.lookup}</td><td>{row.insertion}</td><td>{row.eviction}</td><td>{row.detail}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="learn-caption">These are common implementations, not a guarantee: data structures, synchronization, and storage costs affect real systems.</p>
      </section>

      <section className="cdn-applications">
        <div><span className="eyebrow">Where caches help</span><h2>From the browser edge to the origin</h2><p>Cache placement changes what work is avoided and how quickly content reaches a user.</p></div>
        <div className="cdn-application-grid">
          <article className="surface-card"><h3>CDN edge</h3><p>Copies static assets near users, reducing origin traffic and round-trip time.</p></article>
          <article className="surface-card"><h3>Application cache</h3><p>Reuses computed responses or shared data across requests to an application service.</p></article>
          <article className="surface-card"><h3>Browser cache</h3><p>Reuses images, scripts, and stylesheets on repeat visits according to freshness rules.</p></article>
        </div>
      </section>

      <section className="learn-next">
        <div><span className="eyebrow">Put it into practice</span><h2>See how the same workload changes the result.</h2><p>Benchmark hit ratios, misses, and evictions across all three policies.</p></div>
        <button type="button" className="button button-primary" onClick={() => onNavigate('compare')}>Compare policies <span aria-hidden="true">→</span></button>
      </section>
    </div>
  );
}
