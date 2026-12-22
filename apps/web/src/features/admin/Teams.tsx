'use client';

import type { TeamSummary } from '@lscs/shared';
import { useQuery } from '@tanstack/react-query';
import { Fold, Form, SelectField, TextField, type Values } from '@/components/Form';
import { Load } from '@/components/Load';
import { Section } from '@/components/Section';
import { request } from '@/lib/api';
import { peopleOptions, projectsOptions } from '@/lib/queries';

export function Teams() {
  return (
    <Section title="Teams">
      <Load query={useQuery(projectsOptions)} what="teams">
        {({ teams }) => (
          <>
            {teams.map((team) => (
              <Fold key={team.id} title={team.name}>
                <TeamForm team={team} />
              </Fold>
            ))}
            <Fold title="Add a team">
              <TeamForm />
            </Fold>
          </>
        )}
      </Load>
    </Section>
  );
}

const MEMBER = 'member:';
const toBody = ({ name, currentWork, discordChannelId, leadId, ...rest }: Values) => ({
  name,
  currentWork,
  discordChannelId,
  leadId,
  memberIds: Object.keys(rest).flatMap((key) =>
    key.startsWith(MEMBER) ? [key.slice(MEMBER.length)] : [],
  ),
});

function TeamForm({ team }: { team?: TeamSummary }) {
  return (
    <Load query={useQuery(peopleOptions)} what="the member list">
      {(people) => (
        <Form
          submit={team ? 'Save team' : 'Add team'}
          onSubmit={(values) =>
            team
              ? request('PUT', `/admin/teams/${team.id}`, toBody(values))
              : request('POST', '/admin/teams', toBody(values))
          }
        >
          <TextField label="Name" name="name" required maxLength={60} defaultValue={team?.name} />
          <TextField
            label="Current work, if it has no active project"
            name="currentWork"
            maxLength={300}
            defaultValue={team?.currentWork}
          />
          <TextField
            label="Discord channel ID"
            hint="A private channel for this team, where the bot can post."
            name="discordChannelId"
            inputMode="numeric"
            pattern="\d*"
            defaultValue={team?.discordChannelId ?? ''}
          />
          <SelectField
            label="Lead"
            name="leadId"
            required
            defaultValue={team?.lead?.id}
            options={people.map((p) => ({ value: p.id, label: p.name }))}
          />
          <fieldset className="grid max-h-72 gap-x-4 gap-y-1 overflow-y-auto sm:grid-cols-2">
            <legend className="mb-1 text-sm font-medium">Members</legend>
            {people.map((p) => (
              <label key={p.id} className="flex items-center gap-2 py-1">
                <input
                  type="checkbox"
                  name={`${MEMBER}${p.id}`}
                  defaultChecked={team?.members.some((m) => m.id === p.id)}
                  className="size-4 accent-primary"
                />
                {p.name}
              </label>
            ))}
          </fieldset>
        </Form>
      )}
    </Load>
  );
}
