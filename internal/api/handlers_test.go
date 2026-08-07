package api_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/dineshkarthik23/cdn-cache-sim/internal/api"
)

// ─── Test helpers ─────────────────────────────────────────────────────────────

// newTestServer creates an isolated httptest.Server backed by a fresh
// SimulationState. Each test gets its own server so tests never share state.
func newTestServer(t *testing.T) *httptest.Server {
	t.Helper()
	state := api.NewSimulationState()
	srv := httptest.NewServer(api.NewRouter(state))
	t.Cleanup(srv.Close)
	return srv
}

// postJSON sends a POST request with a JSON body. body may be nil (empty body).
func postJSON(t *testing.T, url string, body map[string]any) *http.Response {
	t.Helper()
	var b []byte
	if body != nil {
		var err error
		b, err = json.Marshal(body)
		if err != nil {
			t.Fatalf("marshal body: %v", err)
		}
	} else {
		b = []byte("{}")
	}
	resp, err := http.Post(url, "application/json", bytes.NewReader(b))
	if err != nil {
		t.Fatalf("POST %s: %v", url, err)
	}
	return resp
}

// getJSON sends a GET request.
func getJSON(t *testing.T, url string) *http.Response {
	t.Helper()
	resp, err := http.Get(url)
	if err != nil {
		t.Fatalf("GET %s: %v", url, err)
	}
	return resp
}

// decodeBody reads and JSON-decodes a response body, then closes it.
func decodeBody(t *testing.T, resp *http.Response) map[string]any {
	t.Helper()
	defer resp.Body.Close()
	var m map[string]any
	if err := json.NewDecoder(resp.Body).Decode(&m); err != nil {
		t.Fatalf("decode body (status %d): %v", resp.StatusCode, err)
	}
	return m
}

// start is a convenience wrapper that POSTs /start and asserts 200 OK.
func start(t *testing.T, srv *httptest.Server, policy string, capacity, cacheMs, originMs int) {
	t.Helper()
	resp := postJSON(t, srv.URL+"/start", map[string]any{
		"policy":          policy,
		"capacity":        capacity,
		"cacheLatencyMs":  cacheMs,
		"originLatencyMs": originMs,
	})
	if resp.StatusCode != http.StatusOK {
		b := decodeBody(t, resp)
		t.Fatalf("POST /start: expected 200, got %d: %v", resp.StatusCode, b)
	}
	resp.Body.Close()
}

// request POSTs /request and returns the decoded body.
func request(t *testing.T, srv *httptest.Server, key string) map[string]any {
	t.Helper()
	resp := postJSON(t, srv.URL+"/request", map[string]any{"key": key})
	return decodeBody(t, resp)
}

// ─── POST /start ──────────────────────────────────────────────────────────────

func TestAPI_Start_Valid(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/start", map[string]any{
		"policy": "LRU", "capacity": 5, "cacheLatencyMs": 0, "originLatencyMs": 0,
	})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}
	body := decodeBody(t, resp)
	if body["status"] != "started" {
		t.Errorf("status: want 'started', got %v", body["status"])
	}
	if body["policy"] != "LRU" {
		t.Errorf("policy: want 'LRU', got %v", body["policy"])
	}
	if body["capacity"] != float64(5) {
		t.Errorf("capacity: want 5, got %v", body["capacity"])
	}
}

func TestAPI_Start_AllPolicies(t *testing.T) {
	for _, policy := range []string{"LRU", "LFU", "FIFO"} {
		policy := policy
		t.Run(policy, func(t *testing.T) {
			srv := newTestServer(t)
			resp := postJSON(t, srv.URL+"/start", map[string]any{
				"policy": policy, "capacity": 3, "cacheLatencyMs": 0, "originLatencyMs": 0,
			})
			if resp.StatusCode != http.StatusOK {
				t.Fatalf("%s: expected 200, got %d", policy, resp.StatusCode)
			}
			resp.Body.Close()
		})
	}
}

