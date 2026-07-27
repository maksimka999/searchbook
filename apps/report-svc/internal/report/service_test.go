package report

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"testing"

	"github.com/task/report-svc/internal/repository/ts"
)

type fakeRepo struct {
	counts, latAvg, latMax []ts.Series
}

func (f fakeRepo) Counts(context.Context, int64, int64, int64, []string) ([]ts.Series, error) {
	return f.counts, nil
}
func (f fakeRepo) LatencyAvg(context.Context, int64, int64, int64, []string) ([]ts.Series, error) {
	return f.latAvg, nil
}
func (f fakeRepo) LatencyMax(context.Context, int64, int64, []string) ([]ts.Series, error) {
	return f.latMax, nil
}

func discardLogger() *slog.Logger { return slog.New(slog.NewTextHandler(io.Discard, nil)) }

func TestServiceGeneratePDFSmoke(t *testing.T) {
	repo := fakeRepo{
		counts: []ts.Series{
			countSeries("service-a", "/search", "GET", "200", p(1_000_000, 30), p(4_600_000, 45)),
			countSeries("service-a", "/search", "GET", "404", p(1_000_000, 3)),
			countSeries("service-b", "/logs", "GET", "200", p(4_600_000, 12)),
		},
		latAvg: []ts.Series{
			latSeries("service-a", "/search", "GET", "200", p(1_000_000, 12.5), p(4_600_000, 9.2)),
			latSeries("service-b", "/logs", "GET", "200", p(4_600_000, 3.1)),
		},
		latMax: []ts.Series{
			latSeries("service-a", "/search", "GET", "200", p(0, 88)),
			latSeries("service-b", "/logs", "GET", "200", p(0, 15)),
		},
	}

	svc := NewService(repo, discardLogger())
	pdf, err := svc.Generate(context.Background(), 0, 7_200_000, 600_000, nil)
	if err != nil {
		t.Fatalf("Generate returned error: %v", err)
	}

	if len(pdf) < 1000 {
		t.Fatalf("PDF suspiciously small: %d bytes", len(pdf))
	}
	if string(pdf[:4]) != "%PDF" {
		t.Fatalf("output is not a PDF: first bytes %q", pdf[:4])
	}
}

func TestServiceGenerateRejectsBadWindow(t *testing.T) {
	svc := NewService(fakeRepo{}, discardLogger())

	_, err := svc.Generate(context.Background(), 5000, 5000, 1000, nil)
	if err == nil {
		t.Fatal("expected error for to_ms <= from_ms")
	}
	var invalid ValidationError
	if !errors.As(err, &invalid) {
		t.Fatalf("expected ValidationError, got %T: %v", err, err)
	}
}

func TestServiceGenerateRejectsInjectableServiceName(t *testing.T) {
	svc := NewService(fakeRepo{}, discardLogger())

	for _, name := range []string{"a)", "a,b", "svc=x", "a b"} {
		_, err := svc.Generate(context.Background(), 0, 1000, 1000, []string{name})
		var invalid ValidationError
		if !errors.As(err, &invalid) {
			t.Fatalf("service %q must be rejected as ValidationError, got %T: %v", name, err, err)
		}
	}
}

func TestServiceGenerateEmptyStillRendersPDF(t *testing.T) {
	svc := NewService(fakeRepo{}, discardLogger())
	pdf, err := svc.Generate(context.Background(), 0, 1000, 1000, nil)
	if err != nil {
		t.Fatalf("empty report should still render: %v", err)
	}
	if len(pdf) < 500 || string(pdf[:4]) != "%PDF" {
		t.Fatalf("empty report produced no valid PDF (%d bytes)", len(pdf))
	}
}
