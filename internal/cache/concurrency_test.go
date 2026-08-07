package cache

import (
	"fmt"
	"math/rand"
	"sync"
	"testing"
)

const concurrencyWorkers = 100

const concurrencyOpsPerWorker = 200

func runConcurrencyTest(t *testing.T, c Cache) {
	t.Helper()

	var wg sync.WaitGroup
	wg.Add(concurrencyWorkers)

	for w := 0; w < concurrencyWorkers; w++ {
		w := w
		go func() {
			defer wg.Done()

			r := rand.New(rand.NewSource(int64(w)))
			for op := 0; op < concurrencyOpsPerWorker; op++ {
				key := fmt.Sprintf("key-%d", r.Intn(20))
				if r.Intn(2) == 0 {
					c.Get(key)
				} else {
					c.Put(key, Asset{Name: key, Size: r.Intn(1000)})
				}
			}
		}()
	}

	wg.Wait()

	if c.Len() > c.Capacity() {
		t.Errorf("Len (%d) exceeded Capacity (%d) after concurrent access", c.Len(), c.Capacity())
	}
	s := c.Stats()
	if s.Hits+s.Misses != s.TotalRequests {
		t.Errorf("stats inconsistency: Hits(%d)+Misses(%d) != TotalRequests(%d)",
			s.Hits, s.Misses, s.TotalRequests)
	}
}

func TestConcurrency_LRU(t *testing.T) {
	runConcurrencyTest(t, NewLRU(10))
}

func TestConcurrency_LFU(t *testing.T) {
	runConcurrencyTest(t, NewLFU(10))
}

func TestConcurrency_FIFO(t *testing.T) {
	runConcurrencyTest(t, NewFIFO(10))
}

func TestConcurrency_Evict(t *testing.T) {
	for _, tc := range []struct {
		name string
		c    Cache
	}{
		{"LRU", NewLRU(10)},
		{"LFU", NewLFU(10)},
		{"FIFO", NewFIFO(10)},
	} {
		tc := tc
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			var wg sync.WaitGroup

			for w := 0; w < concurrencyWorkers; w++ {
				w := w
				wg.Add(1)
				go func() {
					defer wg.Done()
					r := rand.New(rand.NewSource(int64(w)))
					for op := 0; op < concurrencyOpsPerWorker; op++ {
						switch r.Intn(3) {
						case 0:
							tc.c.Get(fmt.Sprintf("key-%d", r.Intn(15)))
						case 1:
							key := fmt.Sprintf("key-%d", r.Intn(15))
							tc.c.Put(key, Asset{Name: key})
						case 2:
							tc.c.Evict()
						}
					}
				}()
			}
			wg.Wait()

			if tc.c.Len() > tc.c.Capacity() {
				t.Errorf("%s: Len (%d) exceeded Capacity (%d)", tc.name, tc.c.Len(), tc.c.Capacity())
			}
		})
	}
}

func TestConcurrency_StatsConcurrentRead(t *testing.T) {
	for _, tc := range []struct {
		name string
		c    Cache
	}{
		{"LRU", NewLRU(10)},
		{"LFU", NewLFU(10)},
		{"FIFO", NewFIFO(10)},
	} {
		tc := tc
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			var wg sync.WaitGroup

			for w := 0; w < 50; w++ {
				w := w
				wg.Add(1)
				go func() {
					defer wg.Done()
					r := rand.New(rand.NewSource(int64(w)))
					for op := 0; op < 100; op++ {
						key := fmt.Sprintf("k%d", r.Intn(10))
						tc.c.Put(key, Asset{Name: key})
						tc.c.Get(key)
					}
				}()
			}

			for r := 0; r < 50; r++ {
				wg.Add(1)
				go func() {
					defer wg.Done()
					for op := 0; op < 100; op++ {
						_ = tc.c.Stats()
					}
				}()
			}

			wg.Wait()
		})
	}
}
