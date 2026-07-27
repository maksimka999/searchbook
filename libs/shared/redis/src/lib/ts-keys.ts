export type MetricKind = 'count' | 'latency';

export interface MetricLabels {
  kind: MetricKind;
  service: string;

  route: string;
  method: string;

  status: string;
}

function segment(value: string): string {
  return value.replace(/:/g, '_');
}

export function metricKey(labels: MetricLabels): string {
  return [
    'ts',
    labels.kind,
    segment(labels.service),
    segment(labels.route),
    segment(labels.method),
    segment(labels.status),
  ].join(':');
}

export function metricLabelSet(labels: MetricLabels): Record<string, string> {
  return { ...labels };
}
