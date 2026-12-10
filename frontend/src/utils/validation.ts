import type { Policy } from '../types';

export const LIMITS = {
  capacity: { min: 1, max: 10000 },
  latency: { min: 0, max: 60000 },
  batch: { min: 1, max: 500 },
  comparisonRequests: { min: 1, max: 10000 },
};

export function isPolicy(value: string): value is Policy {
  return value === 'LRU' || value === 'LFU' || value === 'FIFO';
}

export function validateInteger(value: number, label: string, min: number, max: number): string | null {
  if (!Number.isFinite(value)) return `${label} must be a number`;
  if (!Number.isInteger(value)) return `${label} must be a whole number`;
  if (value < min) return `${label} must be at least ${min}`;
  if (value > max) return `${label} must be no more than ${max}`;
  return null;
}

export function validateStartSettings(policy: Policy, capacity: number, cacheLatency: number, originLatency: number) {
  const errors: Record<string, string> = {};
  if (!isPolicy(policy)) errors.policy = 'Select a valid cache policy';

  const capacityError = validateInteger(capacity, 'Capacity', LIMITS.capacity.min, LIMITS.capacity.max);
  if (capacityError) errors.capacity = capacityError;
  const cacheLatencyError = validateInteger(cacheLatency, 'Cache hit latency', LIMITS.latency.min, LIMITS.latency.max);
  if (cacheLatencyError) errors.cacheLatency = cacheLatencyError;
  const originLatencyError = validateInteger(originLatency, 'Origin miss latency', LIMITS.latency.min, LIMITS.latency.max);
  if (originLatencyError) errors.originLatency = originLatencyError;

  return errors;
}
