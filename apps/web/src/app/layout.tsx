import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { AuthGate } from '@/components/auth-gate';
import { AnalysisProvider } from '@/lib/analysis-context';
import { AuthProvider } from '@/lib/auth-context';
import { cn } from '@/lib/utils';
import './globals.css';

const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: { default: 'SonarQube AI Issue Fixer', template: '%s · SonarQube AI Issue Fixer' },
  description: 'AI-powered SonarQube issue analysis and fix suggestions for GitHub Pull Requests.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={cn('font-sans antialiased', geist.variable, geistMono.variable)}>
      <body>
        <AuthProvider>
          <AnalysisProvider>
            <AuthGate>{children}</AuthGate>
          </AnalysisProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