func TestAPI_Start_InvalidPolicy(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/start", map[string]any{
		"policy": "RANDOM", "capacity": 5, "cacheLatencyMs": 0, "originLatencyMs": 0,
	})
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid policy, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestAPI_Start_InvalidCapacityZero(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/start", map[string]any{
		"policy": "LRU", "capacity": 0, "cacheLatencyMs": 0, "originLatencyMs": 0,
	})
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for capacity=0, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestAPI_Start_InvalidCapacityNegative(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/start", map[string]any{
		"policy": "LRU", "capacity": -1, "cacheLatencyMs": 0, "originLatencyMs": 0,
	})
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for capacity=-1, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

// ─── POST /request ────────────────────────────────────────────────────────────

func TestAPI_Request_BeforeStart(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/request", map[string]any{"key": "logo.png"})
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 when no sim active, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestAPI_Request_MissThenHit(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)

	// First request: miss.
	b1 := request(t, srv, "logo.png")
	if b1["hit"] != false {
		t.Errorf("first request should be miss, got hit=%v", b1["hit"])
	}
	if b1["key"] != "logo.png" {
		t.Errorf("key: want 'logo.png', got %v", b1["key"])
	}

	// Second request for same key: hit.
	b2 := request(t, srv, "logo.png")
	if b2["hit"] != true {
		t.Errorf("second request should be hit, got hit=%v", b2["hit"])
	}
}

func TestAPI_Request_LatencyReflectsConfig(t *testing.T) {
	srv := newTestServer(t)
	// Use tiny non-zero latency values to verify assignment (sleep would be 3ms, 7ms).
	start(t, srv, "LRU", 5, 3, 7)

	// Miss → originLatencyMs.
	b1 := request(t, srv, "logo.png")
	if b1["latencyMs"] != float64(7) {
		t.Errorf("miss latency: want 7, got %v", b1["latencyMs"])
	}

	// Hit → cacheLatencyMs.
	b2 := request(t, srv, "logo.png")
	if b2["latencyMs"] != float64(3) {
		t.Errorf("hit latency: want 3, got %v", b2["latencyMs"])
	}
}

func TestAPI_Request_DefaultSize(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	// No size field — should use default 1024 and succeed.
	resp := postJSON(t, srv.URL+"/request", map[string]any{"key": "index.html"})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 with default size, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestAPI_Request_MissingKey(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	resp := postJSON(t, srv.URL+"/request", map[string]any{"size": 512}) // no key
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for missing key, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

// TestAPI_Request_EvictionOnCapacityFull verifies the cache evicts when full.
// Verification uses GET /cache (read-only) rather than /request, because every
// /request call on a full cache also triggers an eviction, which would corrupt
// the state being asserted.
func TestAPI_Request_EvictionOnCapacityFull(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "FIFO", 2, 0, 0)

	request(t, srv, "a") // miss, inserts a → [a]
	request(t, srv, "b") // miss, inserts b → [a, b] (full)
	request(t, srv, "c") // miss, evicts "a" (FIFO head), inserts c → [b, c]

	// Read cache contents without mutating state.
	cBody := decodeBody(t, getJSON(t, srv.URL+"/cache"))
	items := cBody["items"].([]interface{})

	inCache := make(map[string]bool, len(items))
	for _, raw := range items {
		item := raw.(map[string]any)
		inCache[item["key"].(string)] = true
	}

	if inCache["a"] {
		t.Error("expected 'a' to be evicted (FIFO oldest)")
	}
	if !inCache["b"] {
		t.Error("expected 'b' to still be present")
	}
	if !inCache["c"] {
		t.Error("expected 'c' to be present")
	}
}

// ─── GET /stats ───────────────────────────────────────────────────────────────

func TestAPI_Stats_BeforeStart(t *testing.T) {
	srv := newTestServer(t)
	resp := getJSON(t, srv.URL+"/stats")
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 before /start, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestAPI_Stats_Accuracy(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 2, 0, 0)

	// a: miss (1)
	// b: miss (2)
	// a: hit  (3) — promotes a to MRU; b is now LRU
	// c: miss (4) — evicts b (LRU)
	request(t, srv, "a")
	request(t, srv, "b")
	request(t, srv, "a")
	request(t, srv, "c")

	resp := getJSON(t, srv.URL+"/stats")
	s := decodeBody(t, resp)

	check := func(field string, want float64) {
		t.Helper()
		if s[field] != want {
			t.Errorf("%s: want %.0f, got %v", field, want, s[field])
		}
	}
	check("totalRequests", 4)
	check("hits", 1)
	check("misses", 3)
	check("evictions", 1)

	wantRatio := 1.0 / 4.0
	if ratio, ok := s["hitRatio"].(float64); !ok || ratio < wantRatio-0.001 || ratio > wantRatio+0.001 {
		t.Errorf("hitRatio: want %.4f, got %v", wantRatio, s["hitRatio"])
	}
}

func TestAPI_Stats_AverageLatency(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 3, 7)

	request(t, srv, "x") // miss → 7 ms
	request(t, srv, "x") // hit  → 3 ms
	// average = (7 + 3) / 2 = 5.0

	resp := getJSON(t, srv.URL+"/stats")
	s := decodeBody(t, resp)
	avg, ok := s["averageLatencyMs"].(float64)
	if !ok {
		t.Fatalf("averageLatencyMs missing or not a float: %v", s["averageLatencyMs"])
	}
	if avg < 4.9 || avg > 5.1 {
		t.Errorf("averageLatencyMs: want ~5.0, got %.4f", avg)
	}
}

