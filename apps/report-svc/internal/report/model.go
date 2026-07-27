package report

import (
	"time"

	"github.com/task/report-svc/internal/repository/ts"
)

type Params struct {
	FromMs   int64
	ToMs     int64
	BucketMs int64
	Services []string
}

func (p Params) From() time.Time { return time.UnixMilli(p.FromMs).UTC() }
func (p Params) To() time.Time   { return time.UnixMilli(p.ToMs).UTC() }

type StatusClass string

const (
	Class2xx   StatusClass = "2xx"
	Class3xx   StatusClass = "3xx"
	Class4xx   StatusClass = "4xx"
	Class5xx   StatusClass = "5xx"
	ClassOther StatusClass = "other"
)

var statusClassOrder = []StatusClass{Class2xx, Class3xx, Class4xx, Class5xx, ClassOther}

type ServiceSeries struct {
	Service string
	Points  []ts.Point
}

type RouteStat struct {
	Service  string
	Route    string
	Method   string
	Requests float64
	Errors   float64
	AvgMs    float64
	MaxMs    float64
}

type Report struct {
	Params        Params
	Services      []string
	TotalRequests float64
	TotalErrors   float64
	ErrorRate     float64

	StatusTotals    map[StatusClass]float64
	StatusByService map[string]map[StatusClass]float64

	RequestsOverTime []ServiceSeries
	LatencyOverTime  []ServiceSeries
	Routes           []RouteStat
}

func (r Report) HasData() bool { return r.TotalRequests > 0 }
