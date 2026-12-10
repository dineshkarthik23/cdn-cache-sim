package traffic

import (
	"fmt"
	"math/rand"
)

var assets = []string{
	"index.html",
	"logo.png",
	"hero.png",
	"style.css",
	"app.js",
	"avatar.png",
	"video.mp4",
	"analytics.js",
	"favicon.ico",
}

var skewedCumulative []float64

func init() {
	weights := []float64{
		0.25,
		0.40,
		0.15,
		0.20 / 6.0,
		0.20 / 6.0,
		0.20 / 6.0,
		0.20 / 6.0,
		0.20 / 6.0,
		0.20 / 6.0,
	}
	cum := 0.0
	skewedCumulative = make([]float64, len(weights))
	for i, w := range weights {
		cum += w
		skewedCumulative[i] = cum
	}
}

func GenerateRequest(mode string) string {
	if mode == "skewed" {
		r := rand.Float64()
		for i, cum := range skewedCumulative {
			if r < cum {
				return assets[i]
			}
		}

		return assets[len(assets)-1]
	}

	return assets[rand.Intn(len(assets))]
}

func GenerateSequence(mode string, count, workingSetSize, burstSize int, customKeys []string) ([]string, error) {
	if count <= 0 {
		return nil, fmt.Errorf("request count must be greater than zero")
	}
	if mode == "custom" {
		if len(customKeys) != count {
			return nil, fmt.Errorf("custom workload must contain exactly %d keys", count)
		}
		return append([]string(nil), customKeys...), nil
	}
	if mode != "uniform" && mode != "skewed" && mode != "sequential" && mode != "repeating" && mode != "burst" {
		return nil, fmt.Errorf("unsupported workload mode %q", mode)
	}
	if mode == "repeating" || mode == "burst" {
		if workingSetSize == 0 {
			workingSetSize = 3
		}
		if workingSetSize < 1 || workingSetSize > len(assets) {
			return nil, fmt.Errorf("working set size must be between 1 and %d", len(assets))
		}
	}
	if mode == "burst" {
		if burstSize == 0 {
			burstSize = 5
			if burstSize > count {
				burstSize = count
			}
		}
		if burstSize < 1 || burstSize > count {
			return nil, fmt.Errorf("burst size must be between 1 and the request count")
		}
	}

	keys := make([]string, count)
	for i := range keys {
		switch mode {
		case "uniform", "skewed":
			keys[i] = GenerateRequest(mode)
		case "sequential":
			keys[i] = fmt.Sprintf("asset-%05d", i+1)
		case "repeating":
			keys[i] = assets[i%workingSetSize]
		case "burst":
			keys[i] = assets[(i/burstSize)%workingSetSize]
		}
	}
	return keys, nil
}
