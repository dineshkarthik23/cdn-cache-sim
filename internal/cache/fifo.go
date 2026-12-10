package cache

import "sync"

type fifoNode struct {
	key  string
	next *fifoNode
}

type fifoCache struct {
	mu       sync.Mutex
	capacity int
	items    map[string]Asset
	head     *fifoNode
	tail     *fifoNode
	stats    CacheStats
}

func NewFIFO(capacity int) Cache {
	if capacity <= 0 {
		panic("cache: FIFO capacity must be > 0")
	}
	return &fifoCache{
		capacity: capacity,
		items:    make(map[string]Asset),
	}
}

func (c *fifoCache) Get(key string) (Asset, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()

	c.stats.TotalRequests++
	v, ok := c.items[key]
	if !ok {
		c.stats.Misses++
		return Asset{}, false
	}
	c.stats.Hits++
	return v, true
}

func (c *fifoCache) Put(key string, value Asset) {
	c.mu.Lock()
	defer c.mu.Unlock()

	if _, ok := c.items[key]; ok {
		c.items[key] = value
		return
	}
	if len(c.items) >= c.capacity {
		c.evictHead()
	}
	c.items[key] = value
	node := &fifoNode{key: key}
	if c.tail == nil {
		c.head = node
		c.tail = node
	} else {
		c.tail.next = node
		c.tail = node
	}
}

func (c *fifoCache) evictHead() (string, bool) {
	if c.head == nil {
		return "", false
	}
	key := c.head.key
	c.head = c.head.next
	if c.head == nil {
		c.tail = nil
	}
	delete(c.items, key)
	c.stats.Evictions++
	return key, true
}

func (c *fifoCache) Evict() (string, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.evictHead()
}

func (c *fifoCache) Stats() CacheStats {
	c.mu.Lock()
	defer c.mu.Unlock()
	s := c.stats
	if s.TotalRequests > 0 {
		s.HitRatio = float64(s.Hits) / float64(s.TotalRequests)
	}
	return s
}

func (c *fifoCache) Reset() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.items = make(map[string]Asset)
	c.head = nil
	c.tail = nil
	c.stats = CacheStats{}
}

func (c *fifoCache) Len() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.items)
}

func (c *fifoCache) Capacity() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.capacity
}

func (c *fifoCache) EvictionOrder() []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	keys := make([]string, 0, len(c.items))
	for node := c.head; node != nil; node = node.next {
		keys = append(keys, node.key)
	}
	return keys
}

func (c *fifoCache) Resize(capacity int) []string {
	if capacity <= 0 {
		return nil
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	evictedKeys := make([]string, 0)
	for len(c.items) > capacity {
		if key, evicted := c.evictHead(); evicted {
			evictedKeys = append(evictedKeys, key)
		} else {
			break
		}
	}
	c.capacity = capacity
	return evictedKeys
}
