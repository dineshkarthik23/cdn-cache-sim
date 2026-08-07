package api

import (
	"errors"
	"sync"

	"github.com/dineshkarthik23/cdn-cache-sim/internal/cache"
)

// Sentinel errors returned by SimulationState methods.
var (
	ErrNotStarted    = errors.New("no simulation is active; call POST /start first")
	ErrInvalidPolicy = errors.New("policy must be LRU, LFU, or FIFO")
	ErrInvalidCapacity = errors.New("capacity must be > 0")
)

// itemInfo is the shadow-map entry for each key currently in the cache.
// It holds per-key hit counts and the full Asset for re-insertion on resize.
type itemInfo struct {
	hitCount int
	asset    cache.Asset
}

// SimulationState is a single, in-memory simulation instance.
// A fresh state is created by NewSimulationState; /start initialises it;
// /reset returns it to the zero state.
//
// Stats (requests, hits, misses, evictions, latency) are tracked directly
// in SimulationState so they survive cache recreation during /changeCacheSize.
// cache.Stats() is not used for the API response — only the internal counters below.
type SimulationState struct {
	mu              sync.RWMutex
	active          bool
	policy          string
	capacity        int
	cache           cache.Cache
	cacheLatencyMs  int
	originLatencyMs int

	// Running totals — reset on /start and /reset, preserved across
	// /changePolicy and /changeCacheSize.
	totalRequests  int64
	totalHits      int64
	totalMisses    int64
	totalEvictions int64
	totalLatencyMs int64

	// Shadow map: mirrors which keys are currently in the cache and stores
	// per-key state for the /cache endpoint and for re-insertion on resize.
	// Evicted keys are deleted; the map is cleared on /reset and /changePolicy.
	items map[string]*itemInfo
}

// NewSimulationState creates a zeroed, inactive simulation state.
func NewSimulationState() *SimulationState {
	return &SimulationState{}
}

// newCacheForPolicy constructs a fresh cache for the given policy and capacity.
func newCacheForPolicy(policy string, capacity int) (cache.Cache, error) {
	switch policy {
	case "LRU":
		return cache.NewLRU(capacity), nil
	case "LFU":
		return cache.NewLFU(capacity), nil
	case "FIFO":
		return cache.NewFIFO(capacity), nil
	default:
		return nil, ErrInvalidPolicy
	}
}

// ─── /start ──────────────────────────────────────────────────────────────────

// Start (re)initialises the simulation with the given parameters.
// All stats and cached data from any previous run are discarded.
func (s *SimulationState) Start(policy string, capacity, cacheLatencyMs, originLatencyMs int) error {
	if capacity <= 0 {
		return ErrInvalidCapacity
	}
	c, err := newCacheForPolicy(policy, capacity)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.active = true
	s.policy = policy
	s.capacity = capacity
	s.cache = c
	s.cacheLatencyMs = cacheLatencyMs
	s.originLatencyMs = originLatencyMs
	s.totalRequests = 0
	s.totalHits = 0
	s.totalMisses = 0
	s.totalEvictions = 0
	s.totalLatencyMs = 0
	s.items = make(map[string]*itemInfo)
	return nil
}

// ─── /request ────────────────────────────────────────────────────────────────

// RequestResult is the value returned by ProcessRequest.
type RequestResult struct {
	Hit       bool
	LatencyMs int
	Key       string
}

// ProcessRequest simulates a CDN request for the given key.
// On a hit  → returns cacheLatencyMs.
// On a miss → inserts the asset (evicting if at capacity) and returns originLatencyMs.
// The configured latency is returned as latencyMs; time.Sleep is intentionally
// omitted here so callers control whether to sleep (handlers do; tests use 0ms).
func (s *SimulationState) ProcessRequest(key string, size int) (*RequestResult, error) {
	s.mu.Lock()
	if !s.active {
		s.mu.Unlock()
		return nil, ErrNotStarted
	}

	_, hit := s.cache.Get(key) // updates LRU/LFU internal order as a side-effect
	s.totalRequests++

	var latencyMs int
	if hit {
		latencyMs = s.cacheLatencyMs
		s.totalHits++
		if info, ok := s.items[key]; ok {
			info.hitCount++
		}
	} else {
		latencyMs = s.originLatencyMs
		s.totalMisses++
		// Manual pre-eviction: call Evict() so we know the evicted key and
		// can remove it from the shadow map. This prevents cache.Put() from
		// triggering its own internal eviction opaquely.
		if s.cache.Len() >= s.capacity {
			if evictedKey, evicted := s.cache.Evict(); evicted {
				s.totalEvictions++
				delete(s.items, evictedKey)
			}
		}
		newAsset := cache.Asset{Name: key, Size: size}
		s.cache.Put(key, newAsset)
		s.items[key] = &itemInfo{hitCount: 0, asset: newAsset}
	}
	s.totalLatencyMs += int64(latencyMs)
	s.mu.Unlock()

	return &RequestResult{Hit: hit, LatencyMs: latencyMs, Key: key}, nil
}

