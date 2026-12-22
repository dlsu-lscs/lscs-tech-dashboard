'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { FiPauseCircle } from 'react-icons/fi';
import { AppSidebar } from '@/components/AppSidebar';
import { Load } from '@/components/Load';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { ApiError } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import { formatDay } from '@/lib/format';
import { meOptions } from '@/lib/queries';

const SECTIONS = [
  ['/projects', 'Projects'],
  ['/sprints', 'Sprints'],
  ['/deliverables', 'Deliverable'],
  ['/me', 'Me'],
  ['/follow-ups', 'Follow-ups'],
  ['/admin', 'Admin'],
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const query = useQuery(meOptions);
  const status = query.error instanceof ApiError ? query.error.status : null;

  useEffect(() => {
    if (status === 401) router.replace('/sign-in');
  }, [status, router]);

  // On wide screens the content scrolls inside its panel, so each new page has to start at the
  // top. Focusing it also lets the arrow and Page Down keys scroll it.
  const content = useRef<HTMLDivElement>(null);
  const isReady = Boolean(query.data);
  useEffect(() => {
    content.current?.scrollTo(0, 0);
    content.current?.focus({ preventScroll: true });
  }, [pathname, isReady]);

  const signOut = async () => {
    await authClient.signOut();
    // Nothing from this person may stay on screen for the next one.
    queryClient.clear();
    router.replace('/sign-in');
  };

  if (status === 401) return null;
  if (status === 403) {
    return (
      <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-4 px-4">
        <p role="alert">This account isn’t on the active member list. Ask your head to check it.</p>
        <Button variant="outline" onClick={() => void signOut()}>
          Sign in with another account
        </Button>
      </main>
    );
  }
  if (!query.data) {
    return (
      <main className="mx-auto max-w-sm px-4">
        <Load query={query} what="the dashboard">
          {() => null}
        </Load>
      </main>
    );
  }
  const me = query.data;
  return (
    // The same width as LSCS OMS's sidebar.
    <SidebarProvider style={{ '--sidebar-width': '18rem' } as CSSProperties}>
      <AppSidebar me={me} onSignOut={() => void signOut()} />
      <SidebarInset className="min-w-0 md:h-[calc(100svh-1rem)] md:overflow-hidden">
        <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4 lg:px-6">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-4" />
          <span className="font-medium">
            {SECTIONS.find(([path]) => pathname.startsWith(path))?.[1] ?? 'Home'}
          </span>
          {me.examMode && (
            <span className="ml-auto inline-flex items-center gap-1.5 text-sm text-gold-text">
              <FiPauseCircle aria-hidden className="shrink-0" /> Exam mode until{' '}
              {formatDay(me.examMode.endsOn)}
            </span>
          )}
        </header>
        <div
          ref={content}
          tabIndex={-1}
          className="@container/main grid min-h-0 min-w-0 flex-1 content-start gap-6 px-4 py-6 outline-none md:overflow-y-auto lg:px-6"
        >
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
