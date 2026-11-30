import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  it('applies defaults and treats empty strings as unset', () => {
    const env = validateEnv({ GITHUB_TOKEN: '', SONARQUBE_URL: '' });
    expect(env.PORT).toBe(3001);
    expect(env.GITHUB_TOKEN).toBeUndefined();
    expect(env.SONARQUBE_URL).toBeUndefined();
  });

  it('rejects an invalid SONARQUBE_URL without echoing secrets', () => {
    expect(() => validateEnv({ SONARQUBE_URL: 'not-a-url', SONARQUBE_TOKEN: 'sq_secret' })).toThrow(
      /SONARQUBE_URL/,
    );
    try {
      validateEnv({ SONARQUBE_URL: 'not-a-url', SONARQUBE_TOKEN: 'sq_secret' });
    } catch (error) {
      expect((error as Error).message).not.toContain('sq_secret');
    }
  });

  it('rejects an invalid PORT', () => {
    expect(() => validateEnv({ PORT: '70000' })).toThrow(/PORT/);
  });

  it('parses SONARQUBE_PROJECT_MAP into a lower-cased lookup', () => {
    const env = validateEnv({
      SONARQUBE_PROJECT_MAP: ' Org/Web-App = web-app-key , org/api=api:key ',
    });
    expect(env.SONARQUBE_PROJECT_MAP).toEqual({
      'org/web-app': 'web-app-key',
      'org/api': 'api:key',
    });
  });

  it('rejects malformed SONARQUBE_PROJECT_MAP entries', () => {
    expect(() => validateEnv({ SONARQUBE_PROJECT_MAP: 'org/repo' })).toThrow(
      /SONARQUBE_PROJECT_MAP/,
    );
    expect(() => validateEnv({ SONARQUBE_PROJECT_MAP: 'not a repo=key' })).toThrow(
      /SONARQUBE_PROJECT_MAP/,
    );
  });
});
