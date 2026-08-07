package traffic

import (
	"math"
	"testing"
)

// ─── Skewed mode ──────────────────────────────────────────────────────────────

// TestGenerateRequest_Skewed_LogoFrequency verifies the primary spec requirement:
// logo.png must appear in ~40 % of skewed requests (±3 % tolerance).
func TestGenerateRequest_Skewed_LogoFrequency(t *testing.T) {
	const N = 10_000
	const want = 0.40
	const tol = 0.03

	counts := make(map[string]int, len(assets))
	for i := 0; i < N; i++ {
		counts[GenerateRequest("skewed")]++
	}

	ratio := float64(counts["logo.png"]) / float64(N)
	if ratio < want-tol || ratio > want+tol {
		t.Errorf("logo.png frequency %.4f outside [%.2f, %.2f]", ratio, want-tol, want+tol)
	}
}

// TestGenerateRequest_Skewed_IndexFrequency verifies the second-most-skewed asset.
func TestGenerateRequest_Skewed_IndexFrequency(t *testing.T) {
	const N = 10_000
	const want = 0.25
	const tol = 0.03

	counts := make(map[string]int, len(assets))
	for i := 0; i < N; i++ {
		counts[GenerateRequest("skewed")]++
	}

	ratio := float64(counts["index.html"]) / float64(N)
	if ratio < want-tol || ratio > want+tol {
		t.Errorf("index.html frequency %.4f outside [%.2f, %.2f]", ratio, want-tol, want+tol)
	}
}

// TestGenerateRequest_Skewed_AllAssetsRepresented ensures every asset appears
// at least once in 10 k requests (catches missing entries in the weight table).
func TestGenerateRequest_Skewed_AllAssetsRepresented(t *testing.T) {
	const N = 10_000
	counts := make(map[string]int, len(assets))
	for i := 0; i < N; i++ {
		counts[GenerateRequest("skewed")]++
	}
	for _, a := range assets {
		if counts[a] == 0 {
			t.Errorf("asset %q never appeared in %d skewed requests", a, N)
		}
	}
}

// TestGenerateRequest_Skewed_SumToOne verifies the precomputed cumulative table
// ends at (approximately) 1.0 — a sanity check on the weight table.
func TestGenerateRequest_Skewed_SumToOne(t *testing.T) {
	last := skewedCumulative[len(skewedCumulative)-1]
	if math.Abs(last-1.0) > 1e-9 {
		t.Errorf("cumulative probabilities sum to %v, want 1.0", last)
	}
}

// ─── Uniform mode ─────────────────────────────────────────────────────────────

// TestGenerateRequest_Uniform verifies that all 9 assets appear with roughly
// equal probability (≈11.1 %, ±4 % tolerance) over 10 k requests.
func TestGenerateRequest_Uniform(t *testing.T) {
	const N = 10_000
	target := 1.0 / float64(len(assets)) // ≈ 0.111
	const tol = 0.04

	counts := make(map[string]int, len(assets))
	for i := 0; i < N; i++ {
		counts[GenerateRequest("uniform")]++
	}
	for _, a := range assets {
		ratio := float64(counts[a]) / float64(N)
		if math.Abs(ratio-target) > tol {
			t.Errorf("uniform: %s frequency %.4f deviates from %.4f by > %.2f",
				a, ratio, target, tol)
		}
	}
}

// TestGenerateRequest_Uniform_AllAssetsRepresented ensures no asset is missing
// from the uniform output.
func TestGenerateRequest_Uniform_AllAssetsRepresented(t *testing.T) {
	const N = 10_000
	counts := make(map[string]int, len(assets))
	for i := 0; i < N; i++ {
		counts[GenerateRequest("uniform")]++
	}
	for _, a := range assets {
		if counts[a] == 0 {
			t.Errorf("asset %q never appeared in %d uniform requests", a, N)
		}
	}
}

// TestGenerateRequest_UnknownMode falls back to uniform — no panic.
func TestGenerateRequest_UnknownMode(t *testing.T) {
	// Should not panic; result is one of the known assets.
	result := GenerateRequest("nonexistent-mode")
	found := false
	for _, a := range assets {
		if a == result {
			found = true
			break
		}
	}
	if !found {
		t.Errorf("unknown mode returned unexpected asset %q", result)
	}
}
