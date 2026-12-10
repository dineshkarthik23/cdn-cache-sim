import type { ComparePolicyResult, RequestTraceSummary, Stats, WorkloadMode } from '../types';
import type { SavedExperiment, SavedExperimentConfiguration } from './experiments';

export interface SimulationExport {
  configuration: SavedExperimentConfiguration;
  stats: Stats;
  requests: RequestTraceSummary[];
}

export interface BenchmarkExport {
  workloadMode: WorkloadMode;
  requestCount: number;
  capacity: number;
  results: ComparePolicyResult[];
}

function csvCell(value: string | number | boolean | undefined): string {
  let text = value === undefined ? '' : String(value);
  if (typeof value === 'string' && /^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function csvRow(values: Array<string | number | boolean | undefined>): string {
  return values.map(csvCell).join(',');
}

export function simulationCsv({ configuration, stats, requests }: SimulationExport): string {
  const rows = [
    csvRow([
      'record_type', 'sequence', 'key', 'policy', 'result', 'latency_ms', 'evicted_key',
      'capacity', 'workload_mode', 'total_requests', 'hits', 'misses', 'hit_ratio',
      'miss_ratio', 'evictions', 'average_latency_ms', 'recorded_request_rows',
    ]),
    csvRow([
      'summary', '', '', configuration.policy, '', '', '', configuration.capacity,
      configuration.workloadMode, stats.totalRequests, stats.hits, stats.misses,
      stats.hitRatio, stats.missRatio, stats.evictions, stats.averageLatencyMs, requests.length,
    ]),
    ...requests.map(request => csvRow([
      'request', request.sequence, request.key, request.policy, request.hit ? 'hit' : 'miss',
      request.latencyMs, request.evictedKey, '', '', '', '', '', '', '', '', '',
      '',
    ])),
  ];
  return `${rows.join('\r\n')}\r\n`;
}

export function benchmarkCsv({ workloadMode, requestCount, capacity, results }: BenchmarkExport): string {
  const rows = [
    csvRow(['policy', 'workload_mode', 'request_count', 'capacity', 'hits', 'misses', 'hit_ratio', 'miss_ratio', 'evictions', 'average_latency_ms']),
    ...results.map(result => csvRow([
      result.policy, workloadMode, requestCount, capacity, result.hits, result.misses,
      result.hitRatio, result.missRatio, result.evictions, result.averageLatencyMs,
    ])),
  ];
  return `${rows.join('\r\n')}\r\n`;
}

export function benchmarkReport({ workloadMode, requestCount, capacity, results }: BenchmarkExport): string {
  return [
    '# Cache policy benchmark',
    '',
    `Workload: ${workloadMode}`,
    `Requests: ${requestCount}`,
    `Cache capacity: ${capacity}`,
    '',
    '## Policy results',
    ...results.map(result => `- ${result.policy}: ${(result.hitRatio * 100).toFixed(1)}% hit ratio, ${result.evictions} evictions, ${result.averageLatencyMs.toFixed(1)} ms average modeled latency.`),
    '',
    'The benchmark replays the same workload per policy. These results describe this workload only.',
    'Latency is derived from configured cache/origin costs, not measured network time.',
    '',
  ].join('\n');
}

export function performanceReport(title: string, configuration: SavedExperimentConfiguration, stats: Stats, requests: RequestTraceSummary[]): string {
  const recentRequests = requests.slice(-20).map(request =>
    `- ${request.sequence}: ${request.key} — ${request.hit ? 'hit' : 'miss'}, ${request.latencyMs} ms${request.evictedKey ? `, evicted ${request.evictedKey}` : ''}`,
  );
  return [
    `# ${title}`,
    '',
    `Policy: ${configuration.policy}`,
    `Capacity: ${configuration.capacity}`,
    `Workload: ${configuration.workloadMode}`,
    `Requests in workload: ${configuration.requestSequence.length}`,
    '',
    '## Performance summary',
    `- Requests processed: ${stats.totalRequests}`,
    `- Hits: ${stats.hits}`,
    `- Misses: ${stats.misses}`,
    `- Hit ratio: ${(stats.hitRatio * 100).toFixed(1)}%`,
    `- Miss ratio: ${(stats.missRatio * 100).toFixed(1)}%`,
    `- Evictions: ${stats.evictions}`,
    `- Average modeled latency: ${stats.averageLatencyMs.toFixed(1)} ms`,
    `- Request trace rows available: ${requests.length}`,
    '',
    'Latency values are the configured cache/origin model costs, not measured network time.',
    '',
    '## Recent request activity',
    ...(recentRequests.length ? recentRequests : ['- No requests recorded.']),
    '',
  ].join('\n');
}

export function experimentJson(experiment: SavedExperiment): string {
  return `${JSON.stringify({ version: 2, experiment }, null, 2)}\n`;
}

export function safeFilename(value: string): string {
  const safe = value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  return safe || 'cachesphere-export';
}

export function downloadFile(filename: string, contents: string, contentType: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: contentType }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
