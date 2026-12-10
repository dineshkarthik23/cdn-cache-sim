package api

import (
	"net/http"

	"github.com/dineshkarthik23/cdn-cache-sim/internal/cache"
	"github.com/dineshkarthik23/cdn-cache-sim/internal/traffic"
)

type comparePolicyResult struct {
	Policy    string  `json:"policy"`
	HitRatio  float64 `json:"hitRatio"`
	Hits      int     `json:"hits"`
	Misses    int     `json:"misses"`
	Evictions int     `json:"evictions"`
}

func (h *Handler) handleCompare(w http.ResponseWriter, r *http.Request) {
	var req struct {
		TrafficMode     string `json:"trafficMode"`
		RequestCount    int    `json:"requestCount"`
		Capacity        int    `json:"capacity"`
		CacheLatencyMs  int    `json:"cacheLatencyMs"`
		OriginLatencyMs int    `json:"originLatencyMs"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeCodedError(w, http.StatusBadRequest, "invalid_json", "invalid JSON: "+err.Error())
		return
	}
	if req.TrafficMode != "skewed" && req.TrafficMode != "uniform" {
		writeCodedError(w, http.StatusBadRequest, "invalid_traffic_mode", "trafficMode must be 'skewed' or 'uniform'")
		return
	}
	if req.RequestCount <= 0 {
		writeCodedError(w, http.StatusBadRequest, "invalid_request_count", "requestCount must be > 0")
		return
	}
	if req.RequestCount > MaxCompareRequests {
		writeCodedError(w, http.StatusBadRequest, "invalid_request_count", "requestCount must be <= 10000")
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

	keys := make([]string, req.RequestCount)
	for i := range keys {
		keys[i] = traffic.GenerateRequest(req.TrafficMode)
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

		hitRatio := 0.0
		if req.RequestCount > 0 {
			hitRatio = float64(hits) / float64(req.RequestCount)
		}

		results = append(results, comparePolicyResult{
			Policy:    policy,
			HitRatio:  hitRatio,
			Hits:      hits,
			Misses:    misses,
			Evictions: evictions,
		})
	}

	writeJSON(w, http.StatusOK, map[string]any{"results": results})
}
