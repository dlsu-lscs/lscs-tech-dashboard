'use client';

import { useQuery } from '@tanstack/react-query';
import { Fold, Form, TextField } from '@/components/Form';
import { Load } from '@/components/Load';
import { Section } from '@/components/Section';
import { request } from '@/lib/api';
import { adminPeopleOptions, integrationsOptions } from '@/lib/queries';
import { AddMembers } from './AddMembers';

export function People({ canGiveRoles, meId }: { canGiveRoles: boolean; meId: string }) {
  const { data: integrations } = useQuery(integrationsOptions);
  const coreOn = integrations?.find((i) => i.name === 'core')?.enabled;
  return (
    <Section title="People">
      {coreOn === true && (
        <p className="text-sm text-muted-foreground">
          Who can use the dashboard, and their roles, come from LSCS Core, so change them there.
        </p>
      )}
      {coreOn === false && (
        <>
          <p className="text-sm text-muted-foreground">
            LSCS Core isn’t connected, so people are added here. Once it’s connected, Core’s member
            list replaces this one.
          </p>
          <AddMembers canAddHeads={canGiveRoles} />
        </>
      )}
      <Load query={useQuery(adminPeopleOptions)} what="people">
        {(people) => (
          <div className="grid gap-2">
            {people.map((p) => (
              <Fold key={p.id} title={`${p.name}${p.active ? '' : ' (no longer active)'}`}>
                <div className="grid gap-6">
                  <p className="text-sm text-muted-foreground">
                    {[
                      p.position,
                      p.committee,
                      p.divisionHead && 'Division head',
                      p.head && 'Head',
                      p.admin && 'Admin',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'No position this year'}
                  </p>
                  <Form
                    submit="Save accounts"
                    onSubmit={(values) => request('PUT', `/admin/people/${p.id}/accounts`, values)}
                  >
                    <TextField
                      label="GitHub username"
                      name="githubLogin"
                      defaultValue={p.githubLogin ?? ''}
                    />
                    <TextField
                      label="Discord user ID"
                      hint="A long number, not their username."
                      name="discordUserId"
                      inputMode="numeric"
                      pattern="\d*"
                      defaultValue={p.discordUserId ?? ''}
                    />
                  </Form>
                  {coreOn === false &&
                    p.id !== meId &&
                    (canGiveRoles || !(p.divisionHead || p.head || p.admin)) && (
                      <Form
                        submit={p.active ? 'Remove their access' : 'Give their access back'}
                        variant="outline"
                        onSubmit={() =>
                          request('PUT', `/admin/people/${p.id}/access`, { active: !p.active })
                        }
                      >
                        <p className="text-sm text-muted-foreground">
                          {p.active
                            ? 'They won’t be able to use the dashboard. Their work and history stay.'
                            : 'They can use the dashboard again.'}
                        </p>
                      </Form>
                    )}
                  {coreOn === false && canGiveRoles && (
                    <Form
                      submit="Save roles"
                      variant="outline"
                      onSubmit={({ divisionHead, admin }) =>
                        request('PUT', `/admin/people/${p.id}/roles`, {
                          divisionHead: divisionHead === 'on',
                          admin: admin === 'on',
                        })
                      }
                    >
                      <fieldset className="grid gap-1">
                        <legend className="mb-1 text-sm font-medium">
                          Dashboard roles, until this officer year ends
                        </legend>
                        <label className="flex items-center gap-2 py-1">
                          <input
                            type="checkbox"
                            name="divisionHead"
                            defaultChecked={p.divisionHead}
                            className="size-4 accent-primary"
                          />{' '}
                          Division head
                        </label>
                        <label className="flex items-center gap-2 py-1">
                          <input
                            type="checkbox"
                            name="admin"
                            defaultChecked={p.admin}
                            className="size-4 accent-primary"
                          />{' '}
                          Admin
                        </label>
                      </fieldset>
                    </Form>
                  )}
                </div>
              </Fold>
            ))}
          </div>
        )}
      </Load>
    </Section>
  );
}
