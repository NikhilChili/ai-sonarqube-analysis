import type { Metadata } from 'next';
import { BackendStatus } from '@/components/backend-status';
import { GithubTokenCard } from '@/components/github-token-card';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export const metadata: Metadata = { title: 'Settings' };

const ENV_VARS = [
  { name: 'GITHUB_CLIENT_ID', purpose: 'GitHub OAuth App client ID for “Sign in with GitHub”' },
  { name: 'GITHUB_CLIENT_SECRET', purpose: 'GitHub OAuth App client secret' },
  { name: 'SESSION_SECRET', purpose: 'Encrypts the sign-in session cookie (32+ characters)' },
  { name: 'GITHUB_ALLOWED_ORG', purpose: 'Only members of this GitHub organization may sign in' },
  { name: 'ALLOWED_EMAIL_DOMAIN', purpose: 'Sign-in requires a verified email in this domain' },
  { name: 'APP_URL', purpose: 'Browser-facing URL of the web app (OAuth callback base)' },
  { name: 'SONARQUBE_URL', purpose: 'Base URL of your SonarQube or SonarCloud server' },
  { name: 'SONARQUBE_TOKEN', purpose: 'SonarQube user token (Browse + See Source Code)' },
  { name: 'SONARQUBE_PROJECT_KEY', purpose: 'Default SonarQube project key' },
  {
    name: 'SONARQUBE_PROJECT_MAP',
    purpose: 'Optional per-repo project keys: owner/repo=projectKey,…',
  },
  { name: 'ANTHROPIC_API_KEY', purpose: 'Claude API key used for issue analysis' },
  { name: 'ANTHROPIC_MODEL', purpose: 'Claude model ID, e.g. claude-opus-5-5' },
  { name: 'PORT', purpose: 'Port of the NestJS API (default 3001)' },
];

export default function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Settings"
        description="Your GitHub token is kept in this browser. Backend integrations are configured on the server; their secrets are never sent to the browser."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <GithubTokenCard />
          <Card>
            <CardHeader>
              <CardTitle>Backend environment variables</CardTitle>
              <CardDescription>
                Set these in the repository-root <code>.env</code> file (see{' '}
                <code>.env.example</code>
                ), then restart the API.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-muted-foreground">
                    <tr className="border-b">
                      <th className="py-2 pr-4 font-medium">Variable</th>
                      <th className="py-2 font-medium">Purpose</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ENV_VARS.map(({ name, purpose }) => (
                      <tr key={name} className="border-b last:border-0">
                        <td className="py-2 pr-4 font-mono text-xs whitespace-nowrap">{name}</td>
                        <td className="py-2 text-muted-foreground">{purpose}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
        <aside>
          <BackendStatus />
        </aside>
      </div>
    </>
  );
}
