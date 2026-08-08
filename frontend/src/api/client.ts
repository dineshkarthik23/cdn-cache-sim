import type {
  StartRequest,
  RequestResult,
  CacheState,
  Stats,
  Policy,
  ChangeCacheSizeResult,
} from '../types';

const BASE = 'http://localhost:8080';

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.error) msg = body.error;
    } catch {
      // ignore parse failure — use status text
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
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
