package api

import (
	"net/http"

	"github.com/dineshkarthik23/cdn-cache-sim/internal/cache"
	"github.com/dineshkarthik23/cdn-cache-sim/internal/traffic"
)

type comparePolicyResult struct {
	Policy           string  `json:"policy"`
	HitRatio         float64 `json:"hitRatio"`
	MissRatio        float64 `json:"missRatio"`
	Hits             int     `json:"hits"`
	Misses           int     `json:"misses"`
	Evictions        int     `json:"evictions"`
	AverageLatencyMs float64 `json:"averageLatencyMs"`
}

func (h *Handler) handleCompare(w http.ResponseWriter, r *http.Request) {
	var req struct {
		TrafficMode     string   `json:"trafficMode"`
		RequestCount    int      `json:"requestCount"`
		Capacity        int      `json:"capacity"`
		CacheLatencyMs  int      `json:"cacheLatencyMs"`
		OriginLatencyMs int      `json:"originLatencyMs"`
		WorkingSetSize  int      `json:"workingSetSize"`
		BurstSize       int      `json:"burstSize"`
		Keys            []string `json:"keys"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeCodedError(w, http.StatusBadRequest, "invalid_json", "invalid JSON: "+err.Error())
		return
	}
	if req.RequestCount <= 0 || req.RequestCount > MaxCompareRequests {
		writeCodedError(w, http.StatusBadRequest, "invalid_request_count", "requestCount must be between 1 and 10000")
		return
	}
	if msg := validateCapacity(req.Capacity); msg != "" {
		writeCodedError(w, http.StatusBadRequest, "invalid_capacity", msg)
		return
	}
	if msg := validateLatency(req.CacheLatencyMs); msg != "" {
		writeCodedError(w, http.StatusBadRequest, "invalid_latency", "cache latency: "+msg)
		return
	}
	if msg := validateLatency(req.OriginLatencyMs); msg != "" {
		writeCodedError(w, http.StatusBadRequest, "invalid_latency", "origin latency: "+msg)
		return
	}
	workload := workloadRequest{
		TrafficMode:    req.TrafficMode,
		RequestCount:   req.RequestCount,
		WorkingSetSize: req.WorkingSetSize,
		BurstSize:      req.BurstSize,
		Keys:           req.Keys,
	}
	if msg := validateWorkload(workload); msg != "" {
		writeCodedError(w, http.StatusBadRequest, "invalid_workload", msg)
		return
	}
	keys, err := traffic.GenerateSequence(req.TrafficMode, req.RequestCount, req.WorkingSetSize, req.BurstSize, req.Keys)
	if err != nil {
		writeCodedError(w, http.StatusBadRequest, "invalid_workload", err.Error())
		return
	}

	policies := []string{"LRU", "LFU", "FIFO"}
	results := make([]comparePolicyResult, 0, len(policies))

	for _, policy := range policies {
		c, err := newCacheForPolicy(policy, req.Capacity)
		if err != nil {
			writeCodedError(w, http.StatusInternalServerError, "internal_error", "create cache: "+err.Error())
			return
		}

		hits, misses, evictions := 0, 0, 0
		for _, key := range keys {
			if _, ok := c.Get(key); ok {
				hits++
			} else {
				misses++
				if c.Len() >= c.Capacity() {
					if _, evicted := c.Evict(); evicted {
						evictions++
					}
				}
				c.Put(key, cache.Asset{Name: key, Size: 1024})
			}
		}

		total := len(keys)
		hitRatio := float64(hits) / float64(total)
		missRatio := float64(misses) / float64(total)
		avgLatency := (float64(hits*req.CacheLatencyMs) + float64(misses*req.OriginLatencyMs)) / float64(total)
		results = append(results, comparePolicyResult{
			Policy:           policy,
			HitRatio:         hitRatio,
			MissRatio:        missRatio,
			Hits:             hits,
			Misses:           misses,
			Evictions:        evictions,
			AverageLatencyMs: avgLatency,
		})
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"trafficMode":  req.TrafficMode,
		"requestCount": len(keys),
		"results":      results,
	})
}
