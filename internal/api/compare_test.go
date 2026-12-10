package api_test

import (
	"bytes"
	"net/http"
	"testing"

	"github.com/dineshkarthik23/cdn-cache-sim/internal/api"
)

func TestCompare_ValidSkewed(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/compare", map[string]any{
		"trafficMode":  "skewed",
		"requestCount": 200,
		"capacity":     5,
	})
	if resp.StatusCode != http.StatusOK {
		body := decodeBody(t, resp)
		t.Fatalf("expected 200, got %d: %v", resp.StatusCode, body)
	}
	body := decodeBody(t, resp)

	results, ok := body["results"].([]any)
	if !ok || len(results) != 3 {
		t.Fatalf("expected results array of length 3, got: %v", body["results"])
	}

	policies := map[string]bool{}
	for _, raw := range results {
		r := raw.(map[string]any)
		p := r["policy"].(string)
		policies[p] = true

		hits := int(r["hits"].(float64))
		misses := int(r["misses"].(float64))
		if hits+misses != 200 {
			t.Errorf("policy %s: hits(%d)+misses(%d) != requestCount(200)", p, hits, misses)
		}

		hitRatio := r["hitRatio"].(float64)
		if hitRatio < 0 || hitRatio > 1 {
			t.Errorf("policy %s: hitRatio %v out of [0,1]", p, hitRatio)
		}
		expectedRatio := float64(hits) / 200.0
		if abs(hitRatio-expectedRatio) > 1e-9 {
			t.Errorf("policy %s: hitRatio %.6f != hits/total %.6f", p, hitRatio, expectedRatio)
		}

		evictions := int(r["evictions"].(float64))
		if evictions < 0 {
			t.Errorf("policy %s: negative evictions %d", p, evictions)
		}
	}

	for _, p := range []string{"LRU", "LFU", "FIFO"} {
		if !policies[p] {
			t.Errorf("policy %s missing from results", p)
		}
	}
}

func TestCompare_ValidUniform(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/compare", map[string]any{
		"trafficMode":  "uniform",
		"requestCount": 100,
		"capacity":     3,
	})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 for uniform mode, got %d", resp.StatusCode)
	}
	body := decodeBody(t, resp)
	results := body["results"].([]any)
	for _, raw := range results {
		r := raw.(map[string]any)
		hits := int(r["hits"].(float64))
		misses := int(r["misses"].(float64))
		if hits+misses != 100 {
			t.Errorf("uniform: hits+misses=%d, want 100", hits+misses)
		}
	}
}

func TestCompare_CustomSequenceUsesSameWorkloadAndReportsLatency(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/compare", map[string]any{
		"trafficMode":     "custom",
		"requestCount":    5,
		"capacity":        2,
		"cacheLatencyMs":  0,
		"originLatencyMs": 7,
		"keys":            []string{"a", "b", "a", "c", "a"},
	})
	body := decodeBody(t, resp)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d: %v", resp.StatusCode, body)
	}
	results := body["results"].([]any)
	byPolicy := make(map[string]map[string]any, len(results))
	for _, raw := range results {
		result := raw.(map[string]any)
		byPolicy[result["policy"].(string)] = result
		if result["missRatio"] == nil || result["averageLatencyMs"] == nil {
			t.Fatalf("missing analytical metrics in result: %v", result)
		}
	}
	if byPolicy["LRU"]["hits"] != float64(2) || byPolicy["LFU"]["hits"] != float64(2) || byPolicy["FIFO"]["hits"] != float64(1) {
		t.Fatalf("policies did not replay the same custom sequence: %v", byPolicy)
	}
	if byPolicy["LRU"]["averageLatencyMs"] != 4.2 || byPolicy["FIFO"]["averageLatencyMs"] != 5.6 {
		t.Fatalf("unexpected average latency metrics: %v", byPolicy)
	}
}

func TestCompare_DoesNotAffectActiveSimulation(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	request(t, srv, "logo.png")
	request(t, srv, "logo.png")

	before := decodeBody(t, getJSON(t, srv.URL+"/stats"))

	postJSON(t, srv.URL+"/compare", map[string]any{
		"trafficMode":  "skewed",
		"requestCount": 500,
		"capacity":     3,
	}).Body.Close()

	after := decodeBody(t, getJSON(t, srv.URL+"/stats"))
	if before["totalRequests"] != after["totalRequests"] {
		t.Errorf("totalRequests changed after /compare: %v → %v",
			before["totalRequests"], after["totalRequests"])
	}
	if before["hits"] != after["hits"] {
		t.Errorf("hits changed after /compare: %v → %v", before["hits"], after["hits"])
	}
}

