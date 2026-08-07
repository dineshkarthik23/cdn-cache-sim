package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"
)

// Handler wraps SimulationState and exposes each endpoint as a method.
// Using a struct rather than package-level functions makes the state injectable
// for tests (each test creates its own SimulationState via NewSimulationState).
type Handler struct {
	state *SimulationState
}

// NewHandler constructs a Handler for the given state.
func NewHandler(state *SimulationState) *Handler {
	return &Handler{state: state}
}

// writeJSON serialises v to JSON and writes it with the given HTTP status.
func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// writeError writes a JSON error object: {"error": "..."}.
func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

// ─── POST /start ─────────────────────────────────────────────────────────────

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

// ─── POST /request ───────────────────────────────────────────────────────────

func (h *Handler) handleRequest(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Key  string `json:"key"`
		Size *int   `json:"size"` // pointer → detect absence vs explicit 0
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON: "+err.Error())
		return
	}
	if req.Key == "" {
		writeError(w, http.StatusBadRequest, "key is required")
		return
	}
	size := 1024 // default per spec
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

	// Sleep outside the state lock so concurrent requests aren't serialised
	// on the simulated delay. The latencyMs value is the configured constant,
	// not a measured wall-clock duration (intentional for a simulator).
	if result.LatencyMs > 0 {
		time.Sleep(time.Duration(result.LatencyMs) * time.Millisecond)
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"hit":       result.Hit,
		"latencyMs": result.LatencyMs,
		"key":       result.Key,
	})
}

// ─── GET /cache ──────────────────────────────────────────────────────────────

func (h *Handler) handleGetCache(w http.ResponseWriter, r *http.Request) {
	snap, err := h.state.CacheSnapshot()
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, snap)
}

// ─── GET /stats ──────────────────────────────────────────────────────────────

func (h *Handler) handleGetStats(w http.ResponseWriter, r *http.Request) {
	snap, err := h.state.StatsSnapshot()
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, snap)
}

// ─── POST /reset ─────────────────────────────────────────────────────────────

func (h *Handler) handleReset(w http.ResponseWriter, r *http.Request) {
	h.state.Reset()
	writeJSON(w, http.StatusOK, map[string]string{"status": "reset"})
}

// ─── POST /changePolicy ──────────────────────────────────────────────────────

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

// ─── POST /changeCacheSize ───────────────────────────────────────────────────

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
