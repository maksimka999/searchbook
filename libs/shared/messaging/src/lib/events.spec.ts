import { parseApiActionEvent, type ApiActionEvent } from './events';

const valid: ApiActionEvent = {
  eventId: 'b7c0f5f2-6f1a-4a1e-9f0e-2c4d6a8b0e11',
  requestId: '9b1f2c34-5d6e-4f70-8a91-2b3c4d5e6f70',
  service: 'service-a',
  type: 'api_action',
  route: '/search',
  method: 'GET',
  status: 200,
  durationMs: 12.5,
  ts: 1_753_000_000_000,
};

describe('parseApiActionEvent', () => {
  it('accepts a well-formed event and returns the typed payload', () => {
    const result = parseApiActionEvent(valid);

    expect(result).toEqual({ ok: true, event: valid });
  });

  it('accepts the optional message on error events', () => {
    const result = parseApiActionEvent({
      ...valid,
      type: 'error',
      status: 500,
      message: 'boom',
    });

    expect(result.ok).toBe(true);
  });

  it.each([
    ['a missing field', { ...valid, eventId: undefined }],
    ['an empty required string', { ...valid, service: '' }],
    ['an unknown event type', { ...valid, type: 'audit' }],
    ['a status outside the HTTP range', { ...valid, status: 42 }],
    ['a fractional status', { ...valid, status: 200.5 }],
    ['a negative duration', { ...valid, durationMs: -1 }],
    ['a non-numeric timestamp', { ...valid, ts: '2026-07-25' }],
    ['a completely foreign payload', { hello: 'world' }],
    ['a primitive instead of an object', 'not an event'],
    ['null', null],
  ])('rejects %s with a reason instead of throwing', (_case, payload) => {
    const result = parseApiActionEvent(payload);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason.length).toBeGreaterThan(0);
  });

  it('strips unknown properties rather than storing them', () => {
    const result = parseApiActionEvent({ ...valid, injected: 'value' });

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.event).not.toHaveProperty('injected');
  });
});
