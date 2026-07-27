import {
  BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { HEALTH_OPTIONS, type HealthModuleOptions } from './health.options';
import { sleep } from '../async/retry';

export type LifecycleState = 'live' | 'draining';

@Injectable()
export class AppLifecycle implements BeforeApplicationShutdown {
  private readonly logger = new Logger(AppLifecycle.name);
  private state: LifecycleState = 'live';

  constructor(
    @Inject(HEALTH_OPTIONS) private readonly options: HealthModuleOptions,
  ) {}

  get isReady(): boolean {
    return this.state === 'live';
  }

  get current(): LifecycleState {
    return this.state;
  }

  async beforeApplicationShutdown(signal?: string): Promise<void> {
    this.state = 'draining';

    const drainMs = this.options.drainMs ?? 0;
    this.logger.log(
      `${signal ?? 'shutdown'} received — readiness off, draining for ${drainMs}ms`,
    );

    if (drainMs > 0) await sleep(drainMs);
  }
}
