'use client';

import { useState } from 'react';
import { Check, Copy, ShieldAlert } from 'lucide-react';
import type { AiConfidence, IssueAnalysis } from '@ai-sonar/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const CONFIDENCE_STYLE: Record<AiConfidence, string> = {
  high: 'bg-emerald-100 text-emerald-800',
  medium: 'bg-amber-100 text-amber-800',
  low: 'bg-red-100 text-red-800',
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h4>
      <div className="text-sm leading-relaxed whitespace-pre-wrap">{children}</div>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="xs"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      aria-label="Copy suggested fix"
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
}

/**
 * Claude's analysis of one issue. Model output is untrusted: it is rendered as plain text only
 * (React escapes it) – never as HTML/Markdown, and never executed.
 */
export function AiAnalysisView({ analysis }: { analysis: IssueAnalysis }) {
  return (
    <div className="space-y-3 rounded-md border border-violet-200 bg-violet-50/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-violet-900">Claude’s suggestion</span>
        <Badge className={cn('capitalize', CONFIDENCE_STYLE[analysis.confidence])}>
          {analysis.confidence} confidence
        </Badge>
        <span className="text-xs text-muted-foreground">{analysis.model}</span>
      </div>

      <Section title="Why this issue exists">{analysis.explanation}</Section>
      <Section title="Impact">{analysis.impact}</Section>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Suggested fix
          </h4>
          {analysis.suggestedFix && <CopyButton text={analysis.suggestedFix} />}
        </div>
        {analysis.suggestedFix ? (
          <pre className="max-h-80 overflow-auto rounded-md border bg-background p-3 font-mono text-xs leading-5">
            <code>{analysis.suggestedFix}</code>
          </pre>
        ) : (
          <p className="text-sm text-muted-foreground">
            No code change could be suggested safely from the available context.
          </p>
        )}
      </div>

      {analysis.fixExplanation && (
        <Section title="Why this fix is better">{analysis.fixExplanation}</Section>
      )}
      <Section title="Risks / behavior changes">{analysis.risk}</Section>

      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        AI-generated and not guaranteed to be correct. Review it and apply it manually.
        {analysis.redactions > 0 &&
          ` ${analysis.redactions} secret-like value${analysis.redactions === 1 ? ' was' : 's were'} redacted before sending.`}
      </p>
    </div>
  );
}
