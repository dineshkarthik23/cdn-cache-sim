import type {
  StartRequest,
  RequestResult,
  CacheState,
  Stats,
  Policy,
  ChangeCacheSizeResult,
  RequestHistory,
  StepBackResult,
  WorkloadRequest,
  WorkloadResult,
} from '../types';

const configuredBase = import.meta.env.VITE_API_BASE_URL?.trim();
const defaultBase = import.meta.env.PROD ? '/api' : 'http://localhost:8080';
export const API_BASE_URL = (configuredBase || defaultBase).replace(/\/+$/, '');

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      ...init,
    });
  } catch {
    throw new ApiError(
      'Unable to reach the CacheSphere API. Verify the backend is running.',
      0,
      'network_error',
    );
  }

  const contentType = response.headers.get('content-type') || '';
  let body: unknown = null;
  if (contentType.includes('application/json')) {
    try {
      body = await response.json();
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    const errorBody = body as { error?: string; code?: string } | null;
    throw new ApiError(
      errorBody?.error || `${response.status} ${response.statusText}`,
      response.status,
      errorBody?.code,
    );
  }

  if (body === null) {
    throw new ApiError('The API returned an empty response.', response.status, 'invalid_response');
  }
  return body as T;
}

export function startSimulation(req: StartRequest) {
  return apiFetch<{ status: string; policy: Policy; capacity: number }>(
    '/start',
    { method: 'POST', body: JSON.stringify(req) }
  );
}

export function sendRequest(key: string, size = 1024) {
  return apiFetch<RequestResult>('/request', {
    method: 'POST',
    body: JSON.stringify({ key, size }),
  });
}

export function stepBack() {
  return apiFetch<StepBackResult>('/stepBack', { method: 'POST' });
}

export function getHistory() {
  return apiFetch<RequestHistory>('/history');
}

export function getHistoryDetail(sequence: number) {
  return apiFetch<RequestResult>(`/history/${encodeURIComponent(sequence)}`);
}

export function generateWorkload(req: WorkloadRequest) {
  return apiFetch<WorkloadResult>('/workload', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export function getCache() {
  return apiFetch<CacheState>('/cache');
}

export function getStats() {
  return apiFetch<Stats>('/stats');
}

export function resetSimulation() {
  return apiFetch<{ status: string }>('/reset', { method: 'POST' });
}

export function changePolicy(policy: Policy) {
  return apiFetch<{ status: string; policy: Policy }>('/changePolicy', {
    method: 'POST',
    body: JSON.stringify({ policy }),
  });
}

export function changeCacheSize(capacity: number) {
  return apiFetch<ChangeCacheSizeResult>('/changeCacheSize', {
    method: 'POST',
    body: JSON.stringify({ capacity }),
  });
}

export function runComparison(req: import('../types').CompareRequest) {
  return apiFetch<import('../types').CompareResult>('/compare', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}
