package report

import (
	"math"
	"testing"

	"github.com/task/report-svc/internal/repository/ts"
)

func TestClassifyStatus(t *testing.T) {
	cases := []struct {
		status string
		want   StatusClass
	}{
		{"200", Class2xx},
		{"201", Class2xx},
		{"301", Class3xx},
		{"404", Class4xx},
		{"499", Class4xx},
		{"500", Class5xx},
		{"503", Class5xx},
		{"", ClassOther},
		{"abc", ClassOther},
		{"600", ClassOther},
	}
	for _, tc := range cases {
		if got := classifyStatus(tc.status); got != tc.want {
			t.Errorf("classifyStatus(%q) = %q, want %q", tc.status, got, tc.want)
		}
	}
}

func countSeries(service, route, method, status string, points ...ts.Point) ts.Series {
	return ts.Series{
		Labels: map[string]string{
			"kind": "count", "service": service, "route": route, "method": method, "status": status,
		},
		Points: points,
	}
}

func latSeries(service, route, method, status string, points ...ts.Point) ts.Series {
	return ts.Series{
		Labels: map[string]string{
			"kind": "latency", "service": service, "route": route, "method": method, "status": status,
		},
		Points: points,
	}
}

func p(tsMs int64, value float64) ts.Point { return ts.Point{TsMs: tsMs, Value: value} }

func TestBuildTotalsAndErrorRate(t *testing.T) {
	counts := []ts.Series{
		countSeries("service-a", "/search", "GET", "200", p(1000, 6), p(2000, 4)),
		countSeries("service-a", "/search", "GET", "404", p(1000, 1)),
		countSeries("service-b", "/logs", "GET", "500", p(2000, 4)),
	}

	got := Build(Params{FromMs: 0, ToMs: 3000, BucketMs: 1000}, counts, nil, nil)

	if got.TotalRequests != 15 {
		t.Errorf("TotalRequests = %v, want 15", got.TotalRequests)
	}
	if got.TotalErrors != 5 {
		t.Errorf("TotalErrors = %v, want 5", got.TotalErrors)
	}
	if !approx(got.ErrorRate, 5.0/15.0) {
		t.Errorf("ErrorRate = %v, want %v", got.ErrorRate, 5.0/15.0)
	}
	if got.StatusTotals[Class2xx] != 10 || got.StatusTotals[Class4xx] != 1 || got.StatusTotals[Class5xx] != 4 {
		t.Errorf("StatusTotals = %v", got.StatusTotals)
	}
	if want := []string{"service-a", "service-b"}; !equalStrings(got.Services, want) {
		t.Errorf("Services = %v, want %v", got.Services, want)
	}
	if got.StatusByService["service-a"][Class2xx] != 10 || got.StatusByService["service-b"][Class5xx] != 4 {
		t.Errorf("StatusByService = %v", got.StatusByService)
	}
}

func TestBuildEmpty(t *testing.T) {
	got := Build(Params{FromMs: 0, ToMs: 1000, BucketMs: 1000}, nil, nil, nil)
	if got.HasData() {
		t.Error("HasData() = true for empty input")
	}
	if got.ErrorRate != 0 {
		t.Errorf("ErrorRate = %v, want 0 (no divide-by-zero)", got.ErrorRate)
	}
}

func TestBuildRequestsOverTimeMergesRoutesPerService(t *testing.T) {
	counts := []ts.Series{
		countSeries("service-a", "/search", "GET", "200", p(1000, 3), p(2000, 5)),
		countSeries("service-a", "/ingest", "POST", "202", p(1000, 2), p(2000, 1)),
		countSeries("service-b", "/logs", "GET", "200", p(2000, 4)),
	}

	got := Build(Params{FromMs: 0, ToMs: 3000, BucketMs: 1000}, counts, nil, nil)

	if len(got.RequestsOverTime) != 2 {
		t.Fatalf("RequestsOverTime lines = %d, want 2", len(got.RequestsOverTime))
	}
	a := got.RequestsOverTime[0]
	if a.Service != "service-a" {
		t.Fatalf("first line service = %q, want service-a", a.Service)
	}

	if len(a.Points) != 2 || a.Points[0] != p(1000, 5) || a.Points[1] != p(2000, 6) {
		t.Errorf("service-a points = %v, want [{1000 5} {2000 6}]", a.Points)
	}
}

func TestBuildRoutesTableRollup(t *testing.T) {
	counts := []ts.Series{
		countSeries("service-a", "/search", "GET", "200", p(1000, 8)),
		countSeries("service-a", "/search", "GET", "404", p(1000, 2)),
		countSeries("service-a", "/ingest", "POST", "202", p(1000, 3)),
	}
	latAvg := []ts.Series{
		latSeries("service-a", "/search", "GET", "200", p(1000, 10), p(2000, 20)),
		latSeries("service-a", "/search", "GET", "404", p(1000, 30)),
	}
	latMax := []ts.Series{
		latSeries("service-a", "/search", "GET", "200", p(0, 40)),
		latSeries("service-a", "/search", "GET", "404", p(0, 55)),
	}

	got := Build(Params{FromMs: 0, ToMs: 3000, BucketMs: 1000}, counts, latAvg, latMax)

	if len(got.Routes) != 2 {
		t.Fatalf("routes = %d, want 2", len(got.Routes))
	}

	search := got.Routes[0]
	if search.Route != "/search" || search.Method != "GET" {
		t.Fatalf("first route = %+v, want /search GET", search)
	}
	if search.Requests != 10 || search.Errors != 2 {
		t.Errorf("/search requests/errors = %v/%v, want 10/2", search.Requests, search.Errors)
	}

	if !approx(search.AvgMs, 20) {
		t.Errorf("/search AvgMs = %v, want 20", search.AvgMs)
	}
	if search.MaxMs != 55 {
		t.Errorf("/search MaxMs = %v, want 55", search.MaxMs)
	}
	if got.Routes[1].Route != "/ingest" {
		t.Errorf("second route = %q, want /ingest", got.Routes[1].Route)
	}
}

func TestBuildRoutesKeepsLatencyOnlyRoutes(t *testing.T) {
	counts := []ts.Series{
		countSeries("service-a", "/search", "GET", "200", p(1000, 5)),
	}
	latAvg := []ts.Series{
		latSeries("service-a", "/search", "GET", "200", p(1000, 12)),
		latSeries("service-a", "/reports", "GET", "200", p(1000, 900)),
	}

	got := Build(Params{FromMs: 0, ToMs: 3000, BucketMs: 1000}, counts, latAvg, nil)

	var reports *RouteStat
	for i := range got.Routes {
		if got.Routes[i].Route == "/reports" {
			reports = &got.Routes[i]
		}
	}
	if reports == nil {
		t.Fatalf("/reports missing from routes = %+v", got.Routes)
	}
	if !approx(reports.AvgMs, 900) {
		t.Errorf("/reports AvgMs = %v, want 900", reports.AvgMs)
	}

	if reports.Requests != 0 {
		t.Errorf("/reports Requests = %v, want 0", reports.Requests)
	}
}

func approx(a, b float64) bool { return math.Abs(a-b) < 1e-9 }

func equalStrings(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}
