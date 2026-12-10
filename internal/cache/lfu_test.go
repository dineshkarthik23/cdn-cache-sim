package cache

import "testing"

func TestLFU_EmptyCache(t *testing.T) {
	c := NewLFU(3)
	_, hit := c.Get("missing")
	if hit {
		t.Fatal("expected miss on empty cache, got hit")
	}
	if c.Len() != 0 {
		t.Fatalf("expected Len=0, got %d", c.Len())
	}
}

func TestLFU_SingleItem(t *testing.T) {
	c := NewLFU(3)
	c.Put("a", newAsset("a"))

	v, hit := c.Get("a")
	if !hit {
		t.Fatal("expected hit, got miss")
	}
	if v.Name != "a" {
		t.Fatalf("expected Name=a, got %s", v.Name)
	}
}

func TestLFU_FillToCapacity(t *testing.T) {
	cap := 4
	c := NewLFU(cap)
	for i := 0; i < cap; i++ {
		c.Put(string(rune('a'+i)), newAsset(string(rune('a'+i))))
	}
	if c.Len() != cap {
		t.Fatalf("expected Len=%d, got %d", cap, c.Len())
	}
	if c.Stats().Evictions != 0 {
		t.Fatalf("expected 0 evictions, got %d", c.Stats().Evictions)
	}
}

func TestLFU_EvictLFUOnInsert(t *testing.T) {

	c := NewLFU(3)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))
	c.Put("c", newAsset("c"))

	c.Get("b")
	c.Get("c")

	c.Put("d", newAsset("d"))

	if c.Len() != 3 {
		t.Fatalf("expected Len=3 after eviction, got %d", c.Len())
	}
	_, hit := c.Get("a")
	if hit {
		t.Fatal("expected 'a' to have been evicted")
	}
	_, hit = c.Get("d")
	if !hit {
		t.Fatal("expected 'd' to be present")
	}
	if c.Stats().Evictions != 1 {
		t.Fatalf("expected 1 eviction, got %d", c.Stats().Evictions)
	}
}

func TestLFU_FrequencyProtectsItem(t *testing.T) {

	c := NewLFU(3)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))
	c.Put("c", newAsset("c"))

	c.Get("a")
	c.Get("a")
	c.Get("b")

	c.Put("d", newAsset("d"))

	_, hitA := c.Get("a")
	_, hitB := c.Get("b")
	_, hitC := c.Get("c")
	if !hitA {
		t.Fatal("expected 'a' to survive (freq=3)")
	}
	if !hitB {
		t.Fatal("expected 'b' to survive (freq=2)")
	}
	if hitC {
		t.Fatal("expected 'c' to be evicted (freq=1, LFU)")
	}
}

func TestLFU_Stats(t *testing.T) {
	c := NewLFU(2)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))

	c.Get("a")
	c.Get("b")
	c.Get("missing")

	c.Put("c", newAsset("c"))

	s := c.Stats()
	if s.TotalRequests != 3 {
		t.Fatalf("expected TotalRequests=3, got %d", s.TotalRequests)
	}
	if s.Hits != 2 {
		t.Fatalf("expected Hits=2, got %d", s.Hits)
	}
	if s.Misses != 1 {
		t.Fatalf("expected Misses=1, got %d", s.Misses)
	}
	if s.Evictions != 1 {
		t.Fatalf("expected Evictions=1, got %d", s.Evictions)
	}
	want := 2.0 / 3.0
	if diff := s.HitRatio - want; diff > 1e-9 || diff < -1e-9 {
		t.Fatalf("expected HitRatio=%.6f, got %.6f", want, s.HitRatio)
	}
}

func TestLFU_Reset(t *testing.T) {
	c := NewLFU(3)
	c.Put("a", newAsset("a"))
	c.Get("a")
	c.Reset()

	if c.Len() != 0 {
		t.Fatalf("expected Len=0 after reset, got %d", c.Len())
	}
	_, hit := c.Get("a")
	if hit {
		t.Fatal("expected miss after reset")
	}
	s := c.Stats()
	if s.Evictions != 0 {
		t.Fatalf("expected Evictions=0 after reset, got %d", s.Evictions)
	}
	if s.Hits != 0 {
		t.Fatalf("expected Hits=0 after reset, got %d", s.Hits)
	}
}

func TestLFU_DirectEvict(t *testing.T) {

	c := NewLFU(3)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))
	c.Put("c", newAsset("c"))
	c.Get("a")
	c.Get("b")

	key, evicted := c.Evict()
	if !evicted {
		t.Fatal("Evict() on full cache should return evicted=true")
	}
	if key != "c" {
		t.Fatalf("expected evicted key='c' (LFU), got '%s'", key)
	}
	if c.Len() != 2 {
		t.Fatalf("expected Len=2 after direct Evict(), got %d", c.Len())
	}
	_, hit := c.Get("c")
	if hit {
		t.Fatal("evicted key 'c' should not be retrievable")
	}
}

func TestLFU_LRUTieBreakWithinBucket(t *testing.T) {

	c := NewLFU(2)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))

	c.Put("c", newAsset("c"))

	_, hitA := c.Get("a")
	_, hitB := c.Get("b")
	if hitA {
		t.Fatal("expected 'a' to be evicted (oldest in freq=1 bucket)")
	}
	if !hitB {
		t.Fatal("expected 'b' to survive")
	}
}

func TestLFU_EvictEmptyCache(t *testing.T) {
	c := NewLFU(3)
	key, evicted := c.Evict()
	if evicted {
		t.Fatalf("Evict() on empty cache should return evicted=false, got key=%q", key)
	}
}

func TestLFU_Capacity(t *testing.T) {
	c := NewLFU(7)
	if c.Capacity() != 7 {
		t.Fatalf("expected Capacity=7, got %d", c.Capacity())
	}
}

func TestLFU_ResizePreservesFrequency(t *testing.T) {
	c := NewLFU(3)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))
	c.Put("c", newAsset("c"))
	c.Get("b")
	c.Get("b")
	c.Get("c")

	evicted := c.Resize(2)
	if len(evicted) != 1 || evicted[0] != "a" {
		t.Fatalf("expected least-frequent a to be evicted, got %v", evicted)
	}
	if _, hit := c.Get("b"); !hit {
		t.Fatal("b should retain its frequency and survive resize")
	}
	if _, hit := c.Get("c"); !hit {
		t.Fatal("c should retain its frequency and survive resize")
	}
}

func TestLFU_ResizeInvalidCapacityIsNoOp(t *testing.T) {
	c := NewLFU(3)
	c.Put("a", newAsset("a"))
	if evicted := c.Resize(-1); len(evicted) != 0 {
		t.Fatalf("invalid resize returned evictions: %v", evicted)
	}
	if c.Len() != 1 || c.Capacity() != 3 {
		t.Fatalf("invalid resize changed cache: len=%d capacity=%d", c.Len(), c.Capacity())
	}
}

func TestLFU_MinFreqRecomputedAfterBucketEviction(t *testing.T) {
	c := NewLFU(2)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))
	c.Get("b")

	c.Put("c", newAsset("c"))
	if c.Len() != 2 {
		t.Fatalf("expected capacity 2 after eviction, got %d", c.Len())
	}
	if _, hit := c.Get("b"); !hit {
		t.Fatal("b should remain after a is evicted")
	}

	c.Put("d", newAsset("d"))
	if c.Len() != 2 {
		t.Fatalf("expected capacity 2 after subsequent eviction, got %d", c.Len())
	}
}
