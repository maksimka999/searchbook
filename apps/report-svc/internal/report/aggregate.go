package report

import (
	"sort"

	"github.com/task/report-svc/internal/repository/ts"
)

func Build(params Params, counts, latAvg, latMax []ts.Series) Report {
	r := Report{
		Params:          params,
		StatusTotals:    map[StatusClass]float64{},
		StatusByService: map[string]map[StatusClass]float64{},
	}

	serviceSet := map[string]struct{}{}

	for _, s := range counts {
		service := s.Label("service")
		class := classifyStatus(s.Label("status"))
		total := sumPoints(s.Points)

		serviceSet[service] = struct{}{}
		r.TotalRequests += total
		r.StatusTotals[class] += total
		if r.StatusByService[service] == nil {
			r.StatusByService[service] = map[StatusClass]float64{}
		}
		r.StatusByService[service][class] += total
		if class == Class4xx || class == Class5xx {
			r.TotalErrors += total
		}
	}
	if r.TotalRequests > 0 {
		r.ErrorRate = r.TotalErrors / r.TotalRequests
	}

	for _, s := range latAvg {
		serviceSet[s.Label("service")] = struct{}{}
	}
	r.Services = sortedKeys(serviceSet)

	r.RequestsOverTime = perServiceSeries(counts, sumPoints)

	r.LatencyOverTime = perServiceSeries(latAvg, meanPoints)
	r.Routes = buildRoutes(counts, latAvg, latMax)

	return r
}

func classifyStatus(status string) StatusClass {
	if status == "" {
		return ClassOther
	}
	switch status[0] {
	case '2':
		return Class2xx
	case '3':
		return Class3xx
	case '4':
		return Class4xx
	case '5':
		return Class5xx
	default:
		return ClassOther
	}
}

func perServiceSeries(series []ts.Series, combine func([]ts.Point) float64) []ServiceSeries {
	byService := map[string][]ts.Series{}
	for _, s := range series {
		svc := s.Label("service")
		byService[svc] = append(byService[svc], s)
	}

	out := make([]ServiceSeries, 0, len(byService))
	for _, svc := range sortedKeys(setOf(byService)) {
		out = append(out, ServiceSeries{
			Service: svc,
			Points:  mergePoints(byService[svc], combine),
		})
	}
	return out
}

func mergePoints(series []ts.Series, combine func([]ts.Point) float64) []ts.Point {
	byTs := map[int64][]ts.Point{}
	for _, s := range series {
		for _, p := range s.Points {
			byTs[p.TsMs] = append(byTs[p.TsMs], p)
		}
	}

	stamps := make([]int64, 0, len(byTs))
	for tsMs := range byTs {
		stamps = append(stamps, tsMs)
	}
	sort.Slice(stamps, func(i, j int) bool { return stamps[i] < stamps[j] })

	out := make([]ts.Point, 0, len(stamps))
	for _, tsMs := range stamps {
		out = append(out, ts.Point{TsMs: tsMs, Value: combine(byTs[tsMs])})
	}
	return out
}

func buildRoutes(counts, latAvg, latMax []ts.Series) []RouteStat {
	type key struct{ service, route, method string }
	rows := map[key]*RouteStat{}

	get := func(s ts.Series) *RouteStat {
		k := key{s.Label("service"), s.Label("route"), s.Label("method")}
		row := rows[k]
		if row == nil {
			row = &RouteStat{Service: k.service, Route: k.route, Method: k.method}
			rows[k] = row
		}
		return row
	}

	for _, s := range counts {
		row := get(s)
		total := sumPoints(s.Points)
		row.Requests += total
		if c := classifyStatus(s.Label("status")); c == Class4xx || c == Class5xx {
			row.Errors += total
		}
	}

	latSum := map[key]float64{}
	latCount := map[key]int{}
	for _, s := range latAvg {
		k := key{s.Label("service"), s.Label("route"), s.Label("method")}
		get(s)
		for _, p := range s.Points {
			latSum[k] += p.Value
			latCount[k]++
		}
	}
	for k, row := range rows {
		if n := latCount[k]; n > 0 {
			row.AvgMs = latSum[k] / float64(n)
		}
	}

	for _, s := range latMax {
		row := get(s)
		if m := maxPoints(s.Points); m > row.MaxMs {
			row.MaxMs = m
		}
	}

	out := make([]RouteStat, 0, len(rows))
	for _, row := range rows {
		out = append(out, *row)
	}

	sort.Slice(out, func(i, j int) bool {
		if out[i].Requests != out[j].Requests {
			return out[i].Requests > out[j].Requests
		}
		if out[i].Service != out[j].Service {
			return out[i].Service < out[j].Service
		}
		if out[i].Route != out[j].Route {
			return out[i].Route < out[j].Route
		}
		return out[i].Method < out[j].Method
	})
	return out
}

func sumPoints(points []ts.Point) float64 {
	var sum float64
	for _, p := range points {
		sum += p.Value
	}
	return sum
}

func meanPoints(points []ts.Point) float64 {
	if len(points) == 0 {
		return 0
	}
	return sumPoints(points) / float64(len(points))
}

func maxPoints(points []ts.Point) float64 {
	var max float64
	for _, p := range points {
		if p.Value > max {
			max = p.Value
		}
	}
	return max
}

func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func setOf[V any](m map[string]V) map[string]struct{} {
	out := make(map[string]struct{}, len(m))
	for k := range m {
		out[k] = struct{}{}
	}
	return out
}
