import {
  BadRequestException,
  ConflictException,
  GoneException,
  NotFoundException,
} from '@nestjs/common';
import { ObjectId } from 'mongodb';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JobsRepository } from '../repositories/jobs.repository';
import { JobsService } from './jobs.service';

function service(repo: Partial<JobsRepository>): JobsService {
  return new JobsService(repo as JobsRepository);
}

describe('JobsService.start', () => {
  it('returns the id of the job that claimed the slot', async () => {
    const id = new ObjectId();
    const jobs = service({ create: jest.fn().mockResolvedValue(id) });

    await expect(jobs.start('fetch', {})).resolves.toBe(id);
  });

  it('answers 409 when the exclusive slot is already taken', async () => {
    const jobs = service({ create: jest.fn().mockResolvedValue(null) });

    await expect(jobs.start('upload', {})).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('records the file path and format when they are given', async () => {
    const create = jest.fn().mockResolvedValue(new ObjectId());
    await service({ create }).start('fetch', {
      filePath: '/data/ingest/dataset.ndjson',
      format: 'ndjson',
    });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'fetch',
        status: 'running',
        filePath: '/data/ingest/dataset.ndjson',
        format: 'ndjson',
      }),
    );
  });

  it('omits absent optional fields instead of writing undefined', async () => {
    const create = jest.fn().mockResolvedValue(new ObjectId());
    await service({ create }).start('import', {});

    const document = create.mock.calls[0][0];
    expect(document).not.toHaveProperty('filePath');
    expect(document).not.toHaveProperty('format');
  });
});

describe('JobsService.assertIdle', () => {
  it('refuses early when a job is already running', async () => {
    const jobs = service({ countRunning: jest.fn().mockResolvedValue(1) });

    await expect(jobs.assertIdle()).rejects.toBeInstanceOf(ConflictException);
  });

  it('passes when nothing is running', async () => {
    const jobs = service({ countRunning: jest.fn().mockResolvedValue(0) });

    await expect(jobs.assertIdle()).resolves.toBeUndefined();
  });
});

describe('JobsService.findById', () => {
  const document = {
    _id: new ObjectId(),
    type: 'fetch' as const,
    status: 'done' as const,
    progress: { recordsWritten: 10 },
    filePath: '/data/ingest/dataset-66a1.ndjson',
    active: 'ingest' as const,
    startedAt: new Date('2026-07-25T10:00:00.000Z'),
  };

  it('exposes the file name only, never the container path', async () => {
    const jobs = service({ findById: jest.fn().mockResolvedValue(document) });

    const job = await jobs.findById(document._id.toHexString());

    expect(job.filePath).toBe('dataset-66a1.ndjson');
  });

  it('does not leak the internal concurrency slot', async () => {
    const jobs = service({ findById: jest.fn().mockResolvedValue(document) });

    expect(await jobs.findById(document._id.toHexString())).not.toHaveProperty(
      'active',
    );
  });
});

describe('JobsService.datasetPathOf', () => {
  const id = new ObjectId();
  const hex = id.toHexString();

  let dir: string;

  const fetched = (filePath: string) => ({
    _id: id,
    type: 'fetch' as const,
    status: 'done' as const,
    progress: {},
    filePath,
    active: 'ingest' as const,
    startedAt: new Date('2026-07-25T10:00:00.000Z'),
  });

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'jobs-service-'));
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('returns the absolute path when the dataset is still on disk', async () => {
    const filePath = join(dir, 'dataset-present.ndjson');
    await writeFile(filePath, '{}\n');
    const jobs = service({
      findById: jest.fn().mockResolvedValue(fetched(filePath)),
    });

    await expect(jobs.datasetPathOf(hex)).resolves.toBe(filePath);
  });

  it('answers 410 once retention has pruned the file', async () => {
    const jobs = service({
      findById: jest
        .fn()
        .mockResolvedValue(fetched(join(dir, 'dataset-pruned.ndjson'))),
    });

    await expect(jobs.datasetPathOf(hex)).rejects.toBeInstanceOf(GoneException);
  });

  it('names the file in the 410 so the caller knows what went missing', async () => {
    const jobs = service({
      findById: jest
        .fn()
        .mockResolvedValue(fetched(join(dir, 'dataset-pruned.ndjson'))),
    });

    await expect(jobs.datasetPathOf(hex)).rejects.toThrow(
      /dataset-pruned\.ndjson/,
    );
  });

  it('leaks no directory structure in that message', async () => {
    const jobs = service({
      findById: jest
        .fn()
        .mockResolvedValue(fetched(join(dir, 'dataset-pruned.ndjson'))),
    });

    await expect(jobs.datasetPathOf(hex)).rejects.not.toThrow(new RegExp(dir));
  });

  it('404s an unknown job', async () => {
    const jobs = service({ findById: jest.fn().mockResolvedValue(null) });

    await expect(jobs.datasetPathOf(hex)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('refuses a job that is not a completed fetch', async () => {
    const jobs = service({
      findById: jest
        .fn()
        .mockResolvedValue({ ...fetched('/x.ndjson'), status: 'running' }),
    });

    await expect(jobs.datasetPathOf(hex)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
