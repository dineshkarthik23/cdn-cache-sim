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
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

type startRequest struct {
	Policy          string `json:"policy"`
	Capacity        int    `json:"capacity"`
	CacheLatencyMs  int    `json:"cacheLatencyMs"`
	OriginLatencyMs int    `json:"originLatencyMs"`
}

func (h *Handler) handleStart(w http.ResponseWriter, r *http.Request) {
	var req startRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON: "+err.Error())
		return
	}
	if err := h.state.Start(req.Policy, req.Capacity, req.CacheLatencyMs, req.OriginLatencyMs); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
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
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON: "+err.Error())
		return
	}
	if req.Key == "" {
		writeError(w, http.StatusBadRequest, "key is required")
		return
	}
	size := 1024
	if req.Size != nil {
		size = *req.Size
	}

	result, err := h.state.ProcessRequest(req.Key, size)
	if err != nil {
		if errors.Is(err, ErrNotStarted) {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}

	if result.LatencyMs > 0 {
		time.Sleep(time.Duration(result.LatencyMs) * time.Millisecond)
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
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, snap)
}

func (h *Handler) handleGetStats(w http.ResponseWriter, r *http.Request) {
	snap, err := h.state.StatsSnapshot()
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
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
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON: "+err.Error())
		return
	}
	if err := h.state.ChangePolicy(req.Policy); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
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
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON: "+err.Error())
		return
	}
	evictions, err := h.state.ChangeCacheSize(req.Capacity)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status":    "ok",
		"capacity":  req.Capacity,
		"evictions": evictions,
	})
}
