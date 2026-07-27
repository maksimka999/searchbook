import { Logger } from '@nestjs/common';
import type { ApiActionEvent } from '@task/messaging';
import { EventsController } from './events.controller';
import type { LogsIngestService } from './services/logs-ingest.service';

const valid: ApiActionEvent = {
  eventId: 'e1',
  requestId: 'r1',
  service: 'service-a',
  type: 'api_action',
  route: '/search',
  method: 'GET',
  status: 200,
  durationMs: 5,
  ts: 1_753_000_000_000,
};

function harness() {
  const enqueue = jest.fn();
  const controller = new EventsController({
    enqueue,
  } as unknown as LogsIngestService);
  return { controller, enqueue };
}

describe('EventsController', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('enqueues a valid event', () => {
    const { controller, enqueue } = harness();

    controller.handleApiAction(valid);

    expect(enqueue).toHaveBeenCalledWith(valid);
  });

  it.each([
    ['a foreign payload', { hello: 'world' }],
    ['a missing field', { ...valid, requestId: undefined }],
    ['an out-of-range status', { ...valid, status: 1 }],
    ['a primitive', 'not an event'],
    ['null', null],
    ['undefined', undefined],
  ])('drops %s with a warning and never throws', (_case, payload) => {
    const { controller, enqueue } = harness();

    expect(() => controller.handleApiAction(payload)).not.toThrow();
    expect(enqueue).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('malformed'));
  });

  it('passes the parsed event, not the raw payload, so extra keys are stripped', () => {
    const { controller, enqueue } = harness();

    controller.handleApiAction({ ...valid, injected: 'value' });

    expect(enqueue).toHaveBeenCalledWith(valid);
  });
});