func TestCompare_InvalidTrafficMode(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/compare", map[string]any{
		"trafficMode":  "random",
		"requestCount": 100,
		"capacity":     5,
	})
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid trafficMode, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestCompare_InvalidRequestCount(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/compare", map[string]any{
		"trafficMode":  "skewed",
		"requestCount": 0,
		"capacity":     5,
	})
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for requestCount=0, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestCompare_InvalidCapacity(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/compare", map[string]any{
		"trafficMode":  "skewed",
		"requestCount": 100,
		"capacity":     0,
	})
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for capacity=0, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestCompare_HitsAndMissesSumToRequestCount(t *testing.T) {
	srv := newTestServer(t)
	cases := []struct{ count, cap int }{
		{50, 2},
		{100, 5},
		{300, 10},
		{1000, 20},
	}
	for _, c := range cases {
		resp := postJSON(t, srv.URL+"/compare", map[string]any{
			"trafficMode":  "skewed",
			"requestCount": c.count,
			"capacity":     c.cap,
		})
		body := decodeBody(t, resp)
		for _, raw := range body["results"].([]any) {
			r := raw.(map[string]any)
			h := int(r["hits"].(float64))
			m := int(r["misses"].(float64))
			if h+m != c.count {
				t.Errorf("count=%d cap=%d policy=%s: hits+misses=%d",
					c.count, c.cap, r["policy"], h+m)
			}
		}
	}
}

func TestCompare_LFU_HasHigherOrEqualHitRatioThanFIFO(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/compare", map[string]any{
		"trafficMode":  "skewed",
		"requestCount": 2000,
		"capacity":     3,
	})
	body := decodeBody(t, resp)
	ratios := map[string]float64{}
	for _, raw := range body["results"].([]any) {
		r := raw.(map[string]any)
		ratios[r["policy"].(string)] = r["hitRatio"].(float64)
	}
	if ratios["LFU"] < ratios["FIFO"] {
		t.Errorf("LFU (%.4f) < FIFO (%.4f) under skewed workload — unexpected",
			ratios["LFU"], ratios["FIFO"])
	}
}

func abs(x float64) float64 {
	if x < 0 {
		return -x
	}
	return x
}

func TestCompare_MalformedJSON(t *testing.T) {
	srv := newTestServer(t)
	resp, err := http.Post(srv.URL+"/compare", "application/json",
		bytes.NewReader([]byte("{bad json")))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Errorf("expected 400 for malformed JSON, got %d", resp.StatusCode)
	}
}

func TestCompare_RequestCountLimit(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/compare", map[string]any{
		"trafficMode": "skewed", "requestCount": api.MaxCompareRequests + 1, "capacity": 5,
	})
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for excessive request count, got %d", resp.StatusCode)
	}
	body := decodeBody(t, resp)
	if body["code"] != "invalid_request_count" {
		t.Fatalf("expected invalid_request_count code, got %v", body["code"])
	}
}

func TestCompare_CapacityLimit(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/compare", map[string]any{
		"trafficMode": "uniform", "requestCount": 100, "capacity": api.MaxCapacity + 1,
	})
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for excessive capacity, got %d", resp.StatusCode)
	}
	body := decodeBody(t, resp)
	if body["code"] != "invalid_capacity" {
		t.Fatalf("expected invalid_capacity code, got %v", body["code"])
	}
}

func TestCompare_RejectsInvalidLatency(t *testing.T) {
	srv := newTestServer(t)
	for _, latency := range []int{-1, api.MaxLatencyMs + 1} {
		resp := postJSON(t, srv.URL+"/compare", map[string]any{
			"trafficMode": "uniform", "requestCount": 100, "capacity": 5,
			"cacheLatencyMs": latency,
		})
		if resp.StatusCode != http.StatusBadRequest {
			resp.Body.Close()
			t.Fatalf("latency %d: expected 400, got %d", latency, resp.StatusCode)
		}
		resp.Body.Close()
	}
}

func TestCompare_RejectsUnknownFields(t *testing.T) {
	srv := newTestServer(t)
	req, err := http.NewRequest(http.MethodPost, srv.URL+"/compare",
		bytes.NewReader([]byte(`{"trafficMode":"uniform","requestCount":100,"capacity":5,"unknown":true}`)))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for unknown field, got %d", resp.StatusCode)
	}
}
