'use client';

import { useQuery } from '@tanstack/react-query';
import { DeliverableList } from '@/components/DeliverableList';
import { FormError } from '@/components/Form';
import { Load } from '@/components/Load';
import { PageTitle, Section } from '@/components/Section';
import { FollowUpCard } from '@/features/follow-ups/FollowUpCard';
import { request } from '@/lib/api';
import { plural } from '@/lib/format';
import { followUpsOptions, meOptions, useAction } from '@/lib/queries';

export default function MePage() {
  const setDms = useAction((enabled: boolean) => request('PUT', '/me/discord-dms', { enabled }));
  return (
    <Load query={useQuery(meOptions)} what="your page">
      {(me) => (
        <>
          <PageTitle>{me.name}</PageTitle>
          <Section title="Your record">
            <p>
              You’ve kept {plural(me.keptThisYear, 'commitment')} this officer year. You have{' '}
              {me.extensionsLeft} of {plural(me.extensionsPerTerm, 'extension')} left this term.
            </p>
            <Record />
          </Section>
          <Section title="Open commitments">
            {me.commitments.length > 0 ? (
              <DeliverableList items={me.commitments} />
            ) : (
              <p className="text-muted-foreground">You have no open commitments.</p>
            )}
          </Section>
          <Section title="Connected accounts">
            <p>GitHub: {me.githubLogin ?? 'not linked'}</p>
            {!me.discord.enabled ? null : me.discord.linked ? (
              <label className="flex items-center gap-2 py-1">
                <input
                  type="checkbox"
                  checked={me.discord.dms}
                  disabled={setDms.isPending}
                  onChange={(event) => setDms.mutate(event.target.checked)}
                  className="size-4 accent-primary"
                />
                Send my pings as Discord DMs instead of in my team’s channel
              </label>
            ) : (
              <p>Discord: not linked. Ask an admin to link it so you can get pings.</p>
            )}
            <FormError error={setDms.error} />
          </Section>
        </>
      )}
    </Load>
  );
}

function Record() {
  return (
    <Load query={useQuery(followUpsOptions)} what="your follow-ups">
      {(all) => {
        const mine = all.filter((f) => f.mine);
        return mine.length > 0 ? (
          <ul className="grid gap-3">
            {mine.map((f) => (
              <FollowUpCard key={f.id} followUp={f} />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            You have no follow-ups. Only you, whoever handles them, your head, and the division head
            would ever see them.
          </p>
        );
      }}
    </Load>
  );
}
