export const HEALTH_OPTIONS = Symbol('HEALTH_OPTIONS');

export interface HealthModuleOptions {
  serviceName: string;

  drainMs?: number;
}
