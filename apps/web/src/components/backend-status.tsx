'use client';

import { CircleAlert, CircleCheck, RefreshCw } from 'lucide-react';
import type { IntegrationStatus } from '@ai-sonar/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useHealth } from '@/lib/use-health';

const INTEGRATION_LABELS: Record<keyof IntegrationStatus, string> = {
  github: 'GitHub',
  sonarqube: 'SonarQube',
  anthropic: 'Anthropic Claude',
};

export function BackendStatus() {
  const { state, retry } = useHealth();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Backend status</CardTitle>
        <CardDescription>Live result of GET /api/health</CardDescription>
        <CardAction>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={retry}
            disabled={state.status === 'loading'}
            aria-label="Refresh backend status"
          >
            <RefreshCw className={state.status === 'loading' ? 'animate-spin' : undefined} />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent aria-live="polite">
        {state.status === 'loading' && (
          <div className="space-y-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        )}

        {state.status === 'error' && (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-medium text-destructive">
              <CircleAlert className="size-4" aria-hidden />
              Backend unreachable
            </p>
            <p className="text-sm text-muted-foreground">
              {state.message} Make sure the API is running with <code>npm run dev:api</code>.
            </p>
            <Button variant="outline" size="sm" onClick={retry}>
              Try again
            </Button>
          </div>
        )}

        {state.status === 'ok' && (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-medium text-emerald-700">
              <CircleCheck className="size-4" aria-hidden />
              API is healthy
            </p>
            <ul className="space-y-2 text-sm">
              {(Object.keys(INTEGRATION_LABELS) as (keyof IntegrationStatus)[]).map((key) => (
                <li key={key} className="flex items-center justify-between gap-2">
                  <span>{INTEGRATION_LABELS[key]}</span>
                  {state.data.integrations[key] ? (
                    <Badge variant="secondary">Configured</Badge>
                  ) : (
                    <Badge variant="outline">Not configured</Badge>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
