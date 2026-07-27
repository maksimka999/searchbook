import { Logger } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import type { BulkUpsertResult } from '@task/mongo';
import type { ParserRegistry } from '../parsers/parser.registry';
import type {
  BooksRepository,
  BookDocument,
} from '../repositories/books.repository';
import type {
  DeadLettersRepository,
  DeadLetterDocument,
} from '../repositories/dead-letters.repository';
import { IngestProcessorService } from './ingest-processor.service';
import type { JobsService } from './jobs.service';

jest.mock('node:fs/promises', () => ({
  unlink: jest.fn().mockResolvedValue(undefined),
}));
const { unlink } = jest.requireMock<{ unlink: jest.Mock }>('node:fs/promises');

const ok: BulkUpsertResult = {
  matched: 0,
  modified: 0,
  upserted: 0,
  errors: [],
};

function validRecord(index: number): Record<string, unknown> {
  return {
    key: `/works/OL${index}W`,
    title: `Book ${index}`,
    year: 2000 + index,
  };
}

function harness(
  records: unknown[],
  upsert: jest.Mock = jest.fn().mockResolvedValue(ok),
) {
  const parsers = {
    forFile: jest.fn().mockReturnValue({
      parse: async function* () {
        yield* records;
      },
    }),
  } as unknown as ParserRegistry;

  const deadLetters: DeadLetterDocument[] = [];
  const record = jest.fn(async (entries: readonly DeadLetterDocument[]) => {
    deadLetters.push(...entries);
  });

  const jobs = {
    reportProgress: jest.fn().mockResolvedValue(undefined),
    complete: jest.fn().mockResolvedValue(undefined),
    fail: jest.fn().mockResolvedValue(undefined),
  };

  const service = new IngestProcessorService(
    parsers,
    { upsertBatch: upsert } as unknown as BooksRepository,
    { record } as unknown as DeadLettersRepository,
    jobs as unknown as JobsService,
  );

  return { service, upsert, jobs, deadLetters, record };
}

const jobId = new ObjectId();

