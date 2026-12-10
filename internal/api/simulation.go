package api

import (
	"errors"
	"sort"
	"sync"

	"github.com/dineshkarthik23/cdn-cache-sim/internal/cache"
)

var (
	ErrNotStarted             = errors.New("no simulation is active; call POST /start first")
	ErrInvalidPolicy          = errors.New("policy must be LRU, LFU, or FIFO")
	ErrInvalidCapacity        = errors.New("capacity must be > 0")
	ErrNoPreviousRequest      = errors.New("there is no previous request to restore")
	ErrHistoryRequestNotFound = errors.New("request history entry was not found")
	ErrHistoryLimitReached    = errors.New("simulation history limit reached; reset the simulation to continue")
)

const MaxSimulationActions = 10000

type itemInfo struct {
	hitCount int
	asset    cache.Asset
}

type simulationActionKind uint8

const (
	actionRequest simulationActionKind = iota
	actionPolicy
	actionResize
)

type simulationAction struct {
	kind     simulationActionKind
	key      string
	size     int
	policy   string
	capacity int
}

type SimulationState struct {
	mu              sync.RWMutex
	active          bool
	policy          string
	capacity        int
	cache           cache.Cache
	cacheLatencyMs  int
	originLatencyMs int

	initialPolicy          string
	initialCapacity        int
	initialCacheLatencyMs  int
	initialOriginLatencyMs int
	actions                []simulationAction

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
	s.initialPolicy = policy
	s.initialCapacity = capacity
	s.initialCacheLatencyMs = cacheLatencyMs
	s.initialOriginLatencyMs = originLatencyMs
	s.actions = nil
	s.totalRequests = 0
	s.totalHits = 0
	s.totalMisses = 0
	s.totalEvictions = 0
	s.totalLatencyMs = 0
	s.items = make(map[string]*itemInfo)
	return nil
}

type RequestResult struct {
	Sequence       int            `json:"sequence"`
	Hit            bool           `json:"hit"`
	LatencyMs      int            `json:"latencyMs"`
	Key            string         `json:"key"`
	Policy         string         `json:"policy"`
	EvictedKey     string         `json:"evictedKey,omitempty"`
	EvictionReason string         `json:"evictionReason,omitempty"`
	BeforeCache    *CacheSnapshot `json:"beforeCache,omitempty"`
	AfterCache     *CacheSnapshot `json:"afterCache,omitempty"`
	Stats          *StatsSnapshot `json:"stats,omitempty"`
}

type RequestTraceSummary struct {
	Sequence       int    `json:"sequence"`
	Key            string `json:"key"`
	Policy         string `json:"policy"`
	Hit            bool   `json:"hit"`
	LatencyMs      int    `json:"latencyMs"`
	EvictedKey     string `json:"evictedKey,omitempty"`
	EvictionReason string `json:"evictionReason,omitempty"`
}

func (s *SimulationState) ProcessRequest(key string, size int) (*RequestResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.active {
		return nil, ErrNotStarted
	}
	if len(s.actions) >= MaxSimulationActions {
		return nil, ErrHistoryLimitReached
	}
	result := s.processRequestLocked(key, size, true)
	s.actions = append(s.actions, simulationAction{kind: actionRequest, key: key, size: size})
	return result, nil
}

func (s *SimulationState) processRequestLocked(key string, size int, withSnapshots bool) *RequestResult {
	var before *CacheSnapshot
	if withSnapshots {
		before = s.cacheSnapshotLocked()
	}

	_, hit := s.cache.Get(key)
	s.totalRequests++

	var latencyMs int
	evictedKey := ""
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
			if key, evicted := s.cache.Evict(); evicted {
				evictedKey = key
				s.totalEvictions++
				delete(s.items, key)
			}
		}
		newAsset := cache.Asset{Name: key, Size: size}
		s.cache.Put(key, newAsset)
		s.items[key] = &itemInfo{hitCount: 0, asset: newAsset}
	}
	s.totalLatencyMs += int64(latencyMs)

	result := &RequestResult{
		Sequence:  int(s.totalRequests),
		Hit:       hit,
		LatencyMs: latencyMs,
		Key:       key,
		Policy:    s.policy,
	}
	if evictedKey != "" {
		result.EvictedKey = evictedKey
		result.EvictionReason = evictionReason(s.policy)
	}
	if withSnapshots {
		result.BeforeCache = before
		result.AfterCache = s.cacheSnapshotLocked()
		result.Stats = s.statsSnapshotLocked()
	}
	return result
}

