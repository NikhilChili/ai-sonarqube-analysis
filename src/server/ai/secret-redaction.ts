/**
 * Redacts secret-looking values from code before it is sent to Claude. This is a best-effort
 * safety net (the context is already minimal); it errs on the side of redacting.
 */
const PATTERNS: RegExp[] = [
  // Private key blocks
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  // Provider tokens
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bsk-ant-[A-Za-z0-9_-]{10,}\b/g,
  /\bsk-[A-Za-z0-9]{20,}\b/g,
  /\bsqu_[A-Za-z0-9]{20,}\b/g,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  // JWTs
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  // Credentials embedded in URLs: scheme://user:pass@host
  /(?<=[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:)[^\s/@]+(?=@)/gi,
];

// key = "value" / key: 'value' / KEY=value for secret-ish names
const ASSIGNMENT =
  /((?:pass(?:word|wd)?|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret|auth)[A-Za-z0-9_]*["']?\s*[:=]\s*)(["'`])([^"'`\n]{4,})\2/gi;
const ENV_ASSIGNMENT =
  /^(\s*[A-Z0-9_]*(?:PASSWORD|SECRET|TOKEN|API_KEY|ACCESS_KEY|PRIVATE_KEY)[A-Z0-9_]*\s*=\s*)(\S{4,})$/gm;

export const REDACTED = '«redacted»';

export function redactSecrets(text: string): { text: string; count: number } {
  let count = 0;
  let result = text;
  for (const pattern of PATTERNS) {
    result = result.replace(pattern, () => {
      count++;
      return REDACTED;
    });
  }
  result = result.replace(ASSIGNMENT, (match, prefix: string, quote: string, value: string) => {
    if (value === REDACTED) return match;
    count++;
    return `${prefix}${quote}${REDACTED}${quote}`;
  });
  result = result.replace(ENV_ASSIGNMENT, (match, prefix: string, value: string) => {
    if (value === REDACTED) return match;
    count++;
    return `${prefix}${REDACTED}`;
  });
  return { text: result, count };
}
