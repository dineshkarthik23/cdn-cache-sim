package api

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"unicode"
)

const (
	MaxCapacity         = 10000
	MaxLatencyMs        = 60 * 1000
	MaxKeyLength        = 256
	MaxAssetSize        = 10 * 1024 * 1024
	MaxCompareRequests  = 10000
	MaxWorkloadRequests = 500
)

func decodeJSON(r *http.Request, dst any) error {
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dst); err != nil {
		return err
	}

	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		if err == nil {
			return fmt.Errorf("request body must contain one JSON object")
		}
		return err
	}
	return nil
}

func validateCapacity(capacity int) string {
	if capacity <= 0 {
		return "capacity must be > 0"
	}
	if capacity > MaxCapacity {
		return fmt.Sprintf("capacity must be <= %d", MaxCapacity)
	}
	return ""
}

func validateLatency(latency int) string {
	if latency < 0 {
		return "latency must be >= 0"
	}
	if latency > MaxLatencyMs {
		return fmt.Sprintf("latency must be <= %d ms", MaxLatencyMs)
	}
	return ""
}

func validateKey(key string) string {
	if strings.TrimSpace(key) == "" {
		return "key is required"
	}
	if len(key) > MaxKeyLength {
		return fmt.Sprintf("key must be <= %d bytes", MaxKeyLength)
	}
	for _, r := range key {
		if unicode.IsControl(r) {
			return "key must not contain control characters"
		}
	}
	return ""
}

func validateSize(size int) string {
	if size <= 0 {
		return "size must be > 0"
	}
	if size > MaxAssetSize {
		return fmt.Sprintf("size must be <= %d bytes", MaxAssetSize)
	}
	return ""
}
