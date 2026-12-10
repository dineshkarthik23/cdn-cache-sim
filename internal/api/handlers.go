package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/dineshkarthik23/cdn-cache-sim/internal/traffic"
)

type Handler struct {
	state *SimulationState
}

func NewHandler(state *SimulationState) *Handler {
	return &Handler{state: state}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeCodedError(w http.ResponseWriter, status int, code, msg string) {
	writeJSON(w, status, map[string]string{"error": msg, "code": code})
}

type startRequest struct {
	Policy          string `json:"policy"`
	Capacity        int    `json:"capacity"`
	CacheLatencyMs  int    `json:"cacheLatencyMs"`
	OriginLatencyMs int    `json:"originLatencyMs"`
}

func (h *Handler) handleStart(w http.ResponseWriter, r *http.Request) {
	var req startRequest
	if err := decodeJSON(r, &req); err != nil {
		writeCodedError(w, http.StatusBadRequest, "invalid_json", "invalid JSON: "+err.Error())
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
	if err := h.state.Start(req.Policy, req.Capacity, req.CacheLatencyMs, req.OriginLatencyMs); err != nil {
		writeCodedError(w, http.StatusBadRequest, "invalid_policy", err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status":   "started",
		"policy":   req.Policy,
		"capacity": req.Capacity,
	})
}

func (h *Handler) handleRequest(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Key  string `json:"key"`
		Size *int   `json:"size"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeCodedError(w, http.StatusBadRequest, "invalid_json", "invalid JSON: "+err.Error())
		return
	}
	if msg := validateKey(req.Key); msg != "" {
		writeCodedError(w, http.StatusBadRequest, "invalid_key", msg)
		return
	}
	size := 1024
	if req.Size != nil {
		size = *req.Size
	}
	if msg := validateSize(size); msg != "" {
		writeCodedError(w, http.StatusBadRequest, "invalid_size", msg)
		return
	}

	result, err := h.state.ProcessRequest(req.Key, size)
	if err != nil {
		if errors.Is(err, ErrNotStarted) {
			writeCodedError(w, http.StatusBadRequest, "not_started", err.Error())
			return
		}
		if errors.Is(err, ErrHistoryLimitReached) {
			writeCodedError(w, http.StatusConflict, "history_limit", err.Error())
			return
		}
		writeCodedError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	if result.LatencyMs > 0 {
		timer := time.NewTimer(time.Duration(result.LatencyMs) * time.Millisecond)
		select {
		case <-timer.C:
		case <-r.Context().Done():
			if !timer.Stop() {
				select {
				case <-timer.C:
				default:
				}
			}
			return
		}
	}

	writeJSON(w, http.StatusOK, result)
}

func (h *Handler) handleGetCache(w http.ResponseWriter, r *http.Request) {
	snap, err := h.state.CacheSnapshot()
	if err != nil {
		writeCodedError(w, http.StatusBadRequest, "not_started", err.Error())
		return
	}
	writeJSON(w, http.StatusOK, snap)
}

func (h *Handler) handleGetStats(w http.ResponseWriter, r *http.Request) {
	snap, err := h.state.StatsSnapshot()
	if err != nil {
		writeCodedError(w, http.StatusBadRequest, "not_started", err.Error())
		return
	}
	writeJSON(w, http.StatusOK, snap)
}

func (h *Handler) handleReset(w http.ResponseWriter, r *http.Request) {
	h.state.Reset()
	writeJSON(w, http.StatusOK, map[string]string{"status": "reset"})
}

func (h *Handler) handleChangePolicy(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Policy string `json:"policy"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeCodedError(w, http.StatusBadRequest, "invalid_json", "invalid JSON: "+err.Error())
		return
	}
	if err := h.state.ChangePolicy(req.Policy); err != nil {
		code := "invalid_policy"
		status := http.StatusBadRequest
		if errors.Is(err, ErrNotStarted) {
			code = "not_started"
		} else if errors.Is(err, ErrHistoryLimitReached) {
			code = "history_limit"
			status = http.StatusConflict
		}
		writeCodedError(w, status, code, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"status": "ok",
		"policy": req.Policy,
	})
}

func (h *Handler) handleChangeCacheSize(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Capacity int `json:"capacity"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeCodedError(w, http.StatusBadRequest, "invalid_json", "invalid JSON: "+err.Error())
		return
	}
	if msg := validateCapacity(req.Capacity); msg != "" {
		writeCodedError(w, http.StatusBadRequest, "invalid_capacity", msg)
		return
	}
	result, err := h.state.ResizeCache(req.Capacity)
	if err != nil {
		code := "invalid_capacity"
		status := http.StatusBadRequest
		if errors.Is(err, ErrNotStarted) {
			code = "not_started"
		} else if errors.Is(err, ErrHistoryLimitReached) {
			code = "history_limit"
			status = http.StatusConflict
		}
		writeCodedError(w, status, code, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status":         "ok",
		"capacity":       req.Capacity,
		"evictions":      len(result.EvictedKeys),
		"evictedKeys":    result.EvictedKeys,
		"evictionReason": result.EvictionReason,
		"cache":          result.Cache,
		"stats":          result.Stats,
	})
}

type workloadRequest struct {
	TrafficMode    string   `json:"trafficMode"`
	RequestCount   int      `json:"requestCount"`
	WorkingSetSize int      `json:"workingSetSize"`
	BurstSize      int      `json:"burstSize"`
	Keys           []string `json:"keys"`
}

func (h *Handler) handleGenerateWorkload(w http.ResponseWriter, r *http.Request) {
	var req workloadRequest
	if err := decodeJSON(r, &req); err != nil {
		writeCodedError(w, http.StatusBadRequest, "invalid_json", "invalid JSON: "+err.Error())
		return
	}
	if req.RequestCount <= 0 || req.RequestCount > MaxWorkloadRequests {
		writeCodedError(w, http.StatusBadRequest, "invalid_request_count", "requestCount must be between 1 and 500")
		return
	}
	if msg := validateWorkload(req); msg != "" {
		writeCodedError(w, http.StatusBadRequest, "invalid_workload", msg)
		return
	}
	keys, err := traffic.GenerateSequence(req.TrafficMode, req.RequestCount, req.WorkingSetSize, req.BurstSize, req.Keys)
	if err != nil {
		writeCodedError(w, http.StatusBadRequest, "invalid_workload", err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"trafficMode":  req.TrafficMode,
		"requestCount": len(keys),
		"keys":         keys,
	})
}

func validateWorkload(req workloadRequest) string {
	if req.TrafficMode != "uniform" && req.TrafficMode != "skewed" && req.TrafficMode != "sequential" &&
		req.TrafficMode != "repeating" && req.TrafficMode != "burst" && req.TrafficMode != "custom" {
		return "trafficMode must be uniform, skewed, sequential, repeating, burst, or custom"
	}
	if (req.TrafficMode == "repeating" || req.TrafficMode == "burst") &&
		(req.WorkingSetSize < 0 || req.WorkingSetSize > 9) {
		return "workingSetSize must be between 1 and 9"
	}
	if req.TrafficMode == "burst" && (req.BurstSize < 0 || req.BurstSize > req.RequestCount) {
		return "burstSize must be between 1 and requestCount"
	}
	if req.TrafficMode == "custom" {
		if len(req.Keys) != req.RequestCount {
			return "custom workload must contain exactly requestCount keys"
		}
		for _, key := range req.Keys {
			if msg := validateKey(key); msg != "" {
				return "invalid custom key: " + msg
			}
		}
	} else if len(req.Keys) > 0 {
		return "keys may only be provided for custom traffic"
	}
	return ""
}

func (h *Handler) handleGetHistory(w http.ResponseWriter, r *http.Request) {
	history, err := h.state.History()
	if err != nil {
		writeCodedError(w, http.StatusBadRequest, "not_started", err.Error())
		return
	}
	writeJSON(w, http.StatusOK, history)
}

func (h *Handler) handleGetHistoryDetail(w http.ResponseWriter, r *http.Request) {
	sequence, err := strconv.Atoi(r.PathValue("sequence"))
	if err != nil || sequence <= 0 {
		writeCodedError(w, http.StatusBadRequest, "invalid_sequence", "sequence must be a positive integer")
		return
	}
	detail, err := h.state.HistoryDetail(sequence)
	if err != nil {
		if errors.Is(err, ErrNotStarted) {
			writeCodedError(w, http.StatusBadRequest, "not_started", err.Error())
			return
		}
		writeCodedError(w, http.StatusNotFound, "history_not_found", err.Error())
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (h *Handler) handleStepBack(w http.ResponseWriter, r *http.Request) {
	result, err := h.state.StepBack()
	if err != nil {
		if errors.Is(err, ErrNotStarted) {
			writeCodedError(w, http.StatusBadRequest, "not_started", err.Error())
			return
		}
		if errors.Is(err, ErrNoPreviousRequest) {
			writeCodedError(w, http.StatusConflict, "no_previous_request", err.Error())
			return
		}
		writeCodedError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}
	writeJSON(w, http.StatusOK, result)
}
