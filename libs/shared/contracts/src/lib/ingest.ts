export type IngestJobType = 'fetch' | 'upload' | 'import';

export type IngestJobStatus = 'running' | 'done' | 'failed';

export type DatasetFormat = 'ndjson' | 'xlsx';

export interface IngestJobProgress {
  pagesFetched?: number;

  recordsWritten?: number;

  processed?: number;

  inserted?: number;
  updated?: number;

  unchanged?: number;

  failed?: number;
}

export interface IngestJob {
  id: string;
  type: IngestJobType;
  status: IngestJobStatus;
  progress: IngestJobProgress;

  filePath?: string;
  format?: DatasetFormat;

  error?: string;
  startedAt: Date;
  finishedAt?: Date;
}

export interface IngestDeadLetter {
  jobId: string;
  raw: unknown;
  error: string;
  ts: Date;
}
