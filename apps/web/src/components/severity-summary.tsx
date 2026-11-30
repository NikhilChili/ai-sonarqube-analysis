'use client';

import { SONAR_SEVERITIES, type SonarSeverity } from '@ai-sonar/shared';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAnalysis } from '@/lib/analysis-context';
import { cn } from '@/lib/utils';

export const SEVERITY_ACCENT: Record<SonarSeverity, string> = {
  BLOCKER: 'border-l-red-600',
  CRITICAL: 'border-l-orange-500',
  MAJOR: 'border-l-amber-400',
  MINOR: 'border-l-sky-500',
  INFO: 'border-l-slate-400',
};

/** Issue counts by severity for the current Pull Request. */
export function SeveritySummary() {
  const { issues } = useAnalysis();
  const counts =
    issues.status === 'success'
      ? issues.data.issues.reduce<Partial<Record<SonarSeverity, number>>>((acc, issue) => {
          acc[issue.severity] = (acc[issue.severity] ?? 0) + 1;
          return acc;
        }, {})
      : null;

  const description =
    issues.status === 'success'
      ? `${issues.data.issues.length} SonarQube issue${issues.data.issues.length === 1 ? '' : 's'} on lines changed by this Pull Request`
      : issues.status === 'loading'
        ? 'Loading SonarQube issues…'
        : issues.status === 'error'
          ? 'SonarQube issues could not be loaded'
          : 'Analyze a Pull Request to see issue counts';

  return (
    <Card aria-busy={issues.status === 'loading'}>
      <CardHeader>
        <CardTitle>Issues by severity</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {SONAR_SEVERITIES.map((severity) => (
            <div
              key={severity}
              className={cn(
                'rounded-md border border-l-4 bg-background p-3',
                SEVERITY_ACCENT[severity],
              )}
            >
              <dt className="text-xs font-medium tracking-wide text-muted-foreground">
                {severity}
              </dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">
                {issues.status === 'loading' ? (
                  <Skeleton className="h-8 w-10" />
                ) : counts ? (
                  (counts[severity] ?? 0)
                ) : (
                  '—'
                )}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
