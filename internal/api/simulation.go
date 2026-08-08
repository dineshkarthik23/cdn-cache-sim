package api

import (
	"errors"
	"sync"

	"github.com/dineshkarthik23/cdn-cache-sim/internal/cache"
)

var (
	ErrNotStarted      = errors.New("no simulation is active; call POST /start first")
	ErrInvalidPolicy   = errors.New("policy must be LRU, LFU, or FIFO")
	ErrInvalidCapacity = errors.New("capacity must be > 0")
)

type itemInfo struct {
	hitCount int
	asset    cache.Asset
}

type SimulationState struct {
	mu              sync.RWMutex
	active          bool
	policy          string
	capacity        int
	cache           cache.Cache
	cacheLatencyMs  int
	originLatencyMs int

	totalRequests  int64
	totalHits      int64
	totalMisses    int64
	totalEvictions int64
	totalLatencyMs int64

	items map[string]*itemInfo
}

func NewSimulationState() *SimulationState {
	return &SimulationState{}
}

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

type RequestResult struct {
	Hit       bool
	LatencyMs int
	Key       string
}

func (s *SimulationState) ProcessRequest(key string, size int) (*RequestResult, error) {
	s.mu.Lock()
	if !s.active {
		s.mu.Unlock()
		return nil, ErrNotStarted
	}

	_, hit := s.cache.Get(key)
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

type CacheItem struct {
	Key      string `json:"key"`
	HitCount int    `json:"hitCount"`
}

type CacheSnapshot struct {
	Policy   string      `json:"policy"`
	Capacity int         `json:"capacity"`
	Items    []CacheItem `json:"items"`
}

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

type StatsSnapshot struct {
	TotalRequests    int     `json:"totalRequests"`
	Hits             int     `json:"hits"`
	Misses           int     `json:"misses"`
	HitRatio         float64 `json:"hitRatio"`
	Evictions        int     `json:"evictions"`
	AverageLatencyMs float64 `json:"averageLatencyMs"`
}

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
	s.items = make(map[string]*itemInfo)
	return nil
}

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

	for s.cache.Len() > capacity {
		evictedKey, evicted := s.cache.Evict()
		if !evicted {
			break
		}
		s.totalEvictions++
		delete(s.items, evictedKey)
		evictions++
	}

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
