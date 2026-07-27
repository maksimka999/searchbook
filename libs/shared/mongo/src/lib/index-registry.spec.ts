import { Logger } from '@nestjs/common';
import { IndexInitService, IndexRegistry } from './index-registry';
import type { MongoService } from './mongo.service';

function fakeMongo(createIndex: jest.Mock): {
  mongo: MongoService;
  getCollection: jest.Mock;
} {
  const getCollection = jest.fn().mockReturnValue({ createIndex });
  return { mongo: { getCollection } as unknown as MongoService, getCollection };
}

describe('IndexRegistry', () => {
  it('accumulates declarations from every feature module', () => {
    const registry = new IndexRegistry();

    registry.declare({ collection: 'books', spec: { year: -1 } });
    registry.declare(
      { collection: 'books', spec: { languages: 1 } },
      { collection: 'logs', spec: { ts: -1 } },
    );

    expect(registry.all()).toHaveLength(3);
  });

  it('starts empty', () => {
    expect(new IndexRegistry().all()).toEqual([]);
  });
});

describe('IndexInitService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('creates every declared index on bootstrap', async () => {
    const createIndex = jest.fn().mockResolvedValue('year_-1');
    const { mongo, getCollection } = fakeMongo(createIndex);
    const registry = new IndexRegistry();
    registry.declare(
      { collection: 'books', spec: { year: -1, _id: 1 } },
      {
        collection: 'logs',
        spec: { ts: -1 },
        options: { expireAfterSeconds: 604800 },
      },
    );

    await new IndexInitService(registry, mongo).onApplicationBootstrap();

    expect(getCollection).toHaveBeenCalledWith('books');
    expect(getCollection).toHaveBeenCalledWith('logs');
    expect(createIndex).toHaveBeenNthCalledWith(
      1,
      { year: -1, _id: 1 },
      undefined,
    );
    expect(createIndex).toHaveBeenNthCalledWith(
      2,
      { ts: -1 },
      { expireAfterSeconds: 604800 },
    );
  });

  it('does nothing when no module declared an index', async () => {
    const createIndex = jest.fn();
    const { mongo } = fakeMongo(createIndex);

    await new IndexInitService(
      new IndexRegistry(),
      mongo,
    ).onApplicationBootstrap();

    expect(createIndex).not.toHaveBeenCalled();
  });

  it('warns and continues past an index conflict', async () => {
    const createIndex = jest
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error('Index already exists with a different name'), {
          code: 85,
        }),
      )
      .mockResolvedValue('ts_-1');
    const { mongo } = fakeMongo(createIndex);
    const registry = new IndexRegistry();
    registry.declare(
      { collection: 'books', spec: { year: -1 } },
      { collection: 'logs', spec: { ts: -1 } },
    );

    await expect(
      new IndexInitService(registry, mongo).onApplicationBootstrap(),
    ).resolves.toBeUndefined();

    expect(createIndex).toHaveBeenCalledTimes(2);
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      expect.stringContaining('conflicts'),
    );
  });

  it('fails startup on an error that is not a conflict', async () => {
    const createIndex = jest
      .fn()
      .mockRejectedValue(
        Object.assign(new Error('not authorized'), { code: 13 }),
      );
    const { mongo } = fakeMongo(createIndex);
    const registry = new IndexRegistry();
    registry.declare({ collection: 'books', spec: { year: -1 } });

    await expect(
      new IndexInitService(registry, mongo).onApplicationBootstrap(),
    ).rejects.toThrow('not authorized');
  });
});
