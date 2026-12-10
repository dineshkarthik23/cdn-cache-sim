package main

import (
	"os"
	"testing"
	"time"
)

func clearServerEnvironment(t *testing.T) {
	t.Helper()
	keys := []string{
		"CACHESPHERE_ADDR",
		"CACHESPHERE_PORT",
		"PORT",
		"CACHESPHERE_READ_TIMEOUT",
		"CACHESPHERE_WRITE_TIMEOUT",
		"CACHESPHERE_IDLE_TIMEOUT",
		"CACHESPHERE_SHUTDOWN_TIMEOUT",
	}
	for _, key := range keys {
		value, present := os.LookupEnv(key)
		if err := os.Unsetenv(key); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			if present {
				_ = os.Setenv(key, value)
			} else {
				_ = os.Unsetenv(key)
			}
		})
	}
}

func TestLoadServerConfigDefaults(t *testing.T) {
	clearServerEnvironment(t)
	config, err := LoadServerConfig()
	if err != nil {
		t.Fatal(err)
	}
	if config.Addr != ":8080" {
		t.Fatalf("addr: got %q", config.Addr)
	}
	if config.ReadTimeout != 10*time.Second {
		t.Fatalf("read timeout: got %v", config.ReadTimeout)
	}
}

func TestLoadServerConfigEnvironment(t *testing.T) {
	clearServerEnvironment(t)
	t.Setenv("CACHESPHERE_ADDR", "127.0.0.1:9090")
	t.Setenv("CACHESPHERE_READ_TIMEOUT", "3s")
	t.Setenv("CACHESPHERE_WRITE_TIMEOUT", "4s")
	t.Setenv("CACHESPHERE_IDLE_TIMEOUT", "5s")
	t.Setenv("CACHESPHERE_SHUTDOWN_TIMEOUT", "6s")

	config, err := LoadServerConfig()
	if err != nil {
		t.Fatal(err)
	}
	if config.Addr != "127.0.0.1:9090" {
		t.Fatalf("addr: got %q", config.Addr)
	}
	if config.ReadTimeout != 3*time.Second || config.WriteTimeout != 4*time.Second ||
		config.IdleTimeout != 5*time.Second || config.ShutdownTimeout != 6*time.Second {
		t.Fatalf("unexpected timeout config: %+v", config)
	}
}

func TestLoadServerConfigPortFallback(t *testing.T) {
	clearServerEnvironment(t)
	t.Setenv("PORT", "9091")
	config, err := LoadServerConfig()
	if err != nil {
		t.Fatal(err)
	}
	if config.Addr != ":9091" {
		t.Fatalf("port fallback addr: got %q", config.Addr)
	}
}

func TestLoadServerConfigRejectsInvalidPort(t *testing.T) {
	clearServerEnvironment(t)
	t.Setenv("CACHESPHERE_PORT", "70000")
	if _, err := LoadServerConfig(); err == nil {
		t.Fatal("expected invalid port error")
	}
}

func TestLoadServerConfigRejectsInvalidTimeout(t *testing.T) {
	clearServerEnvironment(t)
	t.Setenv("CACHESPHERE_READ_TIMEOUT", "not-a-duration")
	if _, err := LoadServerConfig(); err == nil {
		t.Fatal("expected invalid timeout error")
	}
}
