package cache

import (
	"testing"
)

func newAsset(name string) Asset {
	return Asset{Name: name, Size: 100}
}

func TestLRU_EmptyCache(t *testing.T) {
	c := NewLRU(3)
	_, hit := c.Get("missing")
	if hit {
		t.Fatal("expected miss on empty cache, got hit")
	}
	if c.Len() != 0 {
		t.Fatalf("expected Len=0, got %d", c.Len())
	}
}

func TestLRU_SingleItem(t *testing.T) {
	c := NewLRU(3)
	c.Put("a", newAsset("a"))

	v, hit := c.Get("a")
	if !hit {
		t.Fatal("expected hit, got miss")
	}
	if v.Name != "a" {
		t.Fatalf("expected Name=a, got %s", v.Name)
	}
}

func TestLRU_FillToCapacity(t *testing.T) {
	cap := 4
	c := NewLRU(cap)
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

func TestLRU_EvictLRUOnInsert(t *testing.T) {

	c := NewLRU(3)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))
	c.Put("c", newAsset("c"))

	c.Put("d", newAsset("d"))

	if c.Len() != 3 {
		t.Fatalf("expected Len=3 after eviction, got %d", c.Len())
	}
	_, hit := c.Get("a")
	if hit {
		t.Fatal("expected 'a' to have been evicted, but it is still present")
	}
	_, hit = c.Get("d")
	if !hit {
		t.Fatal("expected 'd' to be present after insert")
	}
	if c.Stats().Evictions != 1 {
		t.Fatalf("expected 1 eviction, got %d", c.Stats().Evictions)
	}
}

func TestLRU_AccessPromotesItem(t *testing.T) {

	c := NewLRU(3)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))
	c.Put("c", newAsset("c"))

	c.Get("a")

	c.Put("d", newAsset("d"))

	_, hitA := c.Get("a")
	_, hitB := c.Get("b")
	if !hitA {
		t.Fatal("expected 'a' to survive (it was promoted)")
	}
	if hitB {
		t.Fatal("expected 'b' to be evicted (it was the new LRU)")
	}
}

func TestLRU_Stats(t *testing.T) {
	c := NewLRU(2)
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

func TestLRU_Reset(t *testing.T) {
	c := NewLRU(3)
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

func TestLRU_DirectEvict(t *testing.T) {

	c := NewLRU(3)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))
	c.Put("c", newAsset("c"))
	c.Get("b")
	c.Get("c")

	key, evicted := c.Evict()
	if !evicted {
		t.Fatal("Evict() on full cache should return evicted=true")
	}
	if key != "a" {
		t.Fatalf("expected evicted key='a' (LRU), got '%s'", key)
	}
	if c.Len() != 2 {
		t.Fatalf("expected Len=2 after direct Evict(), got %d", c.Len())
	}
	_, hit := c.Get("a")
	if hit {
		t.Fatal("evicted key 'a' should not be retrievable")
	}
}

func TestLRU_EvictEmptyCache(t *testing.T) {
	c := NewLRU(3)
	key, evicted := c.Evict()
	if evicted {
		t.Fatalf("Evict() on empty cache should return evicted=false, got key=%q", key)
	}
}

func TestLRU_Capacity(t *testing.T) {
	c := NewLRU(5)
	if c.Capacity() != 5 {
		t.Fatalf("expected Capacity=5, got %d", c.Capacity())
	}
}

func TestLRU_ResizePreservesRecency(t *testing.T) {
	c := NewLRU(3)
	c.Put("a", newAsset("a"))
	c.Put("b", newAsset("b"))
	c.Put("c", newAsset("c"))
	c.Get("a")

	evicted := c.Resize(2)
	if len(evicted) != 1 || evicted[0] != "b" {
		t.Fatalf("expected b to be evicted, got %v", evicted)
	}
	if c.Len() != 2 {
		t.Fatalf("expected Len=2 after resize, got %d", c.Len())
	}
	if _, hit := c.Get("a"); !hit {
		t.Fatal("recently used a should survive resize")
	}
	if _, hit := c.Get("c"); !hit {
		t.Fatal("c should survive resize")
	}

	c.Put("d", newAsset("d"))
	c.Put("e", newAsset("e"))
	if c.Len() != 2 {
		t.Fatalf("resize grow then fill should respect capacity, got %d", c.Len())
	}
}

func TestLRU_ResizeInvalidCapacityIsNoOp(t *testing.T) {
	c := NewLRU(3)
	c.Put("a", newAsset("a"))
	if evicted := c.Resize(0); len(evicted) != 0 {
		t.Fatalf("invalid resize returned evictions: %v", evicted)
	}
	if c.Len() != 1 || c.Capacity() != 3 {
		t.Fatalf("invalid resize changed cache: len=%d capacity=%d", c.Len(), c.Capacity())
	}
}
