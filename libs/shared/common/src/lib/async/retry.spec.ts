import { retryWithBackoff } from './retry';

function withoutJitterDelay(): jest.SpyInstance {
  return jest.spyOn(Math, 'random').mockReturnValue(0);
}

const alwaysRetry = () => true;

describe('retryWithBackoff', () => {
  let random: jest.SpyInstance;

  beforeEach(() => {
    random = withoutJitterDelay();
  });

  afterEach(() => random.mockRestore());

  it('returns the first successful result without retrying', async () => {
    const operation = jest.fn().mockResolvedValue('ok');

    await expect(
      retryWithBackoff(operation, {
        attempts: 4,
        baseDelayMs: 1,
        maxDelayMs: 10,
        isRetryable: alwaysRetry,
      }),
    ).resolves.toBe('ok');

    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('retries a transient failure and returns the eventual success', async () => {
    const operation = jest
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue('ok');

    await expect(
      retryWithBackoff(operation, {
        attempts: 4,
        baseDelayMs: 1,
        maxDelayMs: 10,
        isRetryable: alwaysRetry,
      }),
    ).resolves.toBe('ok');

    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('gives up after `attempts` tries and rethrows the last error', async () => {
    const operation = jest.fn().mockRejectedValue(new Error('always down'));

    await expect(
      retryWithBackoff(operation, {
        attempts: 3,
        baseDelayMs: 1,
        maxDelayMs: 10,
        isRetryable: alwaysRetry,
      }),
    ).rejects.toThrow('always down');

    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('does not retry an error the policy rejects', async () => {
    const operation = jest.fn().mockRejectedValue(new Error('bad request'));

    await expect(
      retryWithBackoff(operation, {
        attempts: 4,
        baseDelayMs: 1,
        maxDelayMs: 10,
        isRetryable: () => false,
      }),
    ).rejects.toThrow('bad request');

    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('grows the backoff ceiling exponentially and clamps it to maxDelayMs', async () => {
    random.mockReturnValue(1);
    const delays: number[] = [];
    const operation = jest.fn().mockRejectedValue(new Error('boom'));

    await expect(
      retryWithBackoff(operation, {
        attempts: 5,
        baseDelayMs: 10,
        maxDelayMs: 25,
        isRetryable: alwaysRetry,
        onRetry: (_attempt, _error, delayMs) => delays.push(delayMs),
      }),
    ).rejects.toThrow('boom');

    expect(delays).toEqual([10, 20, 25, 25]);
  });

  it('reports each retry with its attempt number and cause', async () => {
    const cause = new Error('flaky');
    const onRetry = jest.fn();
    const operation = jest
      .fn()
      .mockRejectedValueOnce(cause)
      .mockResolvedValue('ok');

    await retryWithBackoff(operation, {
      attempts: 3,
      baseDelayMs: 1,
      maxDelayMs: 10,
      isRetryable: alwaysRetry,
      onRetry,
    });

    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledWith(1, cause, expect.any(Number));
  });
});
