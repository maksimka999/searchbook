package report

import (
	"bytes"
	"fmt"
	"io"
	"time"

	chart "github.com/wcharczuk/go-chart/v2"
	"github.com/wcharczuk/go-chart/v2/drawing"
)

const (
	chartWidth  = 900
	chartHeight = 340
	chartDPI    = 120
)

var servicePalette = []drawing.Color{
	drawing.ColorFromHex("1f77b4"),
	drawing.ColorFromHex("ff7f0e"),
	drawing.ColorFromHex("2ca02c"),
	drawing.ColorFromHex("d62728"),
	drawing.ColorFromHex("9467bd"),
	drawing.ColorFromHex("8c564b"),
}

var classColor = map[StatusClass]drawing.Color{
	Class2xx:   drawing.ColorFromHex("2ca02c"),
	Class3xx:   drawing.ColorFromHex("1f77b4"),
	Class4xx:   drawing.ColorFromHex("ff7f0e"),
	Class5xx:   drawing.ColorFromHex("d62728"),
	ClassOther: drawing.ColorFromHex("7f7f7f"),
}

type Charts struct {
	RequestsOverTime []byte
	StatusByService  []byte
	LatencyOverTime  []byte
}

func RenderCharts(r Report) Charts {
	return Charts{
		RequestsOverTime: renderTimeLines(
			"Requests over time",
			fmt.Sprintf("summed per %s bucket, one line per service", humanizeDuration(r.Params.BucketMs)),
			"requests / bucket",
			r.Params, r.RequestsOverTime,
		),
		StatusByService: renderStatusBars(r),
		LatencyOverTime: renderTimeLines(
			"Latency over time",
			fmt.Sprintf("mean handler duration per %s bucket, per service", humanizeDuration(r.Params.BucketMs)),
			"latency (ms)",
			r.Params, r.LatencyOverTime,
		),
	}
}

func renderTimeLines(title, subtitle, yName string, params Params, lines []ServiceSeries) []byte {
	var series []chart.Series
	for i, line := range lines {
		if len(line.Points) == 0 {
			continue
		}
		color := servicePalette[i%len(servicePalette)]
		xs := make([]time.Time, len(line.Points))
		ys := make([]float64, len(line.Points))
		for j, pt := range line.Points {

			xs[j] = time.UnixMilli(pt.TsMs).UTC()
			ys[j] = pt.Value
		}
		series = append(series, chart.TimeSeries{
			Name:    line.Service,
			XValues: xs,
			YValues: ys,
			Style: chart.Style{
				StrokeColor: color,
				StrokeWidth: 2.5,
				DotColor:    color,
				DotWidth:    3,
			},
		})
	}
	if len(series) == 0 {
		return nil
	}

	c := chart.Chart{
		Title:      title,
		TitleStyle: chart.Style{FontSize: 15},
		Width:      chartWidth,
		Height:     chartHeight,
		DPI:        chartDPI,
		Background: chart.Style{Padding: chart.Box{Top: 64, Left: 45, Right: 30, Bottom: 45}},
		XAxis: chart.XAxis{
			Name:           "time (UTC) — " + subtitle,
			ValueFormatter: chart.TimeValueFormatterWithFormat(timeTickFormat(params)),
			Range:          windowRange(params),
		},
		YAxis: chart.YAxis{
			Name:           yName,
			ValueFormatter: chart.FloatValueFormatter,
		},
		Series: series,
	}
	c.Elements = []chart.Renderable{chart.Legend(&c)}

	return renderPNG(c)
}

func renderStatusBars(r Report) []byte {
	var bars []chart.StackedBar
	for _, service := range r.Services {
		counts := r.StatusByService[service]
		var values []chart.Value
		for _, class := range statusClassOrder {
			count := counts[class]
			if count <= 0 {
				continue
			}
			values = append(values, chart.Value{
				Value: count,
				Label: fmt.Sprintf("%s: %s", class, humanizeCount(count)),
				Style: chart.Style{
					FillColor:   classColor[class],
					StrokeColor: drawing.ColorWhite,
					StrokeWidth: 1,
					FontColor:   drawing.ColorWhite,
					FontSize:    10,
				},
			})
		}
		if len(values) == 0 {
			continue
		}
		bars = append(bars, chart.StackedBar{Name: service, Width: 90, Values: values})
	}
	if len(bars) == 0 {
		return nil
	}

	sbc := chart.StackedBarChart{
		Title:      "Status class composition by service",
		TitleStyle: chart.Style{FontSize: 15},
		Width:      chartWidth,
		Height:     chartHeight,
		DPI:        chartDPI,
		Background: chart.Style{Padding: chart.Box{Top: 60, Left: 20, Right: 20, Bottom: 40}},
		BarSpacing: 50,
		Bars:       bars,
	}

	return renderPNG(sbc)
}

type renderable interface {
	Render(rp chart.RendererProvider, w io.Writer) error
}

func renderPNG(c renderable) []byte {
	var buf bytes.Buffer
	if err := c.Render(chart.PNG, &buf); err != nil {
		return nil
	}
	return buf.Bytes()
}

func windowRange(params Params) *chart.ContinuousRange {
	min := float64(params.From().UnixNano())
	max := float64(params.To().UnixNano())
	if max <= min {
		max = min + float64(time.Second)
	}
	return &chart.ContinuousRange{Min: min, Max: max}
}

func timeTickFormat(params Params) string {
	if params.To().Sub(params.From()) > 24*time.Hour {
		return "01/02 15h"
	}
	return "15:04"
}

func humanizeDuration(ms int64) string {
	return time.Duration(ms * int64(time.Millisecond)).String()
}

func humanizeCount(v float64) string {
	return fmt.Sprintf("%.0f", v)
}
