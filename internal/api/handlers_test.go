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

func newTestServer(t *testing.T) *httptest.Server {
	t.Helper()
	state := api.NewSimulationState()
	srv := httptest.NewServer(api.NewRouter(state))
	t.Cleanup(srv.Close)
	return srv
}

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

func getJSON(t *testing.T, url string) *http.Response {
	t.Helper()
	resp, err := http.Get(url)
	if err != nil {
		t.Fatalf("GET %s: %v", url, err)
	}
	return resp
}

func decodeBody(t *testing.T, resp *http.Response) map[string]any {
	t.Helper()
	defer resp.Body.Close()
	var m map[string]any
	if err := json.NewDecoder(resp.Body).Decode(&m); err != nil {
		t.Fatalf("decode body (status %d): %v", resp.StatusCode, err)
	}
	return m
}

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

func request(t *testing.T, srv *httptest.Server, key string) map[string]any {
	t.Helper()
	resp := postJSON(t, srv.URL+"/request", map[string]any{"key": key})
	return decodeBody(t, resp)
}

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

	b1 := request(t, srv, "logo.png")
	if b1["hit"] != false {
		t.Errorf("first request should be miss, got hit=%v", b1["hit"])
	}
	if b1["key"] != "logo.png" {
		t.Errorf("key: want 'logo.png', got %v", b1["key"])
	}

	b2 := request(t, srv, "logo.png")
	if b2["hit"] != true {
		t.Errorf("second request should be hit, got hit=%v", b2["hit"])
	}
}

func TestAPI_RequestReturnsAuthoritativeSnapshotsAndEvictionReason(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "FIFO", 2, 0, 0)
	request(t, srv, "a")
	request(t, srv, "b")

	result := request(t, srv, "c")
	if result["evictedKey"] != "a" {
		t.Fatalf("evictedKey = %v, want a", result["evictedKey"])
	}
	if result["evictionReason"] == "" {
		t.Fatal("expected a policy-specific eviction explanation")
	}
	before := result["beforeCache"].(map[string]any)["items"].([]any)
	after := result["afterCache"].(map[string]any)["items"].([]any)
	if len(before) != 2 || len(after) != 2 {
		t.Fatalf("expected full before/after snapshots, got %d and %d items", len(before), len(after))
	}
	if result["stats"].(map[string]any)["totalRequests"] != float64(3) {
		t.Fatalf("request response did not include current aggregate stats: %v", result["stats"])
	}
	order := result["afterCache"].(map[string]any)["evictionOrder"].([]any)
	if len(order) != 2 || order[0] != "b" || order[1] != "c" {
		t.Fatalf("FIFO eviction order = %v, want [b c]", order)
	}
}

func TestAPI_HistoryDetailAndStepBackRestoreState(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 2, 0, 0)
	for _, key := range []string{"a", "b", "a", "c"} {
		request(t, srv, key)
	}

	history := decodeBody(t, getJSON(t, srv.URL+"/history"))
	if history["total"] != float64(4) {
		t.Fatalf("history total = %v, want 4", history["total"])
	}
	detail := decodeBody(t, getJSON(t, srv.URL+"/history/4"))
	if detail["key"] != "c" || detail["evictedKey"] != "b" {
		t.Fatalf("unexpected fourth request detail: %v", detail)
	}
	if len(detail["beforeCache"].(map[string]any)["items"].([]any)) != 2 {
		t.Fatal("history detail did not include the cache before the request")
	}

	back := decodeBody(t, postJSON(t, srv.URL+"/stepBack", nil))
	stats := back["stats"].(map[string]any)
	if stats["totalRequests"] != float64(3) {
		t.Fatalf("totalRequests after step back = %v, want 3", stats["totalRequests"])
	}
	cacheItems := back["cache"].(map[string]any)["items"].([]any)
	if len(cacheItems) != 2 {
		t.Fatalf("cache after step back has %d items, want 2", len(cacheItems))
	}
	keys := map[string]bool{}
	for _, item := range cacheItems {
		keys[item.(map[string]any)["key"].(string)] = true
	}
	if !keys["a"] || !keys["b"] {
		t.Fatalf("step back restored incorrect cache: %v", keys)
	}

	history = decodeBody(t, getJSON(t, srv.URL+"/history"))
	if history["total"] != float64(3) {
		t.Fatalf("history after step back = %v entries, want 3", history["total"])
	}
	replayed := request(t, srv, "c")
	if replayed["sequence"] != float64(4) || replayed["evictedKey"] != "b" {
		t.Fatalf("replayed request diverged from original: %v", replayed)
	}
}

