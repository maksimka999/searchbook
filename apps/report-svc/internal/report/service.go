package report

import (
	"context"
	"fmt"
	"log/slog"
	"regexp"
	"time"

	"github.com/task/report-svc/internal/repository/ts"
)

var serviceNamePattern = regexp.MustCompile(`^[A-Za-z0-9_.-]+$`)

type Repository interface {
	Counts(ctx context.Context, fromMs, toMs, bucketMs int64, services []string) ([]ts.Series, error)
	LatencyAvg(ctx context.Context, fromMs, toMs, bucketMs int64, services []string) ([]ts.Series, error)
	LatencyMax(ctx context.Context, fromMs, toMs int64, services []string) ([]ts.Series, error)
}

const (
	defaultBucketMs int64 = int64(time.Hour / time.Millisecond)

	maxBuckets int64 = 2000
)

type ValidationError struct{ msg string }

func (e ValidationError) Error() string { return e.msg }

type Service struct {
	repo Repository
	log  *slog.Logger
}

func NewService(repo Repository, log *slog.Logger) *Service {
	return &Service{repo: repo, log: log}
}

func (s *Service) Generate(ctx context.Context, fromMs, toMs, bucketMs int64, services []string) ([]byte, error) {
	params, err := normalizeParams(fromMs, toMs, bucketMs, services)
	if err != nil {
		return nil, err
	}

	counts, err := s.repo.Counts(ctx, params.FromMs, params.ToMs, params.BucketMs, params.Services)
	if err != nil {
		return nil, err
	}
	latAvg, err := s.repo.LatencyAvg(ctx, params.FromMs, params.ToMs, params.BucketMs, params.Services)
	if err != nil {
		return nil, err
	}
	latMax, err := s.repo.LatencyMax(ctx, params.FromMs, params.ToMs, params.Services)
	if err != nil {
		return nil, err
	}

	report := Build(params, counts, latAvg, latMax)
	charts := RenderCharts(report)
	s.logMissingCharts(charts)

	pdf, err := RenderPDF(report, charts)
	if err != nil {
		return nil, err
	}

	s.log.Info("report generated",
		slog.Int64("from_ms", params.FromMs),
		slog.Int64("to_ms", params.ToMs),
		slog.Int64("bucket_ms", params.BucketMs),
		slog.Int("services", len(report.Services)),
		slog.Float64("total_requests", report.TotalRequests),
		slog.Int("pdf_bytes", len(pdf)),
	)
	return pdf, nil
}

func (s *Service) logMissingCharts(c Charts) {
	if c.RequestsOverTime == nil {
		s.log.Warn("requests-over-time figure empty")
	}
	if c.StatusByService == nil {
		s.log.Warn("status figure empty")
	}
	if c.LatencyOverTime == nil {
		s.log.Warn("latency figure empty")
	}
}

func normalizeParams(fromMs, toMs, bucketMs int64, services []string) (Params, error) {
	if fromMs < 0 || toMs < 0 {
		return Params{}, ValidationError{"from_ms and to_ms must be non-negative"}
	}
	if toMs <= fromMs {
		return Params{}, ValidationError{fmt.Sprintf("to_ms (%d) must be greater than from_ms (%d)", toMs, fromMs)}
	}

	if bucketMs <= 0 {
		bucketMs = defaultBucketMs
	}
	if span := toMs - fromMs; span/bucketMs > maxBuckets {

		bucketMs = (span + maxBuckets - 1) / maxBuckets
	}

	clean := make([]string, 0, len(services))
	for _, svc := range services {
		if svc == "" {
			continue
		}
		if !serviceNamePattern.MatchString(svc) {
			return Params{}, ValidationError{fmt.Sprintf("invalid service name %q", svc)}
		}
		clean = append(clean, svc)
	}

	return Params{FromMs: fromMs, ToMs: toMs, BucketMs: bucketMs, Services: clean}, nil
}
