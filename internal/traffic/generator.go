package traffic

import "math/rand"

// assets is the complete set of simulated CDN resources, ordered to match
// the skewedCumulative probability table below.
var assets = []string{
	"index.html",   // 25 %
	"logo.png",     // 40 %
	"hero.png",     // 15 %
	"style.css",    // ~3.33 %
	"app.js",       // ~3.33 %
	"avatar.png",   // ~3.33 %
	"video.mp4",    // ~3.33 %
	"analytics.js", // ~3.33 %
	"favicon.ico",  // ~3.33 %
}

// skewedCumulative holds precomputed cumulative probabilities for "skewed" mode.
// The probabilities add to exactly 1.0:
//
//	index.html  0.25
//	logo.png    0.40  → cumulative 0.65
//	hero.png    0.15  → cumulative 0.80
//	remaining 6 evenly share the final 0.20 (≈3.33% each)
var skewedCumulative []float64

func init() {
	weights := []float64{
		0.25,        // index.html
		0.40,        // logo.png
		0.15,        // hero.png
		0.20 / 6.0,  // style.css
		0.20 / 6.0,  // app.js
		0.20 / 6.0,  // avatar.png
		0.20 / 6.0,  // video.mp4
		0.20 / 6.0,  // analytics.js
		0.20 / 6.0,  // favicon.ico
	}
	cum := 0.0
	skewedCumulative = make([]float64, len(weights))
	for i, w := range weights {
		cum += w
		skewedCumulative[i] = cum
	}
}

// GenerateRequest returns a random asset name using the specified distribution.
//
//   - "skewed"  — logo.png ~40 %, index.html ~25 %, hero.png ~15 %,
//     remaining 6 assets split evenly over the final ~20 %.
//   - "uniform" — all 9 assets equally likely (~11.1 % each).
//
// Uses cumulative-probability comparison for O(n) weighted sampling.
// The global math/rand source is safe for concurrent use in Go 1.20+.
func GenerateRequest(mode string) string {
	if mode == "skewed" {
		r := rand.Float64()
		for i, cum := range skewedCumulative {
			if r < cum {
				return assets[i]
			}
		}
		// Floating-point edge: r == 1.0 or tiny rounding overshoot.
		return assets[len(assets)-1]
	}
	// "uniform" and any unknown mode.
	return assets[rand.Intn(len(assets))]
}
