import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, getCache, startSimulation } from './client';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('API client', () => {
  it('uses a configured or local API base', () => {
    expect(API_BASE_URL.length).toBeGreaterThan(0);
  });

  it('returns parsed backend data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ policy: 'LRU', capacity: 5, items: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )));

    await expect(getCache()).resolves.toEqual({ policy: 'LRU', capacity: 5, items: [] });
  });

  it('preserves backend coded errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: 'capacity must be > 0', code: 'invalid_capacity' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } },
    )));

    await expect(startSimulation({
      policy: 'LRU',
      capacity: 0,
      cacheLatencyMs: 5,
      originLatencyMs: 150,
    })).rejects.toMatchObject({
      status: 400,
      code: 'invalid_capacity',
      message: 'capacity must be > 0',
    });
  });
});
