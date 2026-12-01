import { REDACTED, redactSecrets } from './secret-redaction';

describe('redactSecrets', () => {
  it.each([
    ['const token = "ghp_abcdefghijklmnopqrstuvwxyz123456";', 'ghp_'],
    ['key: github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuv', 'github_pat_'],
    ['ANTHROPIC = "sk-ant-api03-abcdefghijklmnop"', 'sk-ant-'],
    ['aws = AKIAABCDEFGHIJKLMNOP', 'AKIA'],
    ['jwt: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N', 'eyJ'],
    ['const password = "hunter2hunter2";', 'hunter2'],
    ["apiKey: 'abcd1234efgh'", 'abcd1234'],
    ['DB_PASSWORD=supersecretvalue', 'supersecret'],
    ['postgres://admin:s3cr3tpass@db.internal:5432/app', 's3cr3tpass'],
    ['-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----', 'MIIEow'],
  ])('redacts %s', (input, secret) => {
    const { text, count } = redactSecrets(input);
    expect(text).not.toContain(secret);
    expect(text).toContain(REDACTED);
    expect(count).toBeGreaterThan(0);
  });

  it('leaves ordinary code untouched', () => {
    const code =
      'const total = items.length || 0;\nif (user?.name) return user.name;\nconst tokenizer = new Tokenizer();';
    expect(redactSecrets(code)).toEqual({ text: code, count: 0 });
  });
});
