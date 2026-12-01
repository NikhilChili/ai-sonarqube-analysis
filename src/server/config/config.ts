import { type Env, validateEnv } from './env.validation';

/** Typed, validated access to server environment variables (loaded by Next.js from `.env`). */
export class ConfigService<T = Env> {
  constructor(private readonly values: T) {}

  get<K extends keyof T>(key: K): T[K] {
    return this.values[key];
  }
}

/** Validates `process.env`. Throws (without echoing values) if a variable is invalid. */
export function loadConfig(): ConfigService<Env> {
  return new ConfigService<Env>(validateEnv(process.env));
}
