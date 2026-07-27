import { Logger } from '@nestjs/common';
import type { ApiActionEvent } from '@task/messaging';
import type {
  LogDocument,
  LogsRepository,
} from '../repositories/logs.repository';
import { LogsIngestService } from './logs-ingest.service';

const FLUSH_INTERVAL_MS = 2_000;

function event(index: number): ApiActionEvent {
  return {
    eventId: `e${index}`,
    requestId: `r${index}`,
    service: 'service-a',
    type: 'api_action',
    route: '/search',
    method: 'GET',
    status: 200,
    durationMs: 5,
    ts: 1_753_000_000_000 + index,
  };
}

function harness(insertBatch = jest.fn().mockResolvedValue(1)) {
  const service = new LogsIngestService({
    insertBatch,
  } as unknown as LogsRepository);
  return { service, insertBatch };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i += 1) await Promise.resolve();
}

describe('LogsIngestService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('buffers instead of writing per event', () => {
    const { service, insertBatch } = harness();

    service.enqueue(event(1));
    service.enqueue(event(2));

    expect(insertBatch).not.toHaveBeenCalled();
  });

  it('flushes on the timer when the buffer stays small', async () => {
    const { service, insertBatch } = harness();
    service.enqueue(event(1));

    jest.advanceTimersByTime(FLUSH_INTERVAL_MS);
    await settle();

    expect(insertBatch).toHaveBeenCalledTimes(1);
    expect(insertBatch.mock.calls[0][0]).toHaveLength(1);
  });

  it('flushes immediately once the buffer reaches the size threshold', async () => {
    const { service, insertBatch } = harness();

    for (let i = 0; i < 500; i += 1) service.enqueue(event(i));
    await settle();

    expect(insertBatch).toHaveBeenCalledTimes(1);
    expect(insertBatch.mock.calls[0][0]).toHaveLength(500);
  });

  it('stamps a BSON Date the TTL index can act on, keeping the event ts intact', async () => {
    const { service, insertBatch } = harness();
    service.enqueue(event(1));

    jest.advanceTimersByTime(FLUSH_INTERVAL_MS);
    await settle();

    const [written] = insertBatch.mock.calls[0][0] as LogDocument[];

    expect(written.createdAt).toBeInstanceOf(Date);
    expect(written.ts).toBe(event(1).ts);
  });

  it('does not lose or duplicate events enqueued during a flush', async () => {
    let release!: () => void;
    const inFlight = new Promise<number>((resolve) => {
      release = () => resolve(1);
    });
    const insertBatch = jest
      .fn()
      .mockReturnValueOnce(inFlight)
      .mockResolvedValue(1);
    const { service } = harness(insertBatch);

    for (let i = 0; i < 500; i += 1) service.enqueue(event(i));
    await settle();
    expect(insertBatch).toHaveBeenCalledTimes(1);

    service.enqueue(event(999));
    release();
    await settle();

    jest.advanceTimersByTime(FLUSH_INTERVAL_MS);
    await settle();

    const written = insertBatch.mock.calls.flatMap(
      (call) => call[0] as LogDocument[],
    );
    expect(written).toHaveLength(501);
    expect(new Set(written.map((log) => log.eventId)).size).toBe(501);
  });

  it('serializes flushes so writes never interleave', async () => {
    const order: string[] = [];
    const insertBatch = jest.fn(async (batch: LogDocument[]) => {
      order.push(`start:${batch.length}`);
      await Promise.resolve();
      order.push(`end:${batch.length}`);
      return batch.length;
    });
    const { service } = harness(insertBatch as unknown as jest.Mock);

    for (let i = 0; i < 500; i += 1) service.enqueue(event(i));
    service.enqueue(event(1000));
    for (let i = 0; i < 499; i += 1) service.enqueue(event(2000 + i));

    await service.beforeApplicationShutdown();

    expect(order).toEqual(['start:500', 'end:500', 'start:500', 'end:500']);
  });

  it('logs a failed batch instead of propagating it into the event loop', async () => {
    const insertBatch = jest.fn().mockRejectedValue(new Error('mongo down'));
    const { service } = harness(insertBatch);

    for (let i = 0; i < 500; i += 1) service.enqueue(event(i));
    await settle();

    await expect(service.beforeApplicationShutdown()).resolves.toBeUndefined();
    expect(Logger.prototype.error).toHaveBeenCalledWith(
      expect.stringContaining('mongo down'),
    );
  });

  it('drains the partial batch on shutdown', async () => {
    const { service, insertBatch } = harness();
    service.enqueue(event(1));
    service.enqueue(event(2));

    await service.beforeApplicationShutdown();

    expect(insertBatch).toHaveBeenCalledTimes(1);
    expect(insertBatch.mock.calls[0][0]).toHaveLength(2);
  });

  it('is a no-op on shutdown with nothing buffered', async () => {
    const { service, insertBatch } = harness();

    await service.beforeApplicationShutdown();

    expect(insertBatch).not.toHaveBeenCalled();
  });

  it('does not leave a timer armed after a size-triggered flush', async () => {
    const { service, insertBatch } = harness();

    for (let i = 0; i < 500; i += 1) service.enqueue(event(i));
    jest.advanceTimersByTime(FLUSH_INTERVAL_MS * 2);
    await settle();

    expect(insertBatch).toHaveBeenCalledTimes(1);
  });
});
