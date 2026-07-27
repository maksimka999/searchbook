import { Injectable, Logger } from '@nestjs/common';

export type CheckStatus = 'ok' | 'fail';

export interface HealthCheck {
  name: string;

  probe: () => Promise<boolean>;
}

const PROBE_TIMEOUT_MS = 2_000;

@Injectable()
export class HealthRegistry {
  private readonly logger = new Logger(HealthRegistry.name);
  private readonly checks = new Map<string, HealthCheck>();

  register(check: HealthCheck): void {
    this.checks.set(check.name, check);
  }

  async runAll(): Promise<Record<string, CheckStatus>> {
    const entries = await Promise.all(
      [...this.checks.values()].map(
        async (check): Promise<[string, CheckStatus]> => {
          try {
            const healthy = await this.withTimeout(check.probe());
            return [check.name, healthy ? 'ok' : 'fail'];
          } catch (error) {
            this.logger.warn(
              `health probe "${check.name}" failed: ${describe(error)}`,
            );
            return [check.name, 'fail'];
          }
        },
      ),
    );

    return Object.fromEntries(entries);
  }

  private withTimeout(probe: Promise<boolean>): Promise<boolean> {
    return new Promise<boolean>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('probe timed out')),
        PROBE_TIMEOUT_MS,
      );
      probe.then(resolve, reject).finally(() => clearTimeout(timer));
    });
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
