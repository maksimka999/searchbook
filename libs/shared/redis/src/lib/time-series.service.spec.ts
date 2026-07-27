import { Logger } from '@nestjs/common';
import { TimeSeriesService } from './time-series.service';
import type { RedisClient } from './redis.tokens';
import type { MetricLabels } from './ts-keys';

interface FakeTs {
  create: jest.Mock;
  add: jest.Mock;
}

function fakeClient(): {
  client: RedisClient;
  ts: FakeTs;

  emit: (event: string) => void;
} {
  const ts: FakeTs = {
    create: jest.fn().mockResolvedValue('OK'),
    add: jest.fn().mockResolvedValue(1),
  };
  const listeners = new Map<string, () => void>();
  const on = jest.fn((event: string, listener: () => void) => {
    listeners.set(event, listener);
  });

  return {
    client: { ts, on } as unknown as RedisClient,
    ts,
    emit: (event) => listeners.get(event)?.(),
  };
}

const labels: MetricLabels = {
  kind: 'count',
  service: 'service-a',
  route: '/search',
  method: 'GET',
  status: '200',
};

describe('TimeSeriesService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('increment', () => {
    it('creates the series once and adds a sample per call', async () => {
      const { client, ts } = fakeClient();
      const service = new TimeSeriesService(client);

      await service.increment(labels);
      await service.increment(labels);
      await service.increment(labels);

      expect(ts.create).toHaveBeenCalledTimes(1);
      expect(ts.add).toHaveBeenCalledTimes(3);
      expect(ts.add).toHaveBeenCalledWith(
        'ts:count:service-a:/search:GET:200',
        '*',
        1,
      );
    });

    it('creates counters with SUM, so two requests in one millisecond both count', async () => {
      const { client, ts } = fakeClient();

      await new TimeSeriesService(client).increment(labels);

      expect(ts.create).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ DUPLICATE_POLICY: 'SUM', LABELS: labels }),
      );
    });

    it('treats an existing series as success and keeps writing', async () => {
      const { client, ts } = fakeClient();
      ts.create.mockRejectedValue(new Error('TSDB: key already exists'));

      await new TimeSeriesService(client).increment(labels);

      expect(ts.add).toHaveBeenCalledTimes(1);
    });

    it('skips the write when TS.CREATE fails for a real reason', async () => {
      const { client, ts } = fakeClient();
      ts.create.mockRejectedValue(new Error('OOM command not allowed'));

      await new TimeSeriesService(client).increment(labels);

      expect(ts.add).not.toHaveBeenCalled();
    });

    it('never rejects — callers fire it without awaiting', async () => {
      const { client, ts } = fakeClient();
      ts.add.mockRejectedValue(new Error('connection lost'));

      await expect(
        new TimeSeriesService(client).increment(labels),
      ).resolves.toBeUndefined();
    });
  });

  describe('record', () => {
    it('creates latency series with LAST and adds the measured value', async () => {
      const { client, ts } = fakeClient();
      const latencyLabels: MetricLabels = { ...labels, kind: 'latency' };

      await new TimeSeriesService(client).record(latencyLabels, 12.5);

      expect(ts.create).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ DUPLICATE_POLICY: 'LAST' }),
      );
      expect(ts.add).toHaveBeenCalledWith(
        'ts:latency:service-a:/search:GET:200',
        '*',
        12.5,
      );
    });

    it('never rejects', async () => {
      const { client, ts } = fakeClient();
      ts.add.mockRejectedValue(new Error('connection lost'));

      await expect(
        new TimeSeriesService(client).record(labels, 1),
      ).resolves.toBeUndefined();
    });
  });

  describe('after a reconnect', () => {
    it('re-creates the series instead of trusting its own cache', async () => {
      const { client, ts, emit } = fakeClient();
      const service = new TimeSeriesService(client);
      service.onModuleInit();

      await service.increment(labels);
      expect(ts.create).toHaveBeenCalledTimes(1);

      emit('ready');
      await service.increment(labels);

      expect(ts.create).toHaveBeenCalledTimes(2);
      expect(ts.add).toHaveBeenCalledTimes(2);
    });

    it('still creates each key only once between reconnects', async () => {
      const { client, ts } = fakeClient();
      const service = new TimeSeriesService(client);
      service.onModuleInit();

      await service.increment(labels);
      await service.increment(labels);

      expect(ts.create).toHaveBeenCalledTimes(1);
    });
  });
});