// ─── /cache ───────────────────────────────────────────────────────────────────

// CacheItem is one entry in the /cache response.
type CacheItem struct {
	Key      string `json:"key"`
	HitCount int    `json:"hitCount"`
}

// CacheSnapshot is the /cache response body.
type CacheSnapshot struct {
	Policy   string      `json:"policy"`
	Capacity int         `json:"capacity"`
	Items    []CacheItem `json:"items"`
}

// CacheSnapshot returns a point-in-time view of the cache contents.
// Item order is arbitrary (Go map iteration); preserving LRU/LFU/FIFO internal
// order would require adding an iterator method to the cache interface —
// documented as a deviation in phase2_notes.md.
func (s *SimulationState) CacheSnapshot() (*CacheSnapshot, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if !s.active {
		return nil, ErrNotStarted
	}
	items := make([]CacheItem, 0, len(s.items))
	for k, info := range s.items {
		items = append(items, CacheItem{Key: k, HitCount: info.hitCount})
	}
	return &CacheSnapshot{
		Policy:   s.policy,
		Capacity: s.capacity,
		Items:    items,
	}, nil
}

// ─── /stats ──────────────────────────────────────────────────────────────────

// StatsSnapshot is the /stats response body.
type StatsSnapshot struct {
	TotalRequests    int     `json:"totalRequests"`
	Hits             int     `json:"hits"`
	Misses           int     `json:"misses"`
	HitRatio         float64 `json:"hitRatio"`
	Evictions        int     `json:"evictions"`
	AverageLatencyMs float64 `json:"averageLatencyMs"`
}

// StatsSnapshot returns aggregate request statistics.
func (s *SimulationState) StatsSnapshot() (*StatsSnapshot, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if !s.active {
		return nil, ErrNotStarted
	}
	var hitRatio, avgLatency float64
	if s.totalRequests > 0 {
		hitRatio = float64(s.totalHits) / float64(s.totalRequests)
		avgLatency = float64(s.totalLatencyMs) / float64(s.totalRequests)
	}
	return &StatsSnapshot{
		TotalRequests:    int(s.totalRequests),
		Hits:             int(s.totalHits),
		Misses:           int(s.totalMisses),
		HitRatio:         hitRatio,
		Evictions:        int(s.totalEvictions),
		AverageLatencyMs: avgLatency,
	}, nil
}

// ─── /reset ──────────────────────────────────────────────────────────────────

// Reset fully clears all simulation state and statistics.
func (s *SimulationState) Reset() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.active = false
	s.policy = ""
	s.capacity = 0
	s.cache = nil
	s.cacheLatencyMs = 0
	s.originLatencyMs = 0
	s.totalRequests = 0
	s.totalHits = 0
	s.totalMisses = 0
	s.totalEvictions = 0
	s.totalLatencyMs = 0
	s.items = nil
}

// ─── /changePolicy ───────────────────────────────────────────────────────────

// ChangePolicy switches to a new eviction policy with an empty cache.
// Cached items are not migrated. Running statistics are preserved.
func (s *SimulationState) ChangePolicy(policy string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.active {
		return ErrNotStarted
	}
	newCache, err := newCacheForPolicy(policy, s.capacity)
	if err != nil {
		return err
	}
	s.cache = newCache
	s.policy = policy
	s.items = make(map[string]*itemInfo) // clear shadow map; no migration
	return nil
}

// ─── /changeCacheSize ────────────────────────────────────────────────────────

// ChangeCacheSize resizes the cache.
//
// Shrinking: Evict() is called repeatedly until Len() <= newCapacity, per spec.
// All sizes (shrink or expand): the underlying cache is recreated with the new
// capacity and remaining items are re-inserted. This is necessary because the
// cache implementations have an immutable internal capacity set at construction.
// Re-insertion loses LRU order and LFU frequency counts — documented deviation.
//
// Returns the number of items evicted due to the shrink operation.
func (s *SimulationState) ChangeCacheSize(capacity int) (int, error) {
	if capacity <= 0 {
		return 0, ErrInvalidCapacity
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.active {
		return 0, ErrNotStarted
	}

	evictions := 0
	// Evict excess items if shrinking.
	for s.cache.Len() > capacity {
		evictedKey, evicted := s.cache.Evict()
		if !evicted {
			break
		}
		s.totalEvictions++
		delete(s.items, evictedKey)
		evictions++
	}

	// Recreate cache so the internal capacity matches the new value.
	// (Internal capacity is immutable after construction.)
	newCache, err := newCacheForPolicy(s.policy, capacity)
	if err != nil {
		return evictions, err
	}
	for key, info := range s.items {
		newCache.Put(key, info.asset)
	}
	s.cache = newCache
	s.capacity = capacity
	return evictions, nil
}
