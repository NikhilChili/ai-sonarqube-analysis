'use client';

import Link from 'next/link';
import { ListChecks } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { PullRequestCard } from '@/components/pull-request-card';
import { SeveritySummary } from '@/components/severity-summary';
import { SonarIssuesCard } from '@/components/sonar-issues-card';
import { Button } from '@/components/ui/button';
import { useAnalysis } from '@/lib/analysis-context';

export function ResultsContent() {
  const { pullRequest } = useAnalysis();

  if (pullRequest.status === 'idle') {
    return (
      <EmptyState
        icon={ListChecks}
        title="No results to show"
        description="Analyze a Pull Request to see its SonarQube issues here."
      >
        <Button asChild size="sm">
          <Link href="/analyze">Analyze a Pull Request</Link>
        </Button>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-6">
      <PullRequestCard />
      <SeveritySummary />
      <SonarIssuesCard />
    </div>
  );
}