func evictionReason(policy string) string {
	switch policy {
	case "LRU":
		return "LRU evicted the item that had not been accessed for the longest time."
	case "LFU":
		return "LFU evicted the least frequently accessed item; ties use least-recent access."
	case "FIFO":
		return "FIFO evicted the item that had been in the cache the longest."
	default:
		return "The cache evicted an item to make room."
	}
}

type CacheItem struct {
	Key      string `json:"key"`
	HitCount int    `json:"hitCount"`
}

type CacheSnapshot struct {
	Policy        string      `json:"policy"`
	Capacity      int         `json:"capacity"`
	Items         []CacheItem `json:"items"`
	EvictionOrder []string    `json:"evictionOrder"`
}

func (s *SimulationState) CacheSnapshot() (*CacheSnapshot, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if !s.active {
		return nil, ErrNotStarted
	}
	return s.cacheSnapshotLocked(), nil
}

func (s *SimulationState) cacheSnapshotLocked() *CacheSnapshot {
	items := make([]CacheItem, 0, len(s.items))
	keys := make([]string, 0, len(s.items))
	for key := range s.items {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		info := s.items[key]
		items = append(items, CacheItem{Key: key, HitCount: info.hitCount})
	}
	return &CacheSnapshot{
		Policy:        s.policy,
		Capacity:      s.capacity,
		Items:         items,
		EvictionOrder: s.cache.EvictionOrder(),
	}
}

type StatsSnapshot struct {
	TotalRequests    int     `json:"totalRequests"`
	Hits             int     `json:"hits"`
	Misses           int     `json:"misses"`
	HitRatio         float64 `json:"hitRatio"`
	MissRatio        float64 `json:"missRatio"`
	Evictions        int     `json:"evictions"`
	AverageLatencyMs float64 `json:"averageLatencyMs"`
}

func (s *SimulationState) StatsSnapshot() (*StatsSnapshot, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if !s.active {
		return nil, ErrNotStarted
	}
	return s.statsSnapshotLocked(), nil
}

func (s *SimulationState) statsSnapshotLocked() *StatsSnapshot {
	var hitRatio, missRatio, avgLatency float64
	if s.totalRequests > 0 {
		hitRatio = float64(s.totalHits) / float64(s.totalRequests)
		missRatio = float64(s.totalMisses) / float64(s.totalRequests)
		avgLatency = float64(s.totalLatencyMs) / float64(s.totalRequests)
	}
	return &StatsSnapshot{
		TotalRequests:    int(s.totalRequests),
		Hits:             int(s.totalHits),
		Misses:           int(s.totalMisses),
		HitRatio:         hitRatio,
		MissRatio:        missRatio,
		Evictions:        int(s.totalEvictions),
		AverageLatencyMs: avgLatency,
	}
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
	s.initialPolicy = ""
	s.initialCapacity = 0
	s.initialCacheLatencyMs = 0
	s.initialOriginLatencyMs = 0
	s.actions = nil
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
	if len(s.actions) >= MaxSimulationActions {
		return ErrHistoryLimitReached
	}
	if err := s.changePolicyLocked(policy); err != nil {
		return err
	}
	s.actions = append(s.actions, simulationAction{kind: actionPolicy, policy: policy})
	return nil
}

func (s *SimulationState) changePolicyLocked(policy string) error {
	newCache, err := newCacheForPolicy(policy, s.capacity)
	if err != nil {
		return err
	}
	s.cache = newCache
	s.policy = policy
	s.items = make(map[string]*itemInfo)
	return nil
}

type CacheResizeResult struct {
	Capacity       int           `json:"capacity"`
	EvictedKeys    []string      `json:"evictedKeys"`
	EvictionReason string        `json:"evictionReason,omitempty"`
	Cache          CacheSnapshot `json:"cache"`
	Stats          StatsSnapshot `json:"stats"`
}

func (s *SimulationState) ChangeCacheSize(capacity int) (int, error) {
	result, err := s.ResizeCache(capacity)
	if err != nil {
		return 0, err
	}
	return len(result.EvictedKeys), nil
}

