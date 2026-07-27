import { HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { HealthController } from './health.controller';
import { HealthRegistry } from './health.registry';
import { AppLifecycle } from './lifecycle.service';

class FakeResponse {
  statusCode = 0;

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  get res(): Response {
    return this as unknown as Response;
  }
}

function harness(options: { drainMs?: number } = {}) {
  const registry = new HealthRegistry();
  const lifecycle = new AppLifecycle({ serviceName: 'service-a', ...options });
  const controller = new HealthController(registry, lifecycle, {
    serviceName: 'service-a',
  });
  return { controller, registry, lifecycle };
}

describe('HealthController', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('liveness', () => {
    it('stays ok while a dependency is failing', () => {
      const { controller, registry } = harness();
      registry.register({ name: 'mongo', probe: () => Promise.resolve(false) });

      expect(controller.live()).toMatchObject({
        status: 'ok',
        service: 'service-a',
      });
    });

    it('stays ok while the process is draining', async () => {
      const { controller, lifecycle } = harness();
      await lifecycle.beforeApplicationShutdown('SIGTERM');

      expect(controller.live().status).toBe('ok');
    });
  });

  describe('readiness', () => {
    it('is 200 when every dependency answers', async () => {
      const { controller, registry } = harness();
      registry.register({ name: 'mongo', probe: () => Promise.resolve(true) });
      const response = new FakeResponse();

      const body = await controller.ready(response.res);

      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(body).toMatchObject({
        status: 'ok',
        state: 'live',
        checks: { mongo: 'ok' },
      });
    });

    it('is 503 when a dependency is down, naming which one', async () => {
      const { controller, registry } = harness();
      registry.register({ name: 'mongo', probe: () => Promise.resolve(true) });
      registry.register({
        name: 'redis',
        probe: () => Promise.reject(new Error('ECONNREFUSED')),
      });
      const response = new FakeResponse();

      const body = await controller.ready(response.res);

      expect(response.statusCode).toBe(HttpStatus.SERVICE_UNAVAILABLE);
      expect(body.checks).toEqual({ mongo: 'ok', redis: 'fail' });
    });

    it('is 503 as soon as SIGTERM arrives, even with every dependency healthy', async () => {
      const { controller, registry, lifecycle } = harness();
      registry.register({ name: 'mongo', probe: () => Promise.resolve(true) });

      await lifecycle.beforeApplicationShutdown('SIGTERM');
      const response = new FakeResponse();
      const body = await controller.ready(response.res);

      expect(response.statusCode).toBe(HttpStatus.SERVICE_UNAVAILABLE);
      expect(body.state).toBe('draining');

      expect(body.checks).toEqual({ mongo: 'ok' });
    });

    it('is 200 with no dependencies registered at all', async () => {
      const { controller } = harness();
      const response = new FakeResponse();

      await controller.ready(response.res);

      expect(response.statusCode).toBe(HttpStatus.OK);
    });
  });

  describe('roll-up', () => {
    it('reports the same verdict as readiness, with the detail behind it', async () => {
      const { controller, registry } = harness();
      registry.register({ name: 'mongo', probe: () => Promise.resolve(false) });
      const response = new FakeResponse();

      const body = await controller.check(response.res);

      expect(response.statusCode).toBe(HttpStatus.SERVICE_UNAVAILABLE);
      expect(body).toMatchObject({
        status: 'degraded',
        checks: { mongo: 'fail' },
      });
    });
  });
});

describe('AppLifecycle', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('starts ready', () => {
    expect(new AppLifecycle({ serviceName: 'service-a' }).isReady).toBe(true);
  });

  it('flips to draining on shutdown', async () => {
    const lifecycle = new AppLifecycle({ serviceName: 'service-a' });

    await lifecycle.beforeApplicationShutdown('SIGTERM');

    expect(lifecycle.isReady).toBe(false);
    expect(lifecycle.current).toBe('draining');
  });

  it('returns immediately when no drain window is configured', async () => {
    const lifecycle = new AppLifecycle({
      serviceName: 'service-a',
      drainMs: 0,
    });
    const started = Date.now();

    await lifecycle.beforeApplicationShutdown('SIGTERM');

    expect(Date.now() - started).toBeLessThan(50);
  });

  it('holds the process open for the configured drain window', async () => {
    jest.useFakeTimers();
    try {
      const lifecycle = new AppLifecycle({
        serviceName: 'service-a',
        drainMs: 5_000,
      });
      let settled = false;

      const draining = lifecycle
        .beforeApplicationShutdown('SIGTERM')
        .then(() => {
          settled = true;
        });

      expect(lifecycle.isReady).toBe(false);
      await Promise.resolve();
      expect(settled).toBe(false);

      jest.advanceTimersByTime(5_000);
      await draining;
      expect(settled).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
