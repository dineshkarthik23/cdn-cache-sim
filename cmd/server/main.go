package main

import (
	"log"
	"net/http"

	"github.com/dineshkarthik23/cdn-cache-sim/internal/api"
)

func main() {
	state := api.NewSimulationState()
	router := api.NewRouter(state)

	addr := ":8080"
	log.Printf("CacheSphere API server listening on %s", addr)
	log.Printf("Endpoints: POST /start  POST /request  GET /cache  GET /stats  POST /reset  POST /changePolicy  POST /changeCacheSize")
	log.Fatal(http.ListenAndServe(addr, router))
}
