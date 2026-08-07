package cache

import "testing"

func TestFIFO_EmptyCache(t *testing.T) {
	c := NewFIFO(3)
	_, hit := c.Get("missing")
	if hit {
		t.Fatal("expected miss on empty cache, got hit")
	}
	if c.Len() != 0 {
		t.Fatalf("expected Len=0, got %d", c.Len())
	}
}

func TestFIFO_SingleItem(t *testing.T) {
	c := NewFIFO(3)
	c.Put("a", newAsset("a"))

	v, hit := c.Get("a")
	if !hit {
		t.Fatal("expected hit, got miss")
	}
	if v.Name != "a" {
		t.Fatalf("expected Name=a, got %s", v.Name)
	}
}

func TestFIFO_FillToCapacity(t *testing.T) {
	cap := 4
	c := NewFIFO(cap)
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

func TestFIFO_EvictOldestOnInsert(t *testing.T) {

	c := NewFIFO(3)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))
	c.Put("c", newAsset("c"))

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

func TestFIFO_AccessDoesNotChangeOrder(t *testing.T) {

	c := NewFIFO(3)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))
	c.Put("c", newAsset("c"))

	c.Get("a")
	c.Get("a")
	c.Get("a")

	c.Put("d", newAsset("d"))

	_, hitA := c.Get("a")
	if hitA {
		t.Fatal("expected 'a' to be evicted despite recent access (FIFO ignores recency)")
	}
}

func TestFIFO_Stats(t *testing.T) {
	c := NewFIFO(2)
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

func TestFIFO_Reset(t *testing.T) {
	c := NewFIFO(3)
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

func TestFIFO_DirectEvict(t *testing.T) {

	c := NewFIFO(3)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))
	c.Put("c", newAsset("c"))

	c.Get("b")
	c.Get("c")
	c.Get("c")

	key, evicted := c.Evict()
	if !evicted {
		t.Fatal("Evict() on full cache should return evicted=true")
	}
	if key != "a" {
		t.Fatalf("expected evicted key='a' (oldest/head), got '%s'", key)
	}
	if c.Len() != 2 {
		t.Fatalf("expected Len=2 after direct Evict(), got %d", c.Len())
	}
	_, hit := c.Get("a")
	if hit {
		t.Fatal("evicted key 'a' should not be retrievable")
	}
}

func TestFIFO_UpdatePreservesOrder(t *testing.T) {

	c := NewFIFO(3)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))
	c.Put("c", newAsset("c"))

	updated := Asset{Name: "a-updated", Size: 999}
	c.Put("a", updated)

	key, _ := c.Evict()
	if key != "a" {
		t.Fatalf("expected 'a' to still be evicted first after value update, got '%s'", key)
	}

	v, hit := c.Get("a")

	if hit {
		t.Fatalf("evicted 'a' should not be present, but got value %+v", v)
	}
}

func TestFIFO_EvictEmptyCache(t *testing.T) {
	c := NewFIFO(3)
	key, evicted := c.Evict()
	if evicted {
		t.Fatalf("Evict() on empty cache should return evicted=false, got key=%q", key)
	}
}

func TestFIFO_Capacity(t *testing.T) {
	c := NewFIFO(6)
	if c.Capacity() != 6 {
		t.Fatalf("expected Capacity=6, got %d", c.Capacity())
	}
}
