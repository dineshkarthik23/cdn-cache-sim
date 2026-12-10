package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"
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

	writeJSON(w, http.StatusOK, map[string]any{
		"hit":       result.Hit,
		"latencyMs": result.LatencyMs,
		"key":       result.Key,
	})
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
		if errors.Is(err, ErrNotStarted) {
			code = "not_started"
		}
		writeCodedError(w, http.StatusBadRequest, code, err.Error())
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
	evictions, err := h.state.ChangeCacheSize(req.Capacity)
	if err != nil {
		code := "invalid_capacity"
		if errors.Is(err, ErrNotStarted) {
			code = "not_started"
		}
		writeCodedError(w, http.StatusBadRequest, code, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status":    "ok",
		"capacity":  req.Capacity,
		"evictions": evictions,
	})
}
