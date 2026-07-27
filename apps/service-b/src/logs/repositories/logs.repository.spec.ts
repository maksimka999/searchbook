import { ObjectId } from 'mongodb';
import type { MongoService } from '@task/mongo';
import { LogsRepository } from './logs.repository';

interface Recorder {
  repository: LogsRepository;
  find: jest.Mock;
  sort: jest.Mock;
  limit: jest.Mock;
  aggregate: jest.Mock;
  insertMany: jest.Mock;
}

function repository(rows: unknown[] = []): Recorder {
  const limit = jest
    .fn()
    .mockReturnValue({ toArray: () => Promise.resolve(rows) });
  const sort = jest.fn().mockReturnValue({ limit });
  const find = jest.fn().mockReturnValue({ sort });
  const aggregate = jest
    .fn()
    .mockReturnValue({ toArray: () => Promise.resolve([]) });
  const insertMany = jest
    .fn()
    .mockResolvedValue({ insertedCount: rows.length });
  const collection = { find, aggregate, insertMany };
  const mongo = { getCollection: () => collection } as unknown as MongoService;

  return {
    repository: new LogsRepository(mongo),
    find,
    sort,
    limit,
    aggregate,
    insertMany,
  };
}

describe('LogsRepository.query', () => {
  it('sorts newest first with _id breaking ts ties', async () => {
    const { repository: logs, sort } = repository();

    await logs.query({ limit: 20 });

    expect(sort).toHaveBeenCalledWith({ ts: -1, _id: -1 });
  });

  it('queries everything when no filter is given', async () => {
    const { repository: logs, find } = repository();

    await logs.query({ limit: 20 });

    expect(find).toHaveBeenCalledWith({}, undefined);
  });

  it.each([
    ['type', { type: 'error' as const }, { type: 'error' }],
    ['service', { service: 'service-a' }, { service: 'service-a' }],
    ['status', { status: 500 }, { status: 500 }],
  ])('filters by %s', async (_case, params, expected) => {
    const { repository: logs, find } = repository();

    await logs.query({ ...params, limit: 20 });

    expect(find).toHaveBeenCalledWith(expected, undefined);
  });

  it('translates the ISO window into a numeric ts range', async () => {
    const { repository: logs, find } = repository();

    await logs.query({
      from: '2026-07-24T00:00:00.000Z',
      to: '2026-07-25T00:00:00.000Z',
      limit: 20,
    });

    expect(find).toHaveBeenCalledWith(
      {
        ts: {
          $gte: Date.parse('2026-07-24T00:00:00.000Z'),
          $lte: Date.parse('2026-07-25T00:00:00.000Z'),
        },
      },
      undefined,
    );
  });

  it('accepts a half-open window', async () => {
    const { repository: logs, find } = repository();

    await logs.query({ from: '2026-07-24T00:00:00.000Z', limit: 20 });

    expect(find).toHaveBeenCalledWith(
      { ts: { $gte: Date.parse('2026-07-24T00:00:00.000Z') } },
      undefined,
    );
  });

  it('ignores an unparseable date rather than filtering on NaN', async () => {
    const { repository: logs, find } = repository();

    await logs.query({ from: 'yesterday', limit: 20 });

    expect(find).toHaveBeenCalledWith({}, undefined);
  });

  it('combines every filter into one query', async () => {
    const { repository: logs, find } = repository();

    await logs.query({
      type: 'error',
      service: 'service-b',
      status: 503,
      from: '2026-07-24T00:00:00.000Z',
      limit: 20,
    });

    expect(find).toHaveBeenCalledWith(
      {
        type: 'error',
        service: 'service-b',
        status: 503,
        ts: { $gte: Date.parse('2026-07-24T00:00:00.000Z') },
      },
      undefined,
    );
  });

  it('applies the keyset predicate from a cursor', async () => {
    const { repository: logs, find } = repository();
    const boundary = new ObjectId();
    const cursor = Buffer.from(
      JSON.stringify([1_753_000_000_000, { $oid: boundary.toHexString() }]),
      'utf8',
    ).toString('base64url');

    await logs.query({ type: 'error', limit: 20, cursor });

    expect(find).toHaveBeenCalledWith(
      {
        $and: [
          { type: 'error' },
          {
            $or: [
              { ts: { $lt: 1_753_000_000_000 } },
              { ts: 1_753_000_000_000, _id: { $lt: boundary } },
            ],
          },
        ],
      },
      undefined,
    );
  });
});

describe('LogsRepository.stats', () => {
  it('groups by service and type, rounding the mean latency', async () => {
    const { repository: logs, aggregate } = repository();

    await logs.stats({});

    const pipeline = aggregate.mock.calls[0][0];
    expect(pipeline[0]).toEqual({
      $group: {
        _id: { service: '$service', type: '$type' },
        count: { $sum: 1 },
        avgDurationMs: { $avg: '$durationMs' },
      },
    });
  });

  it('matches the window before grouping so the index can prune it', async () => {
    const { repository: logs, aggregate } = repository();

    await logs.stats({ fromMs: 1_000, toMs: 2_000 });

    const pipeline = aggregate.mock.calls[0][0];

    expect(pipeline[0]).toEqual({
      $match: { ts: { $gte: 1_000, $lte: 2_000 } },
    });
    expect(pipeline[1]).toHaveProperty('$group');
  });

  it('omits the $match stage entirely when no window is given', async () => {
    const { repository: logs, aggregate } = repository();

    await logs.stats({});

    expect(aggregate.mock.calls[0][0][0]).not.toHaveProperty('$match');
  });
});

describe('LogsRepository.insertBatch', () => {
  it('inserts unordered so one bad document does not abort the flush', async () => {
    const { repository: logs, insertMany } = repository();

    await logs.insertBatch([]);
    expect(insertMany).toHaveBeenCalledWith([], { ordered: false });
  });
});
