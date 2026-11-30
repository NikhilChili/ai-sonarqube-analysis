import type { CodeContext } from '@ai-sonar/shared';
import { cn } from '@/lib/utils';

/**
 * Renders source lines around an issue, highlighting the issue's lines. Source is untrusted and is
 * only ever rendered as text (React escapes it).
 */
export function CodeContextView({
  context,
  line,
  endLine,
}: {
  context: CodeContext;
  line: number | null;
  endLine: number | null;
}) {
  const last = endLine ?? line;
  return (
    <pre className="max-h-80 overflow-auto rounded-md border bg-background py-2 font-mono text-xs leading-5">
      <code>
        {context.lines.map((text, index) => {
          const number = context.startLine + index;
          const highlighted = line !== null && last !== null && number >= line && number <= last;
          return (
            <span
              key={number}
              className={cn('flex min-w-max', highlighted && 'bg-amber-50')}
              aria-current={highlighted ? 'true' : undefined}
            >
              <span
                className={cn(
                  'w-12 shrink-0 pr-3 text-right text-muted-foreground select-none',
                  highlighted && 'border-l-2 border-amber-500 text-amber-800',
                )}
              >
                {number}
              </span>
              <span className="pr-3 whitespace-pre">{text || ' '}</span>
            </span>
          );
        })}
      </code>
    </pre>
  );
}
