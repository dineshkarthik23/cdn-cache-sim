package cache

import (
	"reflect"
	"testing"
)

func TestEvictionOrderAndResizePreservePolicyState(t *testing.T) {
	tests := []struct {
		name        string
		newCache    func(int) Cache
		touch       func(Cache)
		wantOrder   []string
		wantEvicted []string
		wantAfter   []string
	}{
		{
			name:     "LRU",
			newCache: NewLRU,
			touch: func(c Cache) {
				c.Get("a")
			},
			wantOrder:   []string{"b", "c", "a"},
			wantEvicted: []string{"b"},
			wantAfter:   []string{"c", "a"},
		},
		{
			name:     "LFU",
			newCache: NewLFU,
			touch: func(c Cache) {
				c.Get("a")
				c.Get("a")
				c.Get("b")
			},
			wantOrder:   []string{"c", "b", "a"},
			wantEvicted: []string{"c"},
			wantAfter:   []string{"b", "a"},
		},
		{
			name:     "FIFO",
			newCache: NewFIFO,
			touch: func(c Cache) {
				c.Get("a")
			},
			wantOrder:   []string{"a", "b", "c"},
			wantEvicted: []string{"a"},
			wantAfter:   []string{"b", "c"},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c := tt.newCache(3)
			for _, key := range []string{"a", "b", "c"} {
				c.Put(key, Asset{Name: key, Size: 1})
			}
			tt.touch(c)
			if got := c.EvictionOrder(); !reflect.DeepEqual(got, tt.wantOrder) {
				t.Fatalf("eviction order = %v, want %v", got, tt.wantOrder)
			}
			if got := c.Resize(2); !reflect.DeepEqual(got, tt.wantEvicted) {
				t.Fatalf("resize evicted %v, want %v", got, tt.wantEvicted)
			}
			if got := c.EvictionOrder(); !reflect.DeepEqual(got, tt.wantAfter) {
				t.Fatalf("eviction order after resize = %v, want %v", got, tt.wantAfter)
			}
		})
	}
}
