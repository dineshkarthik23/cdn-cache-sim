package main

import (
	"fmt"
	"net"
	"os"
	"strconv"
	"time"
)

type ServerConfig struct {
	Addr            string
	ReadTimeout     time.Duration
	WriteTimeout    time.Duration
	IdleTimeout     time.Duration
	ShutdownTimeout time.Duration
}

func LoadServerConfig() (ServerConfig, error) {
	config := ServerConfig{
		Addr:            ":8080",
		ReadTimeout:     10 * time.Second,
		WriteTimeout:    15 * time.Second,
		IdleTimeout:     60 * time.Second,
		ShutdownTimeout: 10 * time.Second,
	}

	if addr := os.Getenv("CACHESPHERE_ADDR"); addr != "" {
		config.Addr = addr
	} else {
		port := os.Getenv("CACHESPHERE_PORT")
		if port == "" {
			port = os.Getenv("PORT")
		}
		if port != "" {
			portNumber, err := strconv.Atoi(port)
			if err != nil || portNumber < 1 || portNumber > 65535 {
				return ServerConfig{}, fmt.Errorf("invalid server port %q", port)
			}
			config.Addr = net.JoinHostPort("", port)
		}
	}

	durationValues := []struct {
		env  string
		dest *time.Duration
	}{
		{"CACHESPHERE_READ_TIMEOUT", &config.ReadTimeout},
		{"CACHESPHERE_WRITE_TIMEOUT", &config.WriteTimeout},
		{"CACHESPHERE_IDLE_TIMEOUT", &config.IdleTimeout},
		{"CACHESPHERE_SHUTDOWN_TIMEOUT", &config.ShutdownTimeout},
	}
	for _, value := range durationValues {
		raw := os.Getenv(value.env)
		if raw == "" {
			continue
		}
		duration, err := time.ParseDuration(raw)
		if err != nil || duration <= 0 {
			return ServerConfig{}, fmt.Errorf("invalid %s value %q", value.env, raw)
		}
		*value.dest = duration
	}

	return config, nil
}

func loadServerConfig() (ServerConfig, error) {
	return LoadServerConfig()
}
