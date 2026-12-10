package cache

import "sync"

type lruNode struct {
	key   string
	value Asset
	prev  *lruNode
	next  *lruNode
}

type lruCache struct {
	mu       sync.RWMutex
	capacity int
	items    map[string]*lruNode
	head     *lruNode
	tail     *lruNode
	stats    CacheStats
}

func NewLRU(capacity int) Cache {
	if capacity <= 0 {
		panic("cache: LRU capacity must be > 0")
	}
	head := &lruNode{}
	tail := &lruNode{}
	head.next = tail
	tail.prev = head
	return &lruCache{
		capacity: capacity,
		items:    make(map[string]*lruNode),
		head:     head,
		tail:     tail,
	}
}

func (c *lruCache) unlink(n *lruNode) {
	n.prev.next = n.next
	n.next.prev = n.prev
}

func (c *lruCache) insertFront(n *lruNode) {
	n.next = c.head.next
	n.prev = c.head
	c.head.next.prev = n
	c.head.next = n
}

func (c *lruCache) Get(key string) (Asset, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()

	c.stats.TotalRequests++
	n, ok := c.items[key]
	if !ok {
		c.stats.Misses++
		return Asset{}, false
	}
	c.stats.Hits++
	c.unlink(n)
	c.insertFront(n)
	return n.value, true
}

func (c *lruCache) Put(key string, value Asset) {
	c.mu.Lock()
	defer c.mu.Unlock()

	if n, ok := c.items[key]; ok {
		n.value = value
		c.unlink(n)
		c.insertFront(n)
		return
	}
	if len(c.items) >= c.capacity {
		c.evictLRU()
	}
	n := &lruNode{key: key, value: value}
	c.items[key] = n
	c.insertFront(n)
}

func (c *lruCache) evictLRU() (string, bool) {
	lru := c.tail.prev
	if lru == c.head {
		return "", false
	}
	c.unlink(lru)
	delete(c.items, lru.key)
	c.stats.Evictions++
	return lru.key, true
}

func (c *lruCache) Evict() (string, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.evictLRU()
}

func (c *lruCache) Stats() CacheStats {
	c.mu.RLock()
	defer c.mu.RUnlock()
	s := c.stats
	if s.TotalRequests > 0 {
		s.HitRatio = float64(s.Hits) / float64(s.TotalRequests)
	}
	return s
}

func (c *lruCache) Reset() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.items = make(map[string]*lruNode)
	c.head.next = c.tail
	c.tail.prev = c.head
	c.stats = CacheStats{}
}

func (c *lruCache) Len() int {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return len(c.items)
}

func (c *lruCache) Capacity() int {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.capacity
}

func (c *lruCache) EvictionOrder() []string {
	c.mu.RLock()
	defer c.mu.RUnlock()
	keys := make([]string, 0, len(c.items))
	for node := c.tail.prev; node != c.head; node = node.prev {
		keys = append(keys, node.key)
	}
	return keys
}

func (c *lruCache) Resize(capacity int) []string {
	if capacity <= 0 {
		return nil
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	evictedKeys := make([]string, 0)
	for len(c.items) > capacity {
		if key, evicted := c.evictLRU(); evicted {
			evictedKeys = append(evictedKeys, key)
		} else {
			break
		}
	}
	c.capacity = capacity
	return evictedKeys
}
