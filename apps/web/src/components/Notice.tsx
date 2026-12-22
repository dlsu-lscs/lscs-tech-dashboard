import type { ReactNode } from 'react';
import { formatInstant } from '@/lib/format';

/** Something to know before trusting what's below it. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="rounded-lg border border-brand/40 bg-brand/10 px-4 py-3 text-sm text-gold-text"
    >
      {children}
    </p>
  );
}

export function GithubStale({ syncedAt }: { syncedAt: string | null }) {
  return (
    <Notice>
      This may be out of date.{' '}
      {syncedAt
        ? `Last synced with GitHub ${formatInstant(syncedAt)}.`
        : 'It hasn’t synced with GitHub yet.'}
    </Notice>
  );
}
