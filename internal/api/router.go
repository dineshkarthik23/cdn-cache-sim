package api

import "net/http"

func NewRouter(state *SimulationState) http.Handler {
	h := NewHandler(state)
	mux := http.NewServeMux()

	registerAPI(mux, "POST", "/start", h.handleStart)
	registerAPI(mux, "POST", "/request", h.handleRequest)
	registerAPI(mux, "GET", "/cache", h.handleGetCache)
	registerAPI(mux, "GET", "/stats", h.handleGetStats)
	registerAPI(mux, "POST", "/reset", h.handleReset)
	registerAPI(mux, "POST", "/changePolicy", h.handleChangePolicy)
	registerAPI(mux, "POST", "/changeCacheSize", h.handleChangeCacheSize)
	registerAPI(mux, "POST", "/stepBack", h.handleStepBack)
	registerAPI(mux, "GET", "/history", h.handleGetHistory)
	registerAPI(mux, "GET", "/history/{sequence}", h.handleGetHistoryDetail)
	registerAPI(mux, "POST", "/workload", h.handleGenerateWorkload)

	registerAPI(mux, "POST", "/compare", h.handleCompare)
	registerAPI(mux, "GET", "/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	return corsMiddleware(mux)
}

func registerAPI(mux *http.ServeMux, method, path string, handler http.HandlerFunc) {
	mux.HandleFunc(method+" "+path, handler)
	mux.HandleFunc(method+" /api"+path, handler)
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
