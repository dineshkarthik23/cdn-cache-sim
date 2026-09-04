type Topic = 'capacity' | 'latency' | 'traffic' | 'comparisonTraffic';

const COPY: Record<Topic, string> = {
  capacity: 'Smaller means more evictions and a bigger gap between good and bad choices. Try 3–5 items to make the differences dramatic.',
  latency: 'This is the cost of a wrong guess: how much slower an origin miss is than a cache hit. A bigger gap makes the policy matter more.',
  traffic: 'This simulator uses skewed traffic: a few files are popular and the rest are rare. In Compare, switch to uniform traffic to see policy advantages narrow.',
  comparisonTraffic: 'Skewed traffic rewards policies that keep popular files. Uniform traffic gives every file a similar chance, so the policies tend to converge.',
};

interface Props {
  topic: Topic;
}

export default function ParameterGuide({ topic }: Props) {
  return (
    <span className="parameter-guide">
      <span className="parameter-guide-icon" aria-hidden="true">i</span>
      <span className="parameter-guide-card" role="tooltip">{COPY[topic]}</span>
    </span>
  );
}
