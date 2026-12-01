// Tests must never reach GitHub, SonarQube or Claude with real credentials: next/jest loads .env,
// so drop every secret and integration setting it may have provided. Tests set what they need.
for (const key of [
  'GITHUB_TOKEN',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'SESSION_SECRET',
  'GITHUB_ALLOWED_ORG',
  'ALLOWED_EMAIL_DOMAIN',
  'APP_URL',
  'SONARQUBE_URL',
  'SONARQUBE_TOKEN',
  'SONARQUBE_PROJECT_KEY',
  'SONARQUBE_PROJECT_MAP',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_MODEL',
]) {
  delete process.env[key];
}