func (s *SimulationState) ResizeCache(capacity int) (*CacheResizeResult, error) {
	if capacity <= 0 {
		return nil, ErrInvalidCapacity
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.active {
		return nil, ErrNotStarted
	}
	if len(s.actions) >= MaxSimulationActions {
		return nil, ErrHistoryLimitReached
	}
	evictedKeys := s.resizeLocked(capacity)
	s.actions = append(s.actions, simulationAction{kind: actionResize, capacity: capacity})
	result := &CacheResizeResult{
		Capacity:    capacity,
		EvictedKeys: append([]string{}, evictedKeys...),
		Cache:       *s.cacheSnapshotLocked(),
		Stats:       *s.statsSnapshotLocked(),
	}
	if len(evictedKeys) > 0 {
		result.EvictionReason = evictionReason(s.policy)
	}
	return result, nil
}

func (s *SimulationState) resizeLocked(capacity int) []string {
	evictedKeys := s.cache.Resize(capacity)
	for _, key := range evictedKeys {
		delete(s.items, key)
		s.totalEvictions++
	}
	s.capacity = capacity
	return evictedKeys
}

type StepBackResult struct {
	Cache CacheSnapshot `json:"cache"`
	Stats StatsSnapshot `json:"stats"`
}

func (s *SimulationState) StepBack() (*StepBackResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.active {
		return nil, ErrNotStarted
	}
	lastRequestAction := -1
	for index := len(s.actions) - 1; index >= 0; index-- {
		if s.actions[index].kind == actionRequest {
			lastRequestAction = index
			break
		}
	}
	if lastRequestAction < 0 {
		return nil, ErrNoPreviousRequest
	}
	s.actions = s.actions[:lastRequestAction]
	if err := s.rebuildLocked(); err != nil {
		return nil, err
	}
	return &StepBackResult{Cache: *s.cacheSnapshotLocked(), Stats: *s.statsSnapshotLocked()}, nil
}

type HistorySnapshot struct {
	Requests []RequestTraceSummary `json:"requests"`
	Total    int                   `json:"total"`
}

func (s *SimulationState) History() (*HistorySnapshot, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if !s.active {
		return nil, ErrNotStarted
	}
	replay, err := s.newReplayLocked()
	if err != nil {
		return nil, err
	}
	requests := make([]RequestTraceSummary, 0)
	for _, action := range s.actions {
		result, err := replay.applyActionLocked(action, false)
		if err != nil {
			return nil, err
		}
		if result != nil {
			requests = append(requests, RequestTraceSummary{
				Sequence:       result.Sequence,
				Key:            result.Key,
				Policy:         result.Policy,
				Hit:            result.Hit,
				LatencyMs:      result.LatencyMs,
				EvictedKey:     result.EvictedKey,
				EvictionReason: result.EvictionReason,
			})
		}
	}
	return &HistorySnapshot{Requests: requests, Total: len(requests)}, nil
}

func (s *SimulationState) HistoryDetail(sequence int) (*RequestResult, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if !s.active {
		return nil, ErrNotStarted
	}
	replay, err := s.newReplayLocked()
	if err != nil {
		return nil, err
	}
	for _, action := range s.actions {
		withSnapshots := action.kind == actionRequest && replay.totalRequests+1 == int64(sequence)
		result, err := replay.applyActionLocked(action, withSnapshots)
		if err != nil {
			return nil, err
		}
		if result != nil && result.Sequence == sequence {
			return result, nil
		}
	}
	return nil, ErrHistoryRequestNotFound
}

func (s *SimulationState) newReplayLocked() (*SimulationState, error) {
	c, err := newCacheForPolicy(s.initialPolicy, s.initialCapacity)
	if err != nil {
		return nil, err
	}
	return &SimulationState{
		active:          true,
		policy:          s.initialPolicy,
		capacity:        s.initialCapacity,
		cache:           c,
		cacheLatencyMs:  s.initialCacheLatencyMs,
		originLatencyMs: s.initialOriginLatencyMs,
		items:           make(map[string]*itemInfo),
	}, nil
}

func (s *SimulationState) rebuildLocked() error {
	replay, err := s.newReplayLocked()
	if err != nil {
		return err
	}
	for _, action := range s.actions {
		if _, err := replay.applyActionLocked(action, false); err != nil {
			return err
		}
	}
	s.active = replay.active
	s.policy = replay.policy
	s.capacity = replay.capacity
	s.cache = replay.cache
	s.cacheLatencyMs = replay.cacheLatencyMs
	s.originLatencyMs = replay.originLatencyMs
	s.totalRequests = replay.totalRequests
	s.totalHits = replay.totalHits
	s.totalMisses = replay.totalMisses
	s.totalEvictions = replay.totalEvictions
	s.totalLatencyMs = replay.totalLatencyMs
	s.items = replay.items
	return nil
}

func (s *SimulationState) applyActionLocked(action simulationAction, withSnapshots bool) (*RequestResult, error) {
	switch action.kind {
	case actionRequest:
		return s.processRequestLocked(action.key, action.size, withSnapshots), nil
	case actionPolicy:
		return nil, s.changePolicyLocked(action.policy)
	case actionResize:
		s.resizeLocked(action.capacity)
		return nil, nil
	default:
		return nil, errors.New("unknown simulation history action")
	}
}
