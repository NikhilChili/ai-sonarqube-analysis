import { withRetry } from './retry';

describe('withRetry', () => {
  const sleep = jest.fn(() => Promise.resolve());

  beforeEach(() => sleep.mockClear());

  it('returns the first successful result', async () => {
    const op = jest.fn().mockRejectedValueOnce(new Error('flaky')).mockResolvedValueOnce('ok');
    await expect(withRetry(op, { retries: 2, getDelay: () => 10, sleep })).resolves.toBe('ok');
    expect(op).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(10);
  });

  it('stops after the configured number of retries', async () => {
    const op = jest.fn().mockRejectedValue(new Error('down'));
    await expect(withRetry(op, { retries: 2, getDelay: () => 1, sleep })).rejects.toThrow('down');
    expect(op).toHaveBeenCalledTimes(3);
  });

  it('does not retry non-retryable errors', async () => {
    const op = jest.fn().mockRejectedValue(new Error('bad request'));
    await expect(withRetry(op, { retries: 5, getDelay: () => null, sleep })).rejects.toThrow();
    expect(op).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
