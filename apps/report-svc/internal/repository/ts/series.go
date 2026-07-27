package ts

import (
	"fmt"
	"strconv"
)

type Point struct {
	TsMs  int64
	Value float64
}

type Series struct {
	Labels map[string]string
	Points []Point
}

func (s Series) Label(name string) string {
	return s.Labels[name]
}

func parseSeries(key string, parts []interface{}) (Series, error) {
	if len(parts) < 2 {
		return Series{}, fmt.Errorf("series %q: expected [labels, …, samples], got %d parts", key, len(parts))
	}

	labels, err := parseLabels(parts[0])
	if err != nil {
		return Series{}, fmt.Errorf("series %q labels: %w", key, err)
	}

	tail := parts[len(parts)-1]
	rawSamples, ok := tail.([]interface{})
	if !ok {
		return Series{}, fmt.Errorf("series %q: samples is %T, want array", key, tail)
	}

	points := make([]Point, 0, len(rawSamples))
	for _, raw := range rawSamples {
		pair, ok := raw.([]interface{})
		if !ok || len(pair) != 2 {
			return Series{}, fmt.Errorf("series %q: malformed sample %v", key, raw)
		}
		ts, err := asInt64(pair[0])
		if err != nil {
			return Series{}, fmt.Errorf("series %q sample timestamp: %w", key, err)
		}
		value, err := asFloat(pair[1])
		if err != nil {
			return Series{}, fmt.Errorf("series %q sample value: %w", key, err)
		}
		points = append(points, Point{TsMs: ts, Value: value})
	}

	return Series{Labels: labels, Points: points}, nil
}

func parseLabels(raw interface{}) (map[string]string, error) {
	switch typed := raw.(type) {
	case []interface{}:
		labels := make(map[string]string, len(typed))
		for _, item := range typed {
			pair, ok := item.([]interface{})
			if !ok || len(pair) != 2 {
				return nil, fmt.Errorf("malformed label pair %v", item)
			}
			labels[asString(pair[0])] = asString(pair[1])
		}
		return labels, nil
	case map[interface{}]interface{}:
		labels := make(map[string]string, len(typed))
		for name, value := range typed {
			labels[asString(name)] = asString(value)
		}
		return labels, nil
	case map[string]interface{}:
		labels := make(map[string]string, len(typed))
		for name, value := range typed {
			labels[name] = asString(value)
		}
		return labels, nil
	default:
		return nil, fmt.Errorf("labels is %T, want array or map", raw)
	}
}

func asString(v interface{}) string {
	switch t := v.(type) {
	case string:
		return t
	case []byte:
		return string(t)
	default:
		return fmt.Sprintf("%v", t)
	}
}

func asInt64(v interface{}) (int64, error) {
	switch t := v.(type) {
	case int64:
		return t, nil
	case int:
		return int64(t), nil
	case float64:
		return int64(t), nil
	case string:
		return strconv.ParseInt(t, 10, 64)
	case []byte:
		return strconv.ParseInt(string(t), 10, 64)
	default:
		return 0, fmt.Errorf("cannot read int64 from %T", v)
	}
}

func asFloat(v interface{}) (float64, error) {
	switch t := v.(type) {
	case float64:
		return t, nil
	case int64:
		return float64(t), nil
	case int:
		return float64(t), nil
	case string:
		return strconv.ParseFloat(t, 64)
	case []byte:
		return strconv.ParseFloat(string(t), 64)
	default:
		return 0, fmt.Errorf("cannot read float from %T", v)
	}
}
