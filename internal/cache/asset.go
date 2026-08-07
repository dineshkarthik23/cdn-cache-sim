package cache

import "time"

type Asset struct {
	Name       string
	Size       int
	Frequency  int
	LastAccess time.Time
	CreatedAt  time.Time
	HitCount   int
}
