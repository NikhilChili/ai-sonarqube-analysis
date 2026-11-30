import { z } from 'zod';

/** Treat empty strings from `.env` files as "not set". */
const optionalString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().optional(),
);

const PROJECT_KEY_PATTERN = /^[A-Za-z0-9_.:-]{1,400}$/;
const REPO_PATTERN = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;

/**
 * Parses `owner/repo=projectKey,owner2/repo2=projectKey2` into a map keyed by lower-cased `owner/repo`.
 */
const projectMap = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined) return undefined;
      const map: Record<string, string> = {};
      for (const entry of value
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)) {
        const [repo, key, ...rest] = entry.split('=').map((part) => part.trim());
        if (
          !repo ||
          !key ||
          rest.length ||
          !REPO_PATTERN.test(repo) ||
          !PROJECT_KEY_PATTERN.test(key)
        ) {
          ctx.addIssue({
            code: 'custom',
            message: `invalid entry "${entry.slice(0, 80)}" – expected owner/repo=projectKey`,
          });
          return z.NEVER;
        }
        map[repo.toLowerCase()] = key;
      }
      return Object.keys(map).length ? map : undefined;
    }),
);

/**
 * Backend environment schema. Integration credentials are optional in Phase 1 so the
 * API can boot without them; each later phase checks for the values it needs.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),

  /** Optional fallback token; signed-in users' own OAuth tokens are used for their requests. */
  GITHUB_TOKEN: optionalString,

  /** GitHub OAuth App used for "Sign in with GitHub". */
  GITHUB_CLIENT_ID: optionalString,
  GITHUB_CLIENT_SECRET: optionalString,
  /** Encrypts the session cookie. Generate with `openssl rand -hex 32`. */
  SESSION_SECRET: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().min(32, 'must be at least 32 characters').optional(),
  ),
  /** Only members of this GitHub organization may sign in (unset: any GitHub user). */
  GITHUB_ALLOWED_ORG: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9-]{1,39}$/, 'invalid GitHub organization')
      .optional(),
  ),
  /** Users must have a verified GitHub email in this domain, e.g. `1financep2p.com` (unset: any). */
  ALLOWED_EMAIL_DOMAIN: z.preprocess(
    (value) => (typeof value === 'string' ? value.trim().replace(/^@/, '') || undefined : value),
    z
      .string()
      .regex(/^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/, 'invalid email domain')
      .optional(),
  ),
  /** Public URL of the web app (the browser-facing origin that proxies /api). */
  APP_URL: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.url({ protocol: /^https?$/ }).default('http://localhost:3001'),
  ),

  SONARQUBE_URL: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.url({ protocol: /^https?$/ }).optional(),
  ),
  SONARQUBE_TOKEN: optionalString,
  SONARQUBE_PROJECT_KEY: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().regex(PROJECT_KEY_PATTERN, 'invalid SonarQube project key').optional(),
  ),
  /** Optional per-repository project keys: `owner/repo=projectKey,…`. */
  SONARQUBE_PROJECT_MAP: projectMap,

  ANTHROPIC_API_KEY: optionalString,
  ANTHROPIC_MODEL: optionalString,
});

export type Env = z.infer<typeof envSchema>;

/** Used by `ConfigModule.forRoot({ validate })`. Throws on invalid config without echoing values. */
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}
