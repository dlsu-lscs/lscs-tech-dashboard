'use client';

import { Fold, Form, TextField } from '@/components/Form';
import { Section } from '@/components/Section';
import { request } from '@/lib/api';

const TERMS = [1, 2, 3];

export function NewYear() {
  return (
    <Section title="Next officer year">
      <Fold title="Set up the next officer year">
        <Form
          submit="Create officer year"
          onSubmit={(v) =>
            request('POST', '/admin/officer-years', {
              name: v.name,
              startsOn: v.startsOn,
              endsOn: v.endsOn,
              terms: TERMS.map((n) => ({
                name: `Term ${n}`,
                startsOn: v[`start${n}`],
                endsOn: v[`end${n}`],
              })),
            })
          }
        >
          <p className="text-sm">
            Teams, roles, and project leads start empty each year. You stay division head so you can
            hand over that role. Follow-ups are deleted when a year ends.
          </p>
          <TextField label="Name" name="name" placeholder="42nd LSCS" required maxLength={60} />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="First day" name="startsOn" type="date" required />
            <TextField label="Last day" name="endsOn" type="date" required />
            {TERMS.map((n) => (
              <div key={n} className="contents">
                <TextField label={`Term ${n} starts`} name={`start${n}`} type="date" required />
                <TextField label={`Term ${n} ends`} name={`end${n}`} type="date" required />
              </div>
            ))}
          </div>
        </Form>
      </Fold>
    </Section>
  );
}
