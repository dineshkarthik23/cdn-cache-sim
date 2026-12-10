package api

import "net/http"

func NewRouter(state *SimulationState) http.Handler {
	h := NewHandler(state)
	mux := http.NewServeMux()

	mux.HandleFunc("POST /start", h.handleStart)
	mux.HandleFunc("POST /request", h.handleRequest)
	mux.HandleFunc("GET /cache", h.handleGetCache)
	mux.HandleFunc("GET /stats", h.handleGetStats)
	mux.HandleFunc("POST /reset", h.handleReset)
	mux.HandleFunc("POST /changePolicy", h.handleChangePolicy)
	mux.HandleFunc("POST /changeCacheSize", h.handleChangeCacheSize)
	mux.HandleFunc("POST /stepBack", h.handleStepBack)
	mux.HandleFunc("GET /history", h.handleGetHistory)
	mux.HandleFunc("GET /history/{sequence}", h.handleGetHistoryDetail)
	mux.HandleFunc("POST /workload", h.handleGenerateWorkload)

	mux.HandleFunc("POST /compare", h.handleCompare)
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	return corsMiddleware(mux)
}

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
