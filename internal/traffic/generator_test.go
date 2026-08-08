package traffic

import (
	"math"
	"testing"
)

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

func TestGenerateRequest_Skewed_SumToOne(t *testing.T) {
	last := skewedCumulative[len(skewedCumulative)-1]
	if math.Abs(last-1.0) > 1e-9 {
		t.Errorf("cumulative probabilities sum to %v, want 1.0", last)
	}
}

func TestGenerateRequest_Uniform(t *testing.T) {
	const N = 10_000
	target := 1.0 / float64(len(assets))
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

func TestGenerateRequest_UnknownMode(t *testing.T) {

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
