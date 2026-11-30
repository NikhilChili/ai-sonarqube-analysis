import { ShieldCheck } from 'lucide-react';
import { SidebarNav } from './sidebar-nav';
import { UserMenu } from './user-menu';

function Brand() {
  return (
    <div className="flex items-center gap-2 font-semibold">
      <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
        <ShieldCheck className="size-4" aria-hidden />
      </span>
      <span className="leading-tight">
        SonarQube AI
        <span className="block text-xs font-normal text-muted-foreground">Issue Fixer</span>
      </span>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-muted/40 md:grid md:grid-cols-[16rem_minmax(0,1fr)]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r bg-background p-4 md:flex">
        <Brand />
        <SidebarNav className="flex-col" />
        <UserMenu className="mt-auto border-t pt-4" />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-10 border-b bg-background md:hidden">
        <div className="flex items-center justify-between gap-4 p-4">
          <Brand />
          <UserMenu className="max-w-[60%]" />
        </div>
        <SidebarNav className="overflow-x-auto px-2 pb-2" />
      </header>

      <main className="mx-auto w-full min-w-0 max-w-6xl p-4 md:p-8">{children}</main>
    </div>
  );
}
