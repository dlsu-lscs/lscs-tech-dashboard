'use client';

import { useQuery } from '@tanstack/react-query';
import { Load } from '@/components/Load';
import { PageTitle, Section } from '@/components/Section';
import { FollowUpCard } from '@/features/follow-ups/FollowUpCard';
import { isWaitingFor } from '@/features/follow-ups/waiting';
import { followUpsOptions, meOptions } from '@/lib/queries';

export default function FollowUpsPage() {
  const { data: me } = useQuery(meOptions);
  return (
    <>
      <div className="grid gap-2">
        <PageTitle>Follow-ups</PageTitle>
        <p className="text-muted-foreground">
          Private. Please don’t share these outside the people involved.
        </p>
      </div>
      <Load query={useQuery(followUpsOptions)} what="follow-ups">
        {(all) => {
          const waiting = all.filter((f) => isWaitingFor(f, me?.id));
          const rest = all.filter((f) => !waiting.includes(f));
          if (all.length === 0) return <p>There are no follow-ups.</p>;
          return (
            <>
              <Section title="Waiting for you">
                {waiting.length === 0 ? (
                  <p className="text-muted-foreground">Nothing is waiting for you.</p>
                ) : (
                  <ul className="grid gap-3">
                    {waiting.map((f) => (
                      <FollowUpCard key={f.id} followUp={f} />
                    ))}
                  </ul>
                )}
              </Section>
              {rest.length > 0 && (
                <Section title="Others">
                  <ul className="grid gap-3">
                    {rest.map((f) => (
                      <FollowUpCard key={f.id} followUp={f} />
                    ))}
                  </ul>
                </Section>
              )}
            </>
          );
        }}
      </Load>
    </>
  );
}
