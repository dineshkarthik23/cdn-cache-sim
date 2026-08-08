package api_test

import (
	"bytes"
	"net/http"
	"testing"
)

// ─── POST /compare ────────────────────────────────────────────────────────────

func TestCompare_ValidSkewed(t *testing.T) {
	srv := newTestServer(t) // reuses helper from handlers_test.go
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

// TestCompare_DoesNotAffectActiveSimulation verifies that /compare is fully
// isolated and does not touch the active simulation state.
func TestCompare_DoesNotAffectActiveSimulation(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	request(t, srv, "logo.png")
	request(t, srv, "logo.png") // 1 hit

	// Snapshot stats before /compare
	before := decodeBody(t, getJSON(t, srv.URL+"/stats"))

	postJSON(t, srv.URL+"/compare", map[string]any{
		"trafficMode":  "skewed",
		"requestCount": 500,
		"capacity":     3,
	}).Body.Close()

	// Stats must be identical after /compare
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

// TestCompare_HitsAndMissesSumToRequestCount is a fuzz-style check across
// multiple (requestCount, capacity) combinations.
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

// TestCompare_LFU_HasHigherOrEqualHitRatioThanFIFO verifies expected
// ordering under skewed traffic (LFU should win for hot-key workloads).
// We use a large count and small capacity to make the effect pronounced.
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

// ─── helper ───────────────────────────────────────────────────────────────────

func abs(x float64) float64 {
	if x < 0 {
		return -x
	}
	return x
}

// Verify postJSON is usable without body — needed for some edge cases.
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
