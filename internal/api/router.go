package api

import "net/http"

// NewRouter constructs the HTTP mux with all Phase 2–4 routes and wraps it in
// a permissive CORS middleware for the Phase 3 frontend.
//
// Go 1.22+ method-qualified patterns ("POST /start") are used so the mux
// rejects wrong-method requests with 405 automatically.
func NewRouter(state *SimulationState) http.Handler {
	h := NewHandler(state)
	mux := http.NewServeMux()

	// Phase 2 — simulation
	mux.HandleFunc("POST /start", h.handleStart)
	mux.HandleFunc("POST /request", h.handleRequest)
	mux.HandleFunc("GET /cache", h.handleGetCache)
	mux.HandleFunc("GET /stats", h.handleGetStats)
	mux.HandleFunc("POST /reset", h.handleReset)
	mux.HandleFunc("POST /changePolicy", h.handleChangePolicy)
	mux.HandleFunc("POST /changeCacheSize", h.handleChangeCacheSize)

	// Phase 4 — isolated policy comparison (does not touch active sim state)
	mux.HandleFunc("POST /compare", h.handleCompare)

	return corsMiddleware(mux)
}

// corsMiddleware adds permissive CORS headers and handles OPTIONS pre-flight
// requests so the Phase 3 React frontend can call the API from any origin.
func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
