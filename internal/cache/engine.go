package cache

type CacheStats struct {
	TotalRequests int
	Hits          int
	Misses        int
	Evictions     int
	HitRatio      float64
}

type Cache interface {
	Get(key string) (value Asset, hit bool)

	Put(key string, value Asset)

	Evict() (evictedKey string, evicted bool)

	Resize(capacity int) []string

	Stats() CacheStats

	Reset()

	Len() int

	Capacity() int

	EvictionOrder() []string
}
