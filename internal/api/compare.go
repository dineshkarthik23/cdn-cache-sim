package api

import (
	"encoding/json"
	"net/http"

	"github.com/dineshkarthik23/cdn-cache-sim/internal/cache"
	"github.com/dineshkarthik23/cdn-cache-sim/internal/traffic"
)

// ─── /compare ────────────────────────────────────────────────────────────────
//
// POST /compare runs the same fixed key sequence through fresh LRU, LFU, and
// FIFO instances independently, giving a fair apples-to-apples comparison.
// It does NOT touch the active simulation state managed by SimulationState.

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
		CacheLatencyMs  int    `json:"cacheLatencyMs"`  // accepted but unused in compare
		OriginLatencyMs int    `json:"originLatencyMs"` // accepted but unused in compare
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON: "+err.Error())
		return
	}
	if req.TrafficMode != "skewed" && req.TrafficMode != "uniform" {
		writeError(w, http.StatusBadRequest, "trafficMode must be 'skewed' or 'uniform'")
		return
	}
	if req.RequestCount <= 0 {
		writeError(w, http.StatusBadRequest, "requestCount must be > 0")
		return
	}
	if req.Capacity <= 0 {
		writeError(w, http.StatusBadRequest, "capacity must be > 0")
		return
	}

	// Generate ONE fixed key sequence — identical for all three policies so
	// the comparison is perfectly fair (same cache pressure, same working set).
	keys := make([]string, req.RequestCount)
	for i := range keys {
		keys[i] = traffic.GenerateRequest(req.TrafficMode)
	}

	policies := []string{"LRU", "LFU", "FIFO"}
	results := make([]comparePolicyResult, 0, len(policies))

	for _, policy := range policies {
		c, err := newCacheForPolicy(policy, req.Capacity)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "create cache: "+err.Error())
			return
		}

		hits, misses, evictions := 0, 0, 0
		for _, key := range keys {
			if _, ok := c.Get(key); ok {
				hits++
			} else {
				misses++
				// Mirror the ProcessRequest eviction pattern:
				// manually evict before Put so we can count it.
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
