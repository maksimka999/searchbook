package ts

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/redis/go-redis/v9"
)

type Reader interface {
	TSMRangeWithArgs(ctx context.Context, from, to int, filter []string, options *redis.TSMRangeOptions) *redis.MapStringSliceInterfaceCmd
}

type Repository struct {
	client  Reader
	timeout time.Duration
}

func NewRepository(client Reader, timeout time.Duration) *Repository {
	return &Repository{client: client, timeout: timeout}
}

func (r *Repository) Counts(ctx context.Context, fromMs, toMs, bucketMs int64, services []string) ([]Series, error) {
	return r.query(ctx, "count", redis.Sum, fromMs, toMs, bucketMs, services)
}

func (r *Repository) LatencyAvg(ctx context.Context, fromMs, toMs, bucketMs int64, services []string) ([]Series, error) {
	return r.query(ctx, "latency", redis.Avg, fromMs, toMs, bucketMs, services)
}

func (r *Repository) LatencyMax(ctx context.Context, fromMs, toMs int64, services []string) ([]Series, error) {
	return r.query(ctx, "latency", redis.Max, fromMs, toMs, windowBucket(fromMs, toMs), services)
}

func windowBucket(fromMs, toMs int64) int64 {
	if toMs <= fromMs {
		return 1
	}
	return toMs - fromMs + 1
}

func (r *Repository) query(
	ctx context.Context,
	kind string,
	agg redis.Aggregator,
	fromMs, toMs, bucketMs int64,
	services []string,
) ([]Series, error) {
	if bucketMs <= 0 {
		return nil, fmt.Errorf("bucketMs must be positive, got %d", bucketMs)
	}

	if r.timeout > 0 {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, r.timeout)
		defer cancel()
	}

	options := &redis.TSMRangeOptions{
		WithLabels: true,
		Aggregator: agg,

		Align:          "start",
		BucketDuration: int(bucketMs),
	}

	reply, err := r.client.
		TSMRangeWithArgs(ctx, int(fromMs), int(toMs), buildFilter(kind, services), options).
		Result()
	if err != nil {

		return nil, fmt.Errorf("TS.MRANGE %s series: %w", kind, err)
	}

	series := make([]Series, 0, len(reply))
	for key, parts := range reply {
		s, err := parseSeries(key, parts)
		if err != nil {
			return nil, err
		}
		series = append(series, s)
	}

	sort.Slice(series, func(i, j int) bool {
		return seriesKey(series[i]) < seriesKey(series[j])
	})
	return series, nil
}

func buildFilter(kind string, services []string) []string {
	filter := []string{"kind=" + kind}
	switch len(services) {
	case 0:

	case 1:
		filter = append(filter, "service="+services[0])
	default:
		filter = append(filter, "service=("+strings.Join(services, ",")+")")
	}
	return filter
}

func seriesKey(s Series) string {
	return strings.Join([]string{
		s.Label("service"), s.Label("route"), s.Label("method"), s.Label("status"),
	}, "|")
}
