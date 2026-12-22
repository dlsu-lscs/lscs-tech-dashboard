'use client';

import { useQuery } from '@tanstack/react-query';
import { Fold, Form, SelectField, TextField } from '@/components/Form';
import { Load } from '@/components/Load';
import { Section } from '@/components/Section';
import { request } from '@/lib/api';
import { formatInstant } from '@/lib/format';
import { integrationsOptions, projectsOptions } from '@/lib/queries';

const NAME = { core: 'LSCS Core', github: 'GitHub', discord: 'Discord' };

export function Integrations() {
  return (
    <Section title="Integrations">
      <Load query={useQuery(integrationsOptions)} what="integrations">
        {(items) => (
          <ul className="divide-y rounded-lg border bg-card">
            {items.map((i) => (
              <li key={i.name} className="px-4 py-3">
                <p className="font-medium">
                  {NAME[i.name]}: {i.enabled ? (i.lastError ? 'has a problem' : 'on') : 'off'}
                </p>
                <p className="text-sm text-muted-foreground">
                  {i.lastSuccessAt
                    ? `Last worked ${formatInstant(i.lastSuccessAt)}`
                    : 'Hasn’t worked yet'}
                </p>
                {i.lastError && <p className="text-sm break-words">{i.lastError}</p>}
              </li>
            ))}
          </ul>
        )}
      </Load>
      <Fold title="Sync members from LSCS Core now">
        <Form
          submit="Sync now"
          onSubmit={({ confirmed }) =>
            request('POST', '/admin/core-sync', { confirmed: confirmed === 'on' })
          }
        >
          <label className="flex items-start gap-2 py-1">
            <input
              type="checkbox"
              name="confirmed"
              className="mt-1 size-4 shrink-0 accent-primary"
            />
            Accept a large change, such as a new officer year. Check the list in Core first, because
            people missing from it lose access.
          </label>
        </Form>
      </Fold>
      <Fold title="Connect a GitHub repo">
        <Load query={useQuery(projectsOptions)} what="projects">
          {({ projects }) => (
            <Form submit="Connect" onSubmit={(values) => request('POST', '/admin/repos', values)}>
              <TextField
                label="Repo"
                hint="Its whole history is read at the next hourly check."
                name="fullName"
                placeholder="dlsu-lscs/repo-name"
                required
                pattern="dlsu-lscs/[\w.\-]+"
              />
              <SelectField
                label="Project"
                name="projectId"
                required
                options={projects.map((p) => ({ value: p.id, label: p.name }))}
              />
            </Form>
          )}
        </Load>
      </Fold>
    </Section>
  );
}
