# CacheSphere

<<<<<<< HEAD
A cache eviction simulator built in Go + React, written as a learning project. It is **not a production CDN** — there are no real network calls, no origin server, and no persistent storage. The purpose is to demonstrate correct implementations of LRU, LFU, and FIFO eviction policies, expose them through a clean REST API, and make the results visible in a live browser dashboard.
=======
CacheSphere is a cache eviction simulator built with Go and React. It demonstrates LRU, LFU, and FIFO cache policies through a Go REST API and a live browser dashboard.
>>>>>>> d89d50f (update readme)

This is a learning and portfolio project, not a production CDN. It does not make real origin-server calls, persist data, or manage multiple users.

## Architecture

```text
Browser on http://localhost:5173
        |
        | fetch JSON
        v
React dashboard
  SettingsPanel
  StatsPanel
  CacheVisualization
  ComparisonView
        |
        | HTTP requests to http://localhost:8080
        v
Go REST API
  POST /start
  POST /request
  GET  /cache
  GET  /stats
  POST /reset
  POST /changePolicy
  POST /changeCacheSize
  POST /compare
        |
        v
Cache engine in internal/cache
  LRU  uses a map and doubly linked list
  LFU  uses item lookup, frequency buckets, and min frequency tracking
  FIFO uses a map and insertion-order queue
```

## Requirements

- Go 1.22 or newer
- Node.js 18 or newer
- npm
- Git

## Run From A Fresh Clone

Clone the project and enter the repository:

```bash
git clone https://github.com/dineshkarthik23/cdn-cache-sim.git
cd cdn-cache-sim
```

Start the Go API server in the first terminal:

```bash
go run ./cmd/server
```

Keep that terminal open. The backend listens on:

```text
http://localhost:8080
```

Open a second terminal, go to the same cloned project, install frontend dependencies, and start Vite:

```bash
cd cdn-cache-sim/frontend
npm install
npm run dev
```

Open the dashboard in your browser:

```text
http://localhost:5173
```

In the UI, choose a policy, set the cache capacity and latency values, click Start, then send request batches to watch cache contents and statistics update.

## API Smoke Test

With the backend running, you can test the API directly from another terminal:

```bash
curl -X POST http://localhost:8080/start -H "Content-Type: application/json" -d "{\"policy\":\"LRU\",\"capacity\":5,\"cacheLatencyMs\":5,\"originLatencyMs\":150}"
curl -X POST http://localhost:8080/request -H "Content-Type: application/json" -d "{\"key\":\"logo.png\",\"size\":1024}"
curl http://localhost:8080/stats
curl http://localhost:8080/cache
```

## Build And Test

Run backend tests:

```bash
go test ./...
```

Run the frontend production build:

```bash
cd frontend
npm run build
```

Run the Go race detector when your local Go setup supports CGO:

```bash
go test ./... -race
```

## Notes

- Capacity is item-count based.
- `Asset.Size` is stored but does not affect eviction.
- `/compare` runs LRU, LFU, and FIFO against the same generated request sequence without changing the active simulator state.
- Cache order in `/cache` is not guaranteed because the response is built from Go map iteration.
