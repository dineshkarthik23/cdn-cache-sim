package traffic

import "math/rand"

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