describe('IngestProcessorService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    unlink.mockClear();
  });

  afterEach(() => jest.restoreAllMocks());

  it('normalizes every record and completes the job with its tally', async () => {
    const { service, upsert, jobs } = harness([validRecord(1), validRecord(2)]);
    upsert.mockResolvedValue({ ...ok, upserted: 2 });

    await service.run(jobId, '/data/set.ndjson', { deleteAfter: false });

    expect(upsert).toHaveBeenCalledTimes(1);
    expect(jobs.complete).toHaveBeenCalledWith(jobId, {
      processed: 2,
      inserted: 2,
      updated: 0,
      unchanged: 0,
      failed: 0,
    });
    expect(jobs.fail).not.toHaveBeenCalled();
  });

  it('reports a re-import of identical data as unchanged, not as lost', async () => {
    const { service, upsert, jobs } = harness([validRecord(1), validRecord(2)]);
    upsert.mockResolvedValue({ ...ok, matched: 2, modified: 0, upserted: 0 });

    await service.run(jobId, '/data/set.ndjson', { deleteAfter: false });

    expect(jobs.complete).toHaveBeenCalledWith(jobId, {
      processed: 2,
      inserted: 0,
      updated: 0,
      unchanged: 2,
      failed: 0,
    });
  });

  it('separates documents that actually changed from ones that did not', async () => {
    const { service, upsert, jobs } = harness([
      validRecord(1),
      validRecord(2),
      validRecord(3),
    ]);
    upsert.mockResolvedValue({ ...ok, matched: 2, modified: 1, upserted: 1 });

    await service.run(jobId, '/data/set.ndjson', { deleteAfter: false });

    expect(jobs.complete).toHaveBeenCalledWith(jobId, {
      processed: 3,
      inserted: 1,
      updated: 1,
      unchanged: 1,
      failed: 0,
    });
  });

  it('batches the write instead of inserting record by record', async () => {
    const records = Array.from({ length: 2_500 }, (_, i) => validRecord(i));
    const { service, upsert } = harness(records);

    await service.run(jobId, '/data/set.ndjson', { deleteAfter: false });

    expect(upsert).toHaveBeenCalledTimes(3);
    expect(upsert.mock.calls[0][0]).toHaveLength(1_000);
    expect(upsert.mock.calls[2][0]).toHaveLength(500);
  });

  it('dead-letters an unparseable record and keeps importing', async () => {
    const { service, upsert, jobs, deadLetters } = harness([
      validRecord(1),
      'a line of garbage',
      { key: 'no-title' },
      validRecord(2),
    ]);

    await service.run(jobId, '/data/set.ndjson', { deleteAfter: false });

    expect(upsert.mock.calls[0][0].map((b: BookDocument) => b.key)).toEqual([
      '/works/OL1W',
      '/works/OL2W',
    ]);
    expect(deadLetters).toHaveLength(2);
    expect(deadLetters[0]).toMatchObject({
      jobId: jobId.toHexString(),
      raw: 'a line of garbage',
    });
    expect(jobs.complete).toHaveBeenCalledWith(jobId, {
      processed: 4,
      inserted: 0,
      updated: 0,
      unchanged: 0,
      failed: 2,
    });
  });

  it('dead-letters the documents MongoDB rejected and counts the rest as written', async () => {
    const upsert = jest.fn().mockResolvedValue({
      matched: 1,
      modified: 1,
      upserted: 1,
      errors: [{ index: 1, message: 'document too large' }],
    });
    const { service, jobs, deadLetters } = harness(
      [validRecord(1), validRecord(2), validRecord(3)],
      upsert,
    );

    await service.run(jobId, '/data/set.ndjson', { deleteAfter: false });

    expect(deadLetters).toHaveLength(1);
    expect(deadLetters[0]).toMatchObject({
      error: 'document too large',
      raw: expect.objectContaining({ key: '/works/OL2W' }),
    });
    expect(jobs.complete).toHaveBeenCalledWith(jobId, {
      processed: 3,
      inserted: 1,
      updated: 1,
      unchanged: 0,
      failed: 1,
    });
  });

  it('marks the job failed but keeps what was already written', async () => {
    const upsert = jest.fn().mockRejectedValue(new Error('connection reset'));
    const { service, jobs } = harness([validRecord(1)], upsert);

    await service.run(jobId, '/data/set.ndjson', { deleteAfter: false });

    expect(jobs.fail).toHaveBeenCalledWith(jobId, expect.any(Error), {
      processed: 1,
      inserted: 0,
      updated: 0,
      unchanged: 0,
      failed: 0,
    });
    expect(jobs.complete).not.toHaveBeenCalled();
  });

  it('flushes buffered dead letters even when the run aborts', async () => {
    const upsert = jest.fn().mockRejectedValue(new Error('connection reset'));
    const { service, deadLetters } = harness(
      ['garbage', validRecord(1)],
      upsert,
    );

    await service.run(jobId, '/data/set.ndjson', { deleteAfter: false });

    expect(deadLetters).toHaveLength(1);
  });

  it('reports progress periodically for a long import', async () => {
    const records = Array.from({ length: 6_000 }, (_, i) => validRecord(i));
    const { service, jobs } = harness(records);

    await service.run(jobId, '/data/set.ndjson', { deleteAfter: false });

    expect(jobs.reportProgress).toHaveBeenCalled();
  });

  it('deletes an uploaded file once it is consumed', async () => {
    const { service } = harness([validRecord(1)]);

    await service.run(jobId, '/data/upload.ndjson', { deleteAfter: true });

    expect(unlink).toHaveBeenCalledWith('/data/upload.ndjson');
  });

  it('deletes the upload even when the run failed', async () => {
    const upsert = jest.fn().mockRejectedValue(new Error('boom'));
    const { service } = harness([validRecord(1)], upsert);

    await service.run(jobId, '/data/upload.ndjson', { deleteAfter: true });

    expect(unlink).toHaveBeenCalledWith('/data/upload.ndjson');
  });

  it('keeps a fetched dataset file', async () => {
    const { service } = harness([validRecord(1)]);

    await service.run(jobId, '/data/dataset.ndjson', { deleteAfter: false });

    expect(unlink).not.toHaveBeenCalled();
  });

  it('completes cleanly on an empty file', async () => {
    const { service, upsert, jobs } = harness([]);

    await service.run(jobId, '/data/empty.ndjson', { deleteAfter: false });

    expect(upsert).not.toHaveBeenCalled();
    expect(jobs.complete).toHaveBeenCalledWith(jobId, {
      processed: 0,
      inserted: 0,
      updated: 0,
      unchanged: 0,
      failed: 0,
    });
  });
});