func TestAPI_StepBackWithoutRequestsReturnsConflict(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 2, 0, 0)
	resp := postJSON(t, srv.URL+"/stepBack", nil)
	body := decodeBody(t, resp)
	if resp.StatusCode != http.StatusConflict || body["code"] != "no_previous_request" {
		t.Fatalf("expected no_previous_request conflict, got %d: %v", resp.StatusCode, body)
	}
}

func TestAPI_GenerateWorkload(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/workload", map[string]any{
		"trafficMode": "sequential", "requestCount": 3,
	})
	body := decodeBody(t, resp)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d: %v", resp.StatusCode, body)
	}
	keys := body["keys"].([]any)
	if keys[0] != "asset-00001" || keys[2] != "asset-00003" {
		t.Fatalf("unexpected sequential workload: %v", keys)
	}
}

func TestAPI_GenerateWorkloadRejectsInvalidCustomKeys(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/workload", map[string]any{
		"trafficMode": "custom", "requestCount": 2, "keys": []string{"valid", ""},
	})
	body := decodeBody(t, resp)
	if resp.StatusCode != http.StatusBadRequest || body["code"] != "invalid_workload" {
		t.Fatalf("expected invalid workload response, got %d: %v", resp.StatusCode, body)
	}
}

func TestAPI_Request_LatencyReflectsConfig(t *testing.T) {
	srv := newTestServer(t)

	start(t, srv, "LRU", 5, 3, 7)

	b1 := request(t, srv, "logo.png")
	if b1["latencyMs"] != float64(7) {
		t.Errorf("miss latency: want 7, got %v", b1["latencyMs"])
	}

	b2 := request(t, srv, "logo.png")
	if b2["latencyMs"] != float64(3) {
		t.Errorf("hit latency: want 3, got %v", b2["latencyMs"])
	}
}

