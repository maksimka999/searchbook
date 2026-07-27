import { metricKey, metricLabelSet, type MetricLabels } from './ts-keys';

const labels: MetricLabels = {
  kind: 'count',
  service: 'service-a',
  route: '/search',
  method: 'GET',
  status: '200',
};

describe('metricKey', () => {
  it('builds a readable, fully-qualified series key', () => {
    expect(metricKey(labels)).toBe('ts:count:service-a:/search:GET:200');
  });

  it('escapes colons inside a segment so the key stays parseable', () => {
    expect(metricKey({ ...labels, route: '/ingest/jobs/:id' })).toBe(
      'ts:count:service-a:/ingest/jobs/_id:GET:200',
    );
  });

  it('distinguishes the two kinds for the same endpoint', () => {
    expect(metricKey({ ...labels, kind: 'latency' })).not.toBe(
      metricKey(labels),
    );
  });
});

describe('metricLabelSet', () => {
  it('stores every label verbatim — the report service groups by them', () => {
    expect(metricLabelSet(labels)).toEqual({
      kind: 'count',
      service: 'service-a',
      route: '/search',
      method: 'GET',
      status: '200',
    });
  });

  it('returns a copy, so a caller cannot mutate the source labels', () => {
    const source: MetricLabels = { ...labels };
    const produced = metricLabelSet(source);
    produced['service'] = 'tampered';

    expect(source.service).toBe('service-a');
  });
});
