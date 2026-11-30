import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';

export const SESSION_COOKIE = 'ai_sonar_session';
export const STATE_COOKIE = 'ai_sonar_oauth_state';
/** Sessions last a working day; users sign in again afterwards. */
export const SESSION_TTL_SECONDS = 8 * 60 * 60;
export const STATE_TTL_SECONDS = 10 * 60;

const sessionSchema = z.object({
  login: z.string().min(1).max(39),
  name: z.string().max(255).nullable(),
  email: z.string().max(320).nullable(),
  avatarUrl: z.string().max(500).nullable(),
  /** Expiry, seconds since the epoch. */
  exp: z.number().int(),
});

export type Session = z.infer<typeof sessionSchema>;

const IV_BYTES = 12;
const TAG_BYTES = 16;

const keyFrom = (secret: string) => createHash('sha256').update(secret).digest();

/** Encrypts and authenticates the session (AES-256-GCM), so it can be neither read nor forged. */
export function encodeSession(session: Session, secret: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(session), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

/** Returns the session, or `null` if the cookie is missing, tampered with, malformed or expired. */
export function decodeSession(value: string | undefined, secret: string): Session | null {
  if (!value) return null;
  try {
    const raw = Buffer.from(value, 'base64url');
    if (raw.length <= IV_BYTES + TAG_BYTES) return null;
    const decipher = createDecipheriv('aes-256-gcm', keyFrom(secret), raw.subarray(0, IV_BYTES));
    decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    const json = Buffer.concat([
      decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8');
    const session = sessionSchema.safeParse(JSON.parse(json));
    if (!session.success || session.data.exp * 1000 <= Date.now()) return null;
    return session.data;
  } catch {
    return null;
  }
}

/** Minimal `Cookie` header parser (no dependency needed for our two cookies). */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export interface CookieOptions {
  maxAgeSeconds: number;
  path?: string;
  secure: boolean;
}

export function serializeCookie(name: string, value: string, options: CookieOptions): string {
  return [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path ?? '/'}`,
    `Max-Age=${options.maxAgeSeconds}`,
    'HttpOnly',
    // Lax: sent on the top-level redirect back from GitHub, never on cross-site POSTs.
    'SameSite=Lax',
    ...(options.secure ? ['Secure'] : []),
  ].join('; ');
}
