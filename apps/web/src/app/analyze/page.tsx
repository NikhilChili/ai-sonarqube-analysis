import type { Metadata } from 'next';
import { ChangedFilesCard } from '@/components/changed-files-card';
import { PageHeader } from '@/components/page-header';
import { PrUrlForm } from '@/components/pr-url-form';
import { PullRequestCard } from '@/components/pull-request-card';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export const metadata: Metadata = { title: 'Analyze Pull Request' };

const STEPS = [
  'Validate the GitHub Pull Request URL',
  'Fetch PR details and changed files',
  'Retrieve SonarQube issues for the PR',
  'Analyze each issue with Claude',
  'Review suggestions before posting to GitHub',
];

export default function AnalyzePage() {
  return (
    <>
      <PageHeader
        title="Analyze Pull Request"
        description="Start a new analysis. Nothing is changed in your repository – suggestions are for manual review."
      />
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>GitHub Pull Request URL</CardTitle>
            <CardDescription>Example: https://github.com/owner/repo/pull/123</CardDescription>
          </CardHeader>
          <CardContent>
            <PrUrlForm />
          </CardContent>
        </Card>

        <PullRequestCard />

        <ChangedFilesCard />

        <Card>
          <CardHeader>
            <CardTitle>How it works</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
              {STEPS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