func TestAPI_Request_DefaultSize(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)

	resp := postJSON(t, srv.URL+"/request", map[string]any{"key": "index.html"})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 with default size, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestAPI_Request_MissingKey(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	resp := postJSON(t, srv.URL+"/request", map[string]any{"size": 512})
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for missing key, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestAPI_Request_EvictionOnCapacityFull(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "FIFO", 2, 0, 0)

	request(t, srv, "a")
	request(t, srv, "b")
	request(t, srv, "c")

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

	request(t, srv, "x")
	request(t, srv, "x")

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
	request(t, srv, "logo.png")
	request(t, srv, "logo.png")
	request(t, srv, "logo.png")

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

func TestAPI_Reset_ZeroesState(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	request(t, srv, "a")
	request(t, srv, "a")

	resp := postJSON(t, srv.URL+"/reset", nil)
	body := decodeBody(t, resp)
	if body["status"] != "reset" {
		t.Errorf("status: want 'reset', got %v", body["status"])
	}

	resp2 := postJSON(t, srv.URL+"/request", map[string]any{"key": "a"})
	if resp2.StatusCode != http.StatusBadRequest {
		t.Errorf("expected 400 after reset, got %d", resp2.StatusCode)
	}
	resp2.Body.Close()
}

func TestAPI_Reset_IsIdempotent(t *testing.T) {
	srv := newTestServer(t)

	resp := postJSON(t, srv.URL+"/reset", nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("reset on empty state: expected 200, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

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

	srv := newTestServer(t)
	start(t, srv, "LRU", 2, 0, 0)
	postJSON(t, srv.URL+"/changePolicy", map[string]any{"policy": "FIFO"}).Body.Close()

	request(t, srv, "x")
	request(t, srv, "y")
	request(t, srv, "z")

	if request(t, srv, "x")["hit"] != false {
		t.Error("expected 'x' evicted under FIFO after policy change")
	}
}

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
	evictedKeys := body["evictedKeys"].([]any)
	if len(evictedKeys) != 2 || evictedKeys[0] != "a" || evictedKeys[1] != "b" {
		t.Errorf("FIFO resize evicted %v, want [a b]", evictedKeys)
	}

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

func TestAPI_Stats_SurviveChangePolicy(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	request(t, srv, "a")
	request(t, srv, "a")

	postJSON(t, srv.URL+"/changePolicy", map[string]any{"policy": "LFU"}).Body.Close()

	s := decodeBody(t, getJSON(t, srv.URL+"/stats"))

	if s["totalRequests"] != float64(2) {
		t.Errorf("totalRequests: want 2, got %v", s["totalRequests"])
	}
	if s["hits"] != float64(1) {
		t.Errorf("hits: want 1, got %v", s["hits"])
	}
}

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

	cBody := decodeBody(t, getJSON(t, srv.URL+"/cache"))
	items := cBody["items"].([]interface{})
	if len(items) > 3 {
		t.Errorf("cache items > capacity: %d", len(items))
	}

	postJSON(t, srv.URL+"/reset", nil).Body.Close()
	resp := postJSON(t, srv.URL+"/request", map[string]any{"key": "logo.png"})
	if resp.StatusCode != http.StatusBadRequest {
		t.Errorf("expected 400 after reset, got %d", resp.StatusCode)
	}
	resp.Body.Close()
}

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

func TestAPI_Start_Reinit(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	for i := 0; i < 3; i++ {
		request(t, srv, fmt.Sprintf("key-%d", i))
	}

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

func TestAPI_Health(t *testing.T) {
	srv := newTestServer(t)
	resp := getJSON(t, srv.URL+"/health")
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 health status, got %d", resp.StatusCode)
	}
	body := decodeBody(t, resp)
	if body["status"] != "ok" {
		t.Fatalf("health status: want ok, got %v", body["status"])
	}
}

func TestAPI_PrefixedRoutes(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/api/start", map[string]any{
		"policy":          "LRU",
		"capacity":        2,
		"cacheLatencyMs":  5,
		"originLatencyMs": 150,
	})
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("POST /api/start: expected 200, got %d", resp.StatusCode)
	}
	resp.Body.Close()

	requestResponse := postJSON(t, srv.URL+"/api/request", map[string]any{"key": "index.html"})
	if requestResponse.StatusCode != http.StatusOK {
		t.Fatalf("POST /api/request: expected 200, got %d", requestResponse.StatusCode)
	}
	requestResponse.Body.Close()

	healthResponse := getJSON(t, srv.URL+"/api/health")
	if healthResponse.StatusCode != http.StatusOK {
		t.Fatalf("GET /api/health: expected 200, got %d", healthResponse.StatusCode)
	}
	healthResponse.Body.Close()

	historyResponse := getJSON(t, srv.URL+"/api/history/1")
	if historyResponse.StatusCode != http.StatusOK {
		t.Fatalf("GET /api/history/1: expected 200, got %d", historyResponse.StatusCode)
	}
	historyResponse.Body.Close()
}

func TestAPI_Cache_ItemsAreSorted(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	for _, key := range []string{"zeta", "alpha", "middle", "beta"} {
		request(t, srv, key)
	}

	body := decodeBody(t, getJSON(t, srv.URL+"/cache"))
	items := body["items"].([]interface{})
	keys := make([]string, 0, len(items))
	for _, raw := range items {
		keys = append(keys, raw.(map[string]any)["key"].(string))
	}
	want := []string{"alpha", "beta", "middle", "zeta"}
	if fmt.Sprint(keys) != fmt.Sprint(want) {
		t.Fatalf("cache keys not deterministically sorted: got %v want %v", keys, want)
	}
}

