'use client';

import { useQuery } from '@tanstack/react-query';
import { Fold, Form, TextField } from '@/components/Form';
import { Load } from '@/components/Load';
import { Section } from '@/components/Section';
import { request } from '@/lib/api';
import { formatDay } from '@/lib/format';
import { examModesOptions } from '@/lib/queries';

export function ExamMode() {
  return (
    <Section title="Exam mode">
      <p className="text-sm text-muted-foreground">
        Pauses all pings. Overdue work isn’t counted as a miss.
      </p>
      <Load query={useQuery(examModesOptions)} what="exam dates">
        {(modes) =>
          modes.length === 0 ? (
            <p>Nothing scheduled.</p>
          ) : (
            <ul className="grid gap-2">
              {modes.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-3">
                  {formatDay(m.startsOn)} to {formatDay(m.endsOn)}
                  <Form
                    submit="Remove"
                    variant="outline"
                    onSubmit={() => request('DELETE', `/exam-modes/${m.id}`)}
                  />
                </li>
              ))}
            </ul>
          )
        }
      </Load>
      <Fold title="Schedule exam mode">
        <Form submit="Schedule" onSubmit={(values) => request('POST', '/exam-modes', values)}>
          <TextField label="First day" name="startsOn" type="date" required />
          <TextField label="Last day" name="endsOn" type="date" required />
        </Form>
      </Fold>
    </Section>
  );
}
