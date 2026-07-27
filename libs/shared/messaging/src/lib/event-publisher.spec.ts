import { Logger } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { Observable, of, throwError } from 'rxjs';
import { EventPublisher } from './event-publisher';
import type { ApiActionEvent } from './events';
import { EVENT_PATTERNS } from './patterns';

const event: ApiActionEvent = {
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

function clientEmitting(stream: Observable<unknown>): {
  proxy: ClientProxy;
  emit: jest.Mock;
} {
  const emit = jest.fn().mockReturnValue(stream);
  return { proxy: { emit, close: jest.fn() } as unknown as ClientProxy, emit };
}

describe('EventPublisher', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('emits the event on the api-action pattern', () => {
    const { proxy, emit } = clientEmitting(of(undefined));

    new EventPublisher(proxy).publishApiAction(event);

    expect(emit).toHaveBeenCalledWith(EVENT_PATTERNS.API_ACTION, event);
  });

  it('subscribes, because `emit` only dispatches on subscription', () => {
    let subscribed = false;
    const stream = new Observable<void>((subscriber) => {
      subscribed = true;
      subscriber.complete();
    });

    new EventPublisher(clientEmitting(stream).proxy).publishApiAction(event);

    expect(subscribed).toBe(true);
  });

  it('swallows a failing publish and warns instead', () => {
    const { proxy } = clientEmitting(
      throwError(() => new Error('redis is down')),
    );

    expect(() =>
      new EventPublisher(proxy).publishApiAction(event),
    ).not.toThrow();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('redis is down'));
  });

  it('swallows a transport that throws synchronously', () => {
    const proxy = {
      emit: jest.fn(() => {
        throw new Error('not connected');
      }),
      close: jest.fn(),
    } as unknown as ClientProxy;

    expect(() =>
      new EventPublisher(proxy).publishApiAction(event),
    ).not.toThrow();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('not connected'));
  });

  it('closes the client on shutdown', async () => {
    const close = jest.fn().mockResolvedValue(undefined);
    const proxy = {
      emit: jest.fn().mockReturnValue(of(undefined)),
      close,
    } as unknown as ClientProxy;

    await new EventPublisher(proxy).onApplicationShutdown();

    expect(close).toHaveBeenCalledTimes(1);
  });
});
