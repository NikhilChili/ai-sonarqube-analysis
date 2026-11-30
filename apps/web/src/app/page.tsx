import { BackendStatus } from '@/components/backend-status';
import { ChangedFilesCard } from '@/components/changed-files-card';
import { PageHeader } from '@/components/page-header';
import { PostCommentsButton } from '@/components/post-comments-button';
import { PrHistoryCard } from '@/components/pr-history-card';
import { PrUrlForm } from '@/components/pr-url-form';
import { PullRequestCard } from '@/components/pull-request-card';
import { SeveritySummary } from '@/components/severity-summary';
import { SonarIssuesCard } from '@/components/sonar-issues-card';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Analyze SonarQube issues in a GitHub Pull Request and review AI-suggested fixes."
        // Comments are only posted after the developer reviews the analysis and confirms.
        actions={<PostCommentsButton />}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Analyze a Pull Request</CardTitle>
              <CardDescription>
                Paste a GitHub Pull Request URL. Public and private repositories are supported.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PrUrlForm />
            </CardContent>
          </Card>

          <PullRequestCard />

          <ChangedFilesCard />

          <SeveritySummary />

          <SonarIssuesCard />
        </div>

        <aside className="space-y-6">
          <BackendStatus />
          <PrHistoryCard />
        </aside>
      </div>
    </>
  );
}
