import { newId } from './uid';

describe('newId', () => {
  const nativeCrypto = globalThis.crypto;

  afterEach(() => {
    Object.defineProperty(globalThis, 'crypto', {
      value: nativeCrypto,
      configurable: true,
    });
  });

  function withCrypto(value: unknown): void {
    Object.defineProperty(globalThis, 'crypto', {
      value,
      configurable: true,
    });
  }

  it('uses the platform UUID when the page is a secure context', () => {
    withCrypto({ randomUUID: () => 'platform-uuid' });

    expect(newId()).toBe('platform-uuid');
  });

  it('falls back when randomUUID is missing', () => {
    withCrypto({});

    expect(newId()).toMatch(/^[a-z0-9]+-[a-z0-9]+$/);
  });

  it('falls back when there is no crypto object at all', () => {
    withCrypto(undefined);

    expect(newId().length).toBeGreaterThan(0);
  });

  it('does not repeat itself', () => {
    withCrypto({});

    const ids = new Set(Array.from({ length: 500 }, () => newId()));

    expect(ids.size).toBe(500);
  });
});