// ─── GET /cache ───────────────────────────────────────────────────────────────

func TestAPI_Cache_BeforeStart(t *testing.T) {
	srv := newTestServer(t)
	resp := getJSON(t, srv.URL+"/cache")
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 before /start, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestAPI_Cache_ShowsInsertedItems(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	request(t, srv, "logo.png")
	request(t, srv, "index.html")

	resp := getJSON(t, srv.URL+"/cache")
	body := decodeBody(t, resp)

	if body["policy"] != "LRU" {
		t.Errorf("policy: want 'LRU', got %v", body["policy"])
	}
	items, ok := body["items"].([]interface{})
	if !ok {
		t.Fatalf("items is not an array: %T", body["items"])
	}
	if len(items) != 2 {
		t.Errorf("expected 2 items, got %d", len(items))
	}
}

func TestAPI_Cache_HitCountTracked(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	request(t, srv, "logo.png")       // miss, hitCount = 0
	request(t, srv, "logo.png")       // hit,  hitCount = 1
	request(t, srv, "logo.png")       // hit,  hitCount = 2

	resp := getJSON(t, srv.URL+"/cache")
	body := decodeBody(t, resp)
	items := body["items"].([]interface{})

	var logoItem map[string]any
	for _, raw := range items {
		item := raw.(map[string]any)
		if item["key"] == "logo.png" {
			logoItem = item
			break
		}
	}
	if logoItem == nil {
		t.Fatal("logo.png not found in /cache items")
	}
	if logoItem["hitCount"] != float64(2) {
		t.Errorf("hitCount: want 2, got %v", logoItem["hitCount"])
	}
}

// ─── POST /reset ──────────────────────────────────────────────────────────────

func TestAPI_Reset_ZeroesState(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	request(t, srv, "a")
	request(t, srv, "a") // hit

	resp := postJSON(t, srv.URL+"/reset", nil)
	body := decodeBody(t, resp)
	if body["status"] != "reset" {
		t.Errorf("status: want 'reset', got %v", body["status"])
	}

	// After reset, /request must return 400 (no active sim).
	resp2 := postJSON(t, srv.URL+"/request", map[string]any{"key": "a"})
	if resp2.StatusCode != http.StatusBadRequest {
		t.Errorf("expected 400 after reset, got %d", resp2.StatusCode)
	}
	resp2.Body.Close()
}

func TestAPI_Reset_IsIdempotent(t *testing.T) {
	srv := newTestServer(t)
	// Reset on a never-started server should not panic or error.
	resp := postJSON(t, srv.URL+"/reset", nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("reset on empty state: expected 200, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

// ─── POST /changePolicy ───────────────────────────────────────────────────────

func TestAPI_ChangePolicy_EmptiesCache(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	request(t, srv, "a")
	request(t, srv, "b")

	resp := postJSON(t, srv.URL+"/changePolicy", map[string]any{"policy": "LFU"})
	if resp.StatusCode != http.StatusOK {
		b := decodeBody(t, resp)
		t.Fatalf("changePolicy: expected 200, got %d: %v", resp.StatusCode, b)
	}
	resp.Body.Close()

	// Cache must be empty after policy change.
	cacheResp := getJSON(t, srv.URL+"/cache")
	body := decodeBody(t, cacheResp)
	items := body["items"].([]interface{})
	if len(items) != 0 {
		t.Errorf("expected empty cache after changePolicy, got %d items", len(items))
	}
	if body["policy"] != "LFU" {
		t.Errorf("policy after change: want 'LFU', got %v", body["policy"])
	}
}

func TestAPI_ChangePolicy_InvalidPolicy(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	resp := postJSON(t, srv.URL+"/changePolicy", map[string]any{"policy": "INVALID"})
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid policy, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestAPI_ChangePolicy_NoSim(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/changePolicy", map[string]any{"policy": "LFU"})
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 when no sim active, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestAPI_ChangePolicy_NewPolicyWorksCorrectly(t *testing.T) {
	// After switching from LRU to FIFO, the new cache should behave as FIFO.
	srv := newTestServer(t)
	start(t, srv, "LRU", 2, 0, 0)
	postJSON(t, srv.URL+"/changePolicy", map[string]any{"policy": "FIFO"}).Body.Close()

	request(t, srv, "x") // miss
	request(t, srv, "y") // miss
	request(t, srv, "z") // miss — FIFO evicts "x" (oldest)

	if request(t, srv, "x")["hit"] != false {
		t.Error("expected 'x' evicted under FIFO after policy change")
	}
}

// ─── POST /changeCacheSize ────────────────────────────────────────────────────

func TestAPI_ChangeCacheSize_ShrinkEvictsCorrectCount(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "FIFO", 5, 0, 0)
	for _, k := range []string{"a", "b", "c", "d", "e"} {
		request(t, srv, k)
	}

	resp := postJSON(t, srv.URL+"/changeCacheSize", map[string]any{"capacity": 3})
	body := decodeBody(t, resp)

	if body["status"] != "ok" {
		t.Errorf("status: want 'ok', got %v", body["status"])
	}
	if body["evictions"] != float64(2) {
		t.Errorf("evictions: want 2, got %v", body["evictions"])
	}
	if body["capacity"] != float64(3) {
		t.Errorf("capacity: want 3, got %v", body["capacity"])
	}

	// Verify shadow map matches: cache should now have exactly 3 items.
	cacheResp := getJSON(t, srv.URL+"/cache")
	cBody := decodeBody(t, cacheResp)
	items := cBody["items"].([]interface{})
	if len(items) != 3 {
		t.Errorf("after shrink: expected 3 items, got %d", len(items))
	}
}

func TestAPI_ChangeCacheSize_NoShrinkNeeded(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	request(t, srv, "a")
	request(t, srv, "b")

	// Shrink to 3: cache has 2 items, no evictions required.
	resp := postJSON(t, srv.URL+"/changeCacheSize", map[string]any{"capacity": 3})
	body := decodeBody(t, resp)
	if body["evictions"] != float64(0) {
		t.Errorf("expected 0 evictions, got %v", body["evictions"])
	}
}

func TestAPI_ChangeCacheSize_InvalidCapacity(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	resp := postJSON(t, srv.URL+"/changeCacheSize", map[string]any{"capacity": 0})
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for capacity=0, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestAPI_ChangeCacheSize_NoSim(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/changeCacheSize", map[string]any{"capacity": 3})
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 when no sim active, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

// ─── Stats survive changePolicy ───────────────────────────────────────────────

func TestAPI_Stats_SurviveChangePolicy(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	request(t, srv, "a") // miss
	request(t, srv, "a") // hit

	postJSON(t, srv.URL+"/changePolicy", map[string]any{"policy": "LFU"}).Body.Close()

	s := decodeBody(t, getJSON(t, srv.URL+"/stats"))
	// Stats must persist across policy change.
	if s["totalRequests"] != float64(2) {
		t.Errorf("totalRequests: want 2, got %v", s["totalRequests"])
	}
	if s["hits"] != float64(1) {
		t.Errorf("hits: want 1, got %v", s["hits"])
	}
}

// ─── CORS ─────────────────────────────────────────────────────────────────────

func TestAPI_CORS_PreflightReturns204(t *testing.T) {
	srv := newTestServer(t)
	req, _ := http.NewRequest(http.MethodOptions, srv.URL+"/start", nil)
	req.Header.Set("Origin", "http://localhost:3000")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("OPTIONS /start: %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusNoContent {
		t.Errorf("CORS preflight: expected 204, got %d", resp.StatusCode)
	}
	if resp.Header.Get("Access-Control-Allow-Origin") != "*" {
		t.Errorf("CORS header missing")
	}
}

// ─── Full E2E simulation sequence ────────────────────────────────────────────

// TestAPI_E2E_FullSequence exercises the canonical workflow described in
// phase2_notes.md: start → many requests → stats → reset.
func TestAPI_E2E_FullSequence(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 3, 0, 0)

	assets := []string{"logo.png", "index.html", "hero.png", "logo.png", "style.css", "logo.png"}
	for _, a := range assets {
		request(t, srv, a)
	}

	s := decodeBody(t, getJSON(t, srv.URL+"/stats"))
	total := int(s["totalRequests"].(float64))
	if total != len(assets) {
		t.Errorf("totalRequests: want %d, got %d", len(assets), total)
	}

	// /cache should show at most 3 items.
	cBody := decodeBody(t, getJSON(t, srv.URL+"/cache"))
	items := cBody["items"].([]interface{})
	if len(items) > 3 {
		t.Errorf("cache items > capacity: %d", len(items))
	}

	// /reset → /request returns 400.
	postJSON(t, srv.URL+"/reset", nil).Body.Close()
	resp := postJSON(t, srv.URL+"/request", map[string]any{"key": "logo.png"})
	if resp.StatusCode != http.StatusBadRequest {
		t.Errorf("expected 400 after reset, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

// ─── Concurrent /request (race detector) ─────────────────────────────────────

// TestAPI_Concurrent_Requests fires 50 goroutines each making 20 /request calls
// against a shared server. The race detector will catch any unsynchronised access.
func TestAPI_Concurrent_Requests(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)

	const workers = 50
	const opsEach = 20
	keys := []string{"a", "b", "c", "d", "e", "f", "g"}

	done := make(chan struct{}, workers)
	for w := 0; w < workers; w++ {
		w := w
		go func() {
			defer func() { done <- struct{}{} }()
			for op := 0; op < opsEach; op++ {
				key := keys[(w+op)%len(keys)]
				postJSON(t, srv.URL+"/request", map[string]any{"key": key}).Body.Close()
			}
		}()
	}
	for i := 0; i < workers; i++ {
		<-done
	}

	// After concurrent access the server must still be consistent.
	resp := getJSON(t, srv.URL+"/cache")
	if resp.StatusCode != http.StatusOK {
		t.Errorf("expected 200 from /cache after concurrent requests, got %d", resp.StatusCode)
	}
	body := decodeBody(t, resp)
	items := body["items"].([]interface{})
	if len(items) > 5 {
		t.Errorf("Len (%d) exceeded capacity (5) after concurrent access", len(items))
	}
}

// ─── /start can be called multiple times ─────────────────────────────────────

func TestAPI_Start_Reinit(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	for i := 0; i < 3; i++ {
		request(t, srv, fmt.Sprintf("key-%d", i))
	}
	// Re-calling /start must reset everything.
	start(t, srv, "FIFO", 2, 0, 0)

	s := decodeBody(t, getJSON(t, srv.URL+"/stats"))
	if s["totalRequests"] != float64(0) {
		t.Errorf("totalRequests after re-/start: want 0, got %v", s["totalRequests"])
	}
	cBody := decodeBody(t, getJSON(t, srv.URL+"/cache"))
	items := cBody["items"].([]interface{})
	if len(items) != 0 {
		t.Errorf("cache items after re-/start: want 0, got %d", len(items))
	}
}
