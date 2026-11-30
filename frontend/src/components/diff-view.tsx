import { cn } from '@/lib/utils';

function lineClass(line: string): string {
  if (line.startsWith('@@')) return 'bg-sky-50 text-sky-800';
  if (line.startsWith('+')) return 'bg-emerald-50 text-emerald-900';
  if (line.startsWith('-')) return 'bg-red-50 text-red-900';
  return 'text-foreground';
}

/**
 * Renders a unified diff. PR content is untrusted, so it is only ever rendered as text
 * (React escapes it) – never as HTML, Markdown or executable code.
 */
export function DiffView({ patch }: { patch: string }) {
  return (
    <pre className="max-h-96 overflow-auto rounded-md border bg-background py-2 font-mono text-xs leading-5">
      <code>
        {patch.split('\n').map((line, index) => (
          <span key={index} className={cn('block min-w-max px-3 whitespace-pre', lineClass(line))}>
            {line || ' '}
          </span>
        ))}
      </code>
    </pre>
  );
}
