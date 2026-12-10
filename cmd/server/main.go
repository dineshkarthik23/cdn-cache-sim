package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"

	"github.com/dineshkarthik23/cdn-cache-sim/internal/api"
)

func main() {
	config, err := LoadServerConfig()
	if err != nil {
		log.Fatal(err)
	}
	if err := run(config); err != nil {
		log.Fatal(err)
	}
}

func run(config ServerConfig) error {
	state := api.NewSimulationState()
	router := api.NewRouter(state)

	server := &http.Server{
		Addr:              config.Addr,
		Handler:           router,
		ReadTimeout:       config.ReadTimeout,
		ReadHeaderTimeout: config.ReadTimeout,
		WriteTimeout:      config.WriteTimeout,
		IdleTimeout:       config.IdleTimeout,
	}

	log.Printf("CacheSphere API server listening on %s", config.Addr)
	log.Printf("Endpoints: POST /start  POST /request  GET /cache  GET /stats  POST /reset  POST /changePolicy  POST /changeCacheSize  POST /stepBack  GET /history  GET /history/{sequence}  POST /workload  POST /compare")
	log.Printf("Health endpoint: GET /health")

	shutdownContext, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	serverErrors := make(chan error, 1)
	go func() {
		serverErrors <- server.ListenAndServe()
	}()

	select {
	case err := <-serverErrors:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	case <-shutdownContext.Done():
		ctx, cancel := context.WithTimeout(context.Background(), config.ShutdownTimeout)
		defer cancel()
		if err := server.Shutdown(ctx); err != nil {
			_ = server.Close()
			return err
		}
		return nil
	}
}
