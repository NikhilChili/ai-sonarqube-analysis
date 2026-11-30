export interface RetryOptions {
  /** Maximum number of retries after the first attempt. */
  retries: number;
  /** Returns the delay in ms before the next attempt, or `null` if the error is not retryable. */
  getDelay: (error: unknown, attempt: number) => number | null;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function withRetry<T>(operation: () => Promise<T>, options: RetryOptions): Promise<T> {
  const sleep = options.sleep ?? defaultSleep;
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const delay = attempt < options.retries ? options.getDelay(error, attempt) : null;
      if (delay === null) throw error;
      await sleep(delay);
    }
  }
}
