package ts

import "testing"

func TestParseSeriesRESP2(t *testing.T) {
	parts := []interface{}{
		[]interface{}{
			[]interface{}{"kind", "count"},
			[]interface{}{"service", "service-a"},
			[]interface{}{"status", "200"},
		},
		[]interface{}{
			[]interface{}{int64(1000), "3"},
			[]interface{}{int64(2000), "5.5"},
		},
	}

	s, err := parseSeries("ts:count:service-a:/x:GET:200", parts)
	if err != nil {
		t.Fatalf("parseSeries: %v", err)
	}
	if s.Label("service") != "service-a" || s.Label("status") != "200" {
		t.Fatalf("labels wrong: %v", s.Labels)
	}
	if len(s.Points) != 2 || s.Points[0] != (Point{1000, 3}) || s.Points[1] != (Point{2000, 5.5}) {
		t.Fatalf("points wrong: %v", s.Points)
	}
}

func TestParseSeriesRESP3(t *testing.T) {
	parts := []interface{}{
		map[interface{}]interface{}{
			"kind":    "latency",
			"service": "service-b",
		},
		[]interface{}{"aggregators", "avg"},
		[]interface{}{
			[]interface{}{int64(1000), float64(12.5)},
		},
	}

	s, err := parseSeries("ts:latency:service-b:/y:GET:200", parts)
	if err != nil {
		t.Fatalf("parseSeries: %v", err)
	}
	if s.Label("service") != "service-b" || s.Label("kind") != "latency" {
		t.Fatalf("labels wrong: %v", s.Labels)
	}
	if len(s.Points) != 1 || s.Points[0] != (Point{1000, 12.5}) {
		t.Fatalf("points wrong: %v", s.Points)
	}
}

func TestParseSeriesRejectsGarbage(t *testing.T) {
	if _, err := parseSeries("k", []interface{}{"only-one"}); err == nil {
		t.Fatal("expected error for too few parts")
	}
}
