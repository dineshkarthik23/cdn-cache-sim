# CacheSphere

A cache eviction simulator built with **Go** and **React**, written as a learning project.

> **Note:** CacheSphere is not a production CDN. It does not make real network calls, communicate with an origin server, persist data, or manage multiple users.

The project demonstrates the implementation and behavior of three cache eviction policies:

- **LRU (Least Recently Used)**
- **LFU (Least Frequently Used)**
- **FIFO (First In, First Out)**

The policies are exposed through a clean **REST API** and visualized through a live browser-based dashboard.

## Architecture

```
Browser (Client)
cachesphere.vercel.app / localhost:5173
        |
        v
React + TypeScript Dashboard  (Vercel frontend service)
SettingsPanel . StatsPanel . CacheVisualization . ComparisonView
        |  HTTPS / JSON at /api/*
        v
Go REST API Service  (Vercel app service; listens on PORT)
POST /api/start   POST /api/request   GET /api/cache   GET /api/stats
POST /api/reset   POST /api/changePolicy   POST /api/changeCacheSize
POST /api/compare
        |
        v
Cache Engine - internal/cache  (mutex-protected)

+-------------+-------------------+------------------------+
|     LRU     |        LFU        |          FIFO          |
+-------------+-------------------+------------------------+
| HashMap +   | HashMap +         | HashMap +               |
| Doubly      | Frequency Buckets | Insertion-Order Queue   |
| Linked List | + MinFreq Track   |                         |
|    O(1)     |  O(1) amortized   |          O(1)           |
+-------------+-------------------+------------------------+
```

Vercel routes `/api/*` to the Go service and all other paths to the frontend. The frontend uses same-origin `/api` requests in production; local development continues to use `http://localhost:8080`. Existing unprefixed API routes remain available for local use and compatibility.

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
