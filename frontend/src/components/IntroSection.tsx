export default function IntroSection() {
  return (
    <section className="intro-section" aria-labelledby="intro-title">
      <p className="eyebrow">A live cache playground</p>
      <h1 id="intro-title">Fast feels free — until the cache runs out of room.</h1>
      <p>
        A cache keeps recently fetched files close by so repeat requests return quickly. When it fills,
        an eviction policy decides what to forget; the right choice keeps more requests fast.
      </p>
      <div className="intro-memory-diagram" aria-hidden="true">
        <div className="memory-cube"><span>CACHE MEMORY</span><i /><i /><i /><i /><i /><i /></div>
        <div className="memory-flow"><b>REQUESTS</b><span>→ ◇ → ◇</span><strong>CACHE HIT</strong><span>→ ◇</span><em>CACHE MISS</em><span>→ ORIGIN</span></div>
      </div>
    </section>
  );
}