func TestAPI_Start_ValidatesCapacityMaximum(t *testing.T) {
	srv := newTestServer(t)
	resp := postJSON(t, srv.URL+"/start", map[string]any{
		"policy": "LRU", "capacity": api.MaxCapacity + 1, "cacheLatencyMs": 0, "originLatencyMs": 0,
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

func TestAPI_Request_ValidatesKeyAndSize(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)

	tests := []struct {
		name string
		body map[string]any
		code string
	}{
		{"empty key", map[string]any{"key": ""}, "invalid_key"},
		{"whitespace key", map[string]any{"key": "   "}, "invalid_key"},
		{"control character key", map[string]any{"key": "bad\x00key"}, "invalid_key"},
		{"oversized key", map[string]any{"key": bytes.Repeat([]byte("k"), api.MaxKeyLength+1)}, "invalid_key"},
		{"zero size", map[string]any{"key": "a", "size": 0}, "invalid_size"},
		{"negative size", map[string]any{"key": "a", "size": -1}, "invalid_size"},
		{"oversized asset", map[string]any{"key": "a", "size": api.MaxAssetSize + 1}, "invalid_size"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			resp := postJSON(t, srv.URL+"/request", tt.body)
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusBadRequest {
				t.Fatalf("expected 400, got %d", resp.StatusCode)
			}
			body := decodeBody(t, resp)
			if body["code"] != tt.code {
				t.Fatalf("expected code %s, got %v", tt.code, body["code"])
			}
		})
	}
}

func TestAPI_Start_ValidatesLatency(t *testing.T) {
	srv := newTestServer(t)
	cases := []map[string]any{
		{"policy": "LRU", "capacity": 5, "cacheLatencyMs": -1, "originLatencyMs": 0},
		{"policy": "LRU", "capacity": 5, "cacheLatencyMs": 0, "originLatencyMs": -1},
		{"policy": "LRU", "capacity": 5, "cacheLatencyMs": api.MaxLatencyMs + 1, "originLatencyMs": 0},
	}
	for _, body := range cases {
		resp := postJSON(t, srv.URL+"/start", body)
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusBadRequest {
			t.Fatalf("expected 400 for invalid latency, got %d", resp.StatusCode)
		}
		decoded := decodeBody(t, resp)
		if decoded["code"] != "invalid_latency" {
			t.Fatalf("expected invalid_latency, got %v", decoded["code"])
		}
	}
}

func TestAPI_Request_RejectsUnknownFieldsAndTrailingJSON(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)

	req, err := http.NewRequest(http.MethodPost, srv.URL+"/request",
		bytes.NewReader([]byte(`{"key":"a","unknown":true}`)))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != http.StatusBadRequest {
		resp.Body.Close()
		t.Fatalf("unknown field: expected 400, got %d", resp.StatusCode)
	}
	resp.Body.Close()

	req, err = http.NewRequest(http.MethodPost, srv.URL+"/request",
		bytes.NewReader([]byte(`{"key":"a"} {}`)))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err = http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("trailing JSON: expected 400, got %d", resp.StatusCode)
	}
}

func TestAPI_ChangeCacheSize_ValidatesLimits(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 5, 0, 0)
	for _, capacity := range []int{0, -1, api.MaxCapacity + 1} {
		resp := postJSON(t, srv.URL+"/changeCacheSize", map[string]any{"capacity": capacity})
		if resp.StatusCode != http.StatusBadRequest {
			resp.Body.Close()
			t.Fatalf("capacity %d: expected 400, got %d", capacity, resp.StatusCode)
		}
		resp.Body.Close()
	}
}

func TestAPI_ResizeLRUPreservesRecency(t *testing.T) {
	srv := newTestServer(t)
	start(t, srv, "LRU", 3, 0, 0)
	request(t, srv, "a")
	request(t, srv, "b")
	request(t, srv, "c")
	request(t, srv, "a")

	resp := postJSON(t, srv.URL+"/changeCacheSize", map[string]any{"capacity": 2})
	body := decodeBody(t, resp)
	if body["evictions"] != float64(1) {
		t.Fatalf("evictions: want 1, got %v", body["evictions"])
	}

	if request(t, srv, "b")["hit"] != false {
		t.Fatal("b should be evicted before less-recent c")
	}
}
