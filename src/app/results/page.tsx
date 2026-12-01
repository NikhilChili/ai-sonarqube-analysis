import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { PostCommentsButton } from '@/components/post-comments-button';
import { ResultsContent } from '@/components/results-content';

export const metadata: Metadata = { title: 'Analysis Results' };

export default function ResultsPage() {
  return (
    <>
      <PageHeader
        title="Analysis Results"
        description="Results for the current session. They are kept in the browser only and cleared on refresh."
        actions={<PostCommentsButton />}
      />
      <ResultsContent />
    </>
  );
}
