export const OBSERVABILITY_OPTIONS = Symbol('OBSERVABILITY_OPTIONS');

export interface ObservabilityModuleOptions {
  serviceName: string;

  logLevel?: 'trace' | 'debug' | 'info' | 'warn' | 'error';

  excludeRoutes?: string[];
}
