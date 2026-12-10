package cache

import (
	"sort"
	"sync"
)

type lfuNode struct {
	key    string
	value  Asset
	freq   int
	prev   *lfuNode
	next   *lfuNode
	bucket *lfuBucket
}

type lfuBucket struct {
	freq  int
	count int
	head  *lfuNode
	tail  *lfuNode
}

func newLFUBucket(freq int) *lfuBucket {
	h := &lfuNode{}
	t := &lfuNode{}
	h.next = t
	t.prev = h
	return &lfuBucket{freq: freq, head: h, tail: t}
}

func (b *lfuBucket) isEmpty() bool { return b.count == 0 }

func (b *lfuBucket) insertFront(n *lfuNode) {
	n.next = b.head.next
	n.prev = b.head
	b.head.next.prev = n
	b.head.next = n
	n.bucket = b
	b.count++
}

func (b *lfuBucket) unlink(n *lfuNode) {
	n.prev.next = n.next
	n.next.prev = n.prev
	b.count--
}

func (b *lfuBucket) removeLRU() *lfuNode {
	lru := b.tail.prev
	if lru == b.head {
		return nil
	}
	b.unlink(lru)
	return lru
}

type lfuCache struct {
	mu       sync.RWMutex
	capacity int
	items    map[string]*lfuNode
	buckets  map[int]*lfuBucket
	minFreq  int
	stats    CacheStats
}

func NewLFU(capacity int) Cache {
	if capacity <= 0 {
		panic("cache: LFU capacity must be > 0")
	}
	return &lfuCache{
		capacity: capacity,
		items:    make(map[string]*lfuNode),
		buckets:  make(map[int]*lfuBucket),
	}
}

func (c *lfuCache) getOrCreateBucket(freq int) *lfuBucket {
	if b, ok := c.buckets[freq]; ok {
		return b
	}
	b := newLFUBucket(freq)
	c.buckets[freq] = b
	return b
}

func (c *lfuCache) promote(n *lfuNode) {
	oldFreq := n.freq
	oldBucket := n.bucket
	oldBucket.unlink(n)

	if oldBucket.isEmpty() {
		delete(c.buckets, oldFreq)
		if c.minFreq == oldFreq {
			c.minFreq = oldFreq + 1
		}
	}

	n.freq++
	c.getOrCreateBucket(n.freq).insertFront(n)
}

func (c *lfuCache) Get(key string) (Asset, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()

	c.stats.TotalRequests++
	n, ok := c.items[key]
	if !ok {
		c.stats.Misses++
		return Asset{}, false
	}
	c.stats.Hits++
	c.promote(n)
	return n.value, true
}

func (c *lfuCache) Put(key string, value Asset) {
	c.mu.Lock()
	defer c.mu.Unlock()

	if n, ok := c.items[key]; ok {
		n.value = value
		c.promote(n)
		return
	}
	if len(c.items) >= c.capacity {
		c.evictLFU()
	}
	n := &lfuNode{key: key, value: value, freq: 1}
	c.items[key] = n
	c.getOrCreateBucket(1).insertFront(n)
	c.minFreq = 1
}

func (c *lfuCache) evictLFU() (string, bool) {
	b, ok := c.buckets[c.minFreq]
	if !ok {
		return "", false
	}
	lru := b.removeLRU()
	if lru == nil {
		return "", false
	}
	if b.isEmpty() {
		delete(c.buckets, c.minFreq)
	}
	delete(c.items, lru.key)
	c.stats.Evictions++
	c.updateMinFreqAfterEviction()
	return lru.key, true
}

func (c *lfuCache) updateMinFreqAfterEviction() {
	if len(c.items) == 0 {
		c.minFreq = 0
		return
	}
	c.minFreq = 0
	for freq := range c.buckets {
		if c.minFreq == 0 || freq < c.minFreq {
			c.minFreq = freq
		}
	}
}

func (c *lfuCache) Evict() (string, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.evictLFU()
}

func (c *lfuCache) Stats() CacheStats {
	c.mu.RLock()
	defer c.mu.RUnlock()
	s := c.stats
	if s.TotalRequests > 0 {
		s.HitRatio = float64(s.Hits) / float64(s.TotalRequests)
	}
	return s
}

func (c *lfuCache) Reset() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.items = make(map[string]*lfuNode)
	c.buckets = make(map[int]*lfuBucket)
	c.minFreq = 0
	c.stats = CacheStats{}
}

func (c *lfuCache) Len() int {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return len(c.items)
}

func (c *lfuCache) Capacity() int {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.capacity
}

func (c *lfuCache) EvictionOrder() []string {
	c.mu.RLock()
	defer c.mu.RUnlock()
	frequencies := make([]int, 0, len(c.buckets))
	for frequency := range c.buckets {
		frequencies = append(frequencies, frequency)
	}
	sort.Ints(frequencies)
	keys := make([]string, 0, len(c.items))
	for _, frequency := range frequencies {
		bucket := c.buckets[frequency]
		for node := bucket.tail.prev; node != bucket.head; node = node.prev {
			keys = append(keys, node.key)
		}
	}
	return keys
}

func (c *lfuCache) Resize(capacity int) []string {
	if capacity <= 0 {
		return nil
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	evictedKeys := make([]string, 0)
	for len(c.items) > capacity {
		if key, evicted := c.evictLFU(); evicted {
			evictedKeys = append(evictedKeys, key)
		} else {
			break
		}
	}
	c.capacity = capacity
	return evictedKeys
}
