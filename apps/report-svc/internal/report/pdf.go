package report

import (
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/johnfercher/maroto/v2"
	"github.com/johnfercher/maroto/v2/pkg/components/image"
	"github.com/johnfercher/maroto/v2/pkg/components/text"
	"github.com/johnfercher/maroto/v2/pkg/config"
	"github.com/johnfercher/maroto/v2/pkg/consts/align"
	"github.com/johnfercher/maroto/v2/pkg/consts/extension"
	"github.com/johnfercher/maroto/v2/pkg/consts/fontstyle"
	"github.com/johnfercher/maroto/v2/pkg/core"
	"github.com/johnfercher/maroto/v2/pkg/props"
)

var (
	colorInk      = &props.Color{Red: 33, Green: 37, Blue: 41}
	colorMuted    = &props.Color{Red: 108, Green: 117, Blue: 125}
	colorHeaderBg = &props.Color{Red: 33, Green: 37, Blue: 41}
	colorHeaderFg = &props.Color{Red: 255, Green: 255, Blue: 255}
	colorZebra    = &props.Color{Red: 244, Green: 246, Blue: 248}
)

func RenderPDF(r Report, charts Charts) ([]byte, error) {
	cfg := config.NewBuilder().
		WithPageNumber(props.PageNumber{Pattern: "{current} / {total}", Place: props.Bottom, Size: 9, Color: colorMuted}).
		WithLeftMargin(15).
		WithRightMargin(15).
		WithTopMargin(15).
		Build()

	m := maroto.New(cfg)

	addHeader(m, r)
	addKPIs(m, r)
	addChartSection(m, "1 · Requests over time", charts.RequestsOverTime)
	addChartSection(m, "2 · Status class composition by service", charts.StatusByService)
	addChartSection(m, "3 · Latency over time", charts.LatencyOverTime)
	addRouteTable(m, r)

	doc, err := m.Generate()
	if err != nil {
		return nil, fmt.Errorf("render pdf: %w", err)
	}
	return doc.GetBytes(), nil
}

func addHeader(m core.Maroto, r Report) {

	period := fmt.Sprintf("%s  –  %s  UTC",
		r.Params.From().Format("2006-01-02 15:04"),
		r.Params.To().Format("2006-01-02 15:04"),
	)
	subtitle := fmt.Sprintf("window %s · bucket %s · generated %s",
		period, humanizeDuration(r.Params.BucketMs), time.Now().UTC().Format("2006-01-02 15:04:05 UTC"))

	m.AddRows(
		text.NewRow(9, "API Telemetry Report", props.Text{Style: fontstyle.Bold, Size: 18, Color: colorInk}),
		text.NewRow(5, subtitle, props.Text{Size: 9, Color: colorMuted}),
	)
	if len(r.Services) > 0 {
		m.AddRows(text.NewRow(5, "services: "+strings.Join(r.Services, ", "), props.Text{Size: 9, Color: colorMuted}))
	}
	m.AddRows(text.NewRow(4, "", props.Text{}))
}

func addKPIs(m core.Maroto, r Report) {
	labels := []string{"Total requests", "Errors (4xx/5xx)", "Error rate", "Services"}
	values := []string{
		commaInt(r.TotalRequests),
		commaInt(r.TotalErrors),
		fmt.Sprintf("%.2f%%", r.ErrorRate*100),
		strconv.Itoa(len(r.Services)),
	}

	labelCols := make([]core.Col, len(labels))
	valueCols := make([]core.Col, len(values))
	for i := range labels {
		labelCols[i] = text.NewCol(3, labels[i], props.Text{Size: 9, Color: colorMuted, Align: align.Center})
		valueCols[i] = text.NewCol(3, values[i], props.Text{Size: 16, Style: fontstyle.Bold, Color: colorInk, Align: align.Center})
	}
	m.AddRow(5, labelCols...)
	m.AddRow(9, valueCols...)
	m.AddRows(text.NewRow(6, "", props.Text{}))
}

func addChartSection(m core.Maroto, title string, png []byte) {
	m.AddRows(text.NewRow(7, title, props.Text{Style: fontstyle.Bold, Size: 12, Color: colorInk, Top: 1}))
	if len(png) == 0 {
		m.AddRows(text.NewRow(7, "No data for this figure in the selected window.",
			props.Text{Style: fontstyle.Italic, Size: 9, Color: colorMuted}))
		return
	}

	m.AddRows(image.NewFromBytesRow(72, png, extension.Png,
		props.Rect{Percent: 100, Center: true, JustReferenceWidth: true}))
	m.AddRows(text.NewRow(4, "", props.Text{}))
}

func addRouteTable(m core.Maroto, r Report) {
	m.AddRows(text.NewRow(8, "Per-route summary", props.Text{Style: fontstyle.Bold, Size: 12, Color: colorInk, Top: 1}))

	header := func(size int, label string, a align.Type) core.Col {
		return text.NewCol(size, label, props.Text{Style: fontstyle.Bold, Size: 8, Color: colorHeaderFg, Align: a, Top: 1.5})
	}
	m.AddRow(7,
		header(2, "Service", align.Left),
		header(4, "Route", align.Left),
		header(1, "Method", align.Center),
		header(2, "Requests", align.Right),
		header(1, "Errors", align.Right),
		header(1, "Avg ms", align.Right),
		header(1, "Max ms", align.Right),
	).WithStyle(&props.Cell{BackgroundColor: colorHeaderBg})

	if len(r.Routes) == 0 {
		m.AddRows(text.NewRow(7, "No routes recorded in the selected window.",
			props.Text{Style: fontstyle.Italic, Size: 9, Color: colorMuted}))
		return
	}

	for i, route := range r.Routes {
		cell := func(size int, value string, a align.Type) core.Col {
			return text.NewCol(size, value, props.Text{Size: 8, Color: colorInk, Align: a, Top: 1.5})
		}
		dataRow := m.AddRow(6,
			cell(2, route.Service, align.Left),
			cell(4, route.Route, align.Left),
			cell(1, route.Method, align.Center),
			cell(2, commaInt(route.Requests), align.Right),
			cell(1, commaInt(route.Errors), align.Right),
			cell(1, fmt.Sprintf("%.1f", route.AvgMs), align.Right),
			cell(1, fmt.Sprintf("%.1f", route.MaxMs), align.Right),
		)
		if i%2 == 1 {
			dataRow.WithStyle(&props.Cell{BackgroundColor: colorZebra})
		}
	}
}

func commaInt(v float64) string {
	n := int64(v + 0.5)
	sign := ""
	if n < 0 {
		sign, n = "-", -n
	}
	digits := strconv.FormatInt(n, 10)
	var out strings.Builder
	for i, d := range digits {
		if i > 0 && (len(digits)-i)%3 == 0 {
			out.WriteByte(',')
		}
		out.WriteRune(d)
	}
	return sign + out.String()
}
