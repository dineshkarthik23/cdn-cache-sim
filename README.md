# CacheSphere

A cache eviction simulator built in Go + React, written as a learning and portfolio project. It is **not a production CDN** — there are no real network calls, no origin server, and no persistent storage. The purpose is to demonstrate correct, interview-defensible implementations of LRU, LFU, and FIFO eviction policies, expose them through a clean REST API, and make the results visible in a live browser dashboard.

---

## Architecture

```
Browser (localhost:5173)
        │
        │  fetch (JSON)
        ▼
React Dashboard  ──────────────────────────────────────────
  SettingsPanel     StatsPanel     CacheVisualization
  ComparisonView
        │
        │  HTTP (localhost:8080)
        ▼
REST API  (Go standard library net/http)
  POST /start          POST /request      GET  /cache
  GET  /stats          POST /reset        POST /changePolicy
  POST /changeCacheSize                   POST /compare
        │
        │  in-process call
        ▼
Cache Engine  (internal/cache)
  LRU  ─── HashMap + Doubly Linked List  (O(1) get/put/evict)
  LFU  ─── HashMap + Frequency Buckets   (O(1) get/put/evict)
  FIFO ─── HashMap + Queue               (O(1) get/put/evict)
        │
        │  (simulated — no real network)
        ▼
Simulated Origin  (configurable delay, default 150 ms)
```

---

## How to run

**Prerequisites:** Go ≥ 1.22, Node.js ≥ 18

### Backend (port 8080)

```bash
go run cmd/server/main.go
```

### Frontend (port 5173)

```bash
cd frontend
npm install   # first time only
npm run dev
```

Open **http://localhost:5173** in your browser.

### Run all tests

```bash
# Go (race detector requires CGO_ENABLED=1 and a C compiler on Windows)
go test ./... -race -v

# Frontend TypeScript + bundle check
cd frontend && npm run build
```

---

## Design decisions

### LRU — HashMap + Doubly Linked List

The classic O(1) LRU. A `map[string]*node` provides O(1) lookup; a doubly linked list maintains recency order (head = most recent, tail = least recent). On `Get` or `Put`, the node is spliced to the head in O(1). On eviction, the tail is removed in O(1). No sorted structure is needed.

### LFU — Frequency-bucketed, not sorted

Naïve LFU sorts by frequency, which is O(n log n) per eviction. The correct O(1) approach uses a `minFreq` counter and a `map[freq]*doubly_linked_list`. Each list holds all keys at that frequency. On `Get`, a key is promoted from `freq` to `freq+1` — O(1) bucket move. On eviction, the tail of the `minFreq` bucket is removed. Within a frequency bucket, LRU order is used as a tie-breaker.

### FIFO — HashMap + Queue

FIFO tracks insertion order only: `Get` is read-only (no reordering). Implemented with a `map[string]struct{}` for O(1) membership and a `[]string` ring-buffer queue for O(1) dequeue. Because `Get` always mutates stats counters (even in FIFO), the implementation uses `sync.Mutex` rather than `sync.RWMutex`.

### Mutex choice: RWMutex vs Mutex

- **LRU / LFU**: `sync.RWMutex`. `Stats()`, `Len()`, and `Capacity()` take `RLock` (multiple concurrent readers). `Get`, `Put`, `Evict`, and `Reset` take the full `Lock` because they mutate internal order.
- **FIFO**: `sync.Mutex` throughout. `Get` in FIFO does not change eviction order but still updates the stats struct, so there is no read-only fast path worth exposing.

### Capacity = item count, not byte count

`Asset.Size` is stored on the struct for future use but plays no role in eviction decisions. The cache is full when `len(map) >= capacity`, regardless of asset sizes. This keeps the eviction invariants simple and the implementations provably correct.

### What was deliberately deferred

| Feature | Reason deferred |
|---------|-----------------|
| `/compare` chart order | Go map iteration is unordered; ordered iterator would require changing Phase 1 interface |
| LRU order in `/cache` response | Same reason |
| `/changeCacheSize` preserving LRU/LFU order | Cache implementations have immutable internal capacity; recreation loses order. Acceptable for a simulator. |
| TTL / expiry | Out of scope for all 4 phases |
| Multi-session / auth | Out of scope |

---

## Sample results

Real output from `POST /compare` — 1 000 requests, capacity 5, skewed traffic (logo.png 40%, index.html 25%, hero.png 15%):

```json
{
  "results": [
    { "policy": "LRU",  "hitRatio": 0.828, "hits": 828, "misses": 172, "evictions": 167 },
    { "policy": "LFU",  "hitRatio": 0.853, "hits": 853, "misses": 147, "evictions": 142 },
    { "policy": "FIFO", "hitRatio": 0.789, "hits": 789, "misses": 211, "evictions": 206 }
  ]
}
```

**LFU wins** under skewed traffic because it permanently keeps the hot assets (`logo.png`, `index.html`) in cache once they accumulate frequency. LRU is competitive but can briefly evict a hot asset if it goes un-requested for a short window. FIFO is the weakest — it evicts strictly by age with no regard for access frequency or recency.

---
