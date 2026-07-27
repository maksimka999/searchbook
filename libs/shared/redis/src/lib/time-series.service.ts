import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { TIME_SERIES_DUPLICATE_POLICIES } from 'redis';
import { REDIS_CLIENT, type RedisClient } from './redis.tokens';
import { metricKey, metricLabelSet, type MetricLabels } from './ts-keys';

const DEFAULT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class TimeSeriesService implements OnModuleInit {
  private readonly logger = new Logger(TimeSeriesService.name);

  private readonly created = new Set<string>();

  constructor(@Inject(REDIS_CLIENT) private readonly client: RedisClient) {}

  onModuleInit(): void {
    this.client.on('ready', () => this.created.clear());
  }

  async increment(labels: MetricLabels): Promise<void> {
    try {
      const key = metricKey(labels);
      if (
        !(await this.ensureSeries(
          key,
          labels,
          TIME_SERIES_DUPLICATE_POLICIES.SUM,
        ))
      )
        return;
      await this.client.ts.add(key, '*', 1);
    } catch (error) {
      this.logger.warn(`TS.ADD (count) failed: ${describe(error)}`);
    }
  }

  async record(labels: MetricLabels, value: number): Promise<void> {
    try {
      const key = metricKey(labels);
      if (
        !(await this.ensureSeries(
          key,
          labels,
          TIME_SERIES_DUPLICATE_POLICIES.LAST,
        ))
      )
        return;
      await this.client.ts.add(key, '*', value);
    } catch (error) {
      this.logger.warn(`TS.ADD (latency) failed: ${describe(error)}`);
    }
  }

  private async ensureSeries(
    key: string,
    labels: MetricLabels,
    duplicatePolicy: (typeof TIME_SERIES_DUPLICATE_POLICIES)[keyof typeof TIME_SERIES_DUPLICATE_POLICIES],
  ): Promise<boolean> {
    if (this.created.has(key)) return true;

    try {
      await this.client.ts.create(key, {
        RETENTION: DEFAULT_RETENTION_MS,
        DUPLICATE_POLICY: duplicatePolicy,
        LABELS: metricLabelSet(labels),
      });
    } catch (error) {
      if (!isAlreadyExists(error)) {
        this.logger.warn(`TS.CREATE ${key} failed: ${describe(error)}`);
        return false;
      }
    }

    this.created.add(key);
    return true;
  }
}

function isAlreadyExists(error: unknown): boolean {
  return error instanceof Error && error.message.includes('already exists');
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
