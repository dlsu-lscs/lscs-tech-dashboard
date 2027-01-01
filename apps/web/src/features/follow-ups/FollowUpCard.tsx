'use client';

import { OUTCOMES, type FollowUp, type Outcome } from '@lscs/shared';
import Link from 'next/link';
import { useId, useState } from 'react';
import { Fold, Form, LongField, SelectField } from '@/components/Form';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { request } from '@/lib/api';
import { formatDay } from '@/lib/format';

const STEP = {
  1: 'Private check-in',
  2: 'Talk with their head',
  3: 'Reassign and review their role',
};
const STATUS = { open: 'Open', done: 'Handled', skipped: 'Skipped', dismissed: 'Doesn’t count' };
const OUTCOME: Record<Outcome, string> = {
  stuck: 'They were stuck',
  busy: 'They were busy',
  not_interested: 'They’re no longer interested',
  smaller_commitment: 'We agreed on something smaller',
  reassigned: 'The work was reassigned',
  no_change: 'Nothing changes',
};

export function FollowUpCard({ followUp: f }: { followUp: FollowUp }) {
  const isMiss = f.kind === 'missed';
  const title = isMiss ? STEP[f.step] : 'Check in about their workload';
  const act = (body: unknown) => request('PATCH', `/follow-ups/${f.id}`, body);
  return (
    <li className="grid gap-3 rounded-lg border bg-card p-4">
      <div>
        <h3 className="font-medium">
          {f.mine ? title.replace('their', 'your') : `${f.person.name}: ${title}`}
        </h3>
        <p className="text-sm break-words text-muted-foreground">
          <Link href={`/deliverables/${f.deliverable.id}`} className="underline underline-offset-4">
            {f.deliverable.title}
          </Link>{' '}
          ({f.deliverable.project}){' '}
          {isMiss
            ? `was due ${formatDay(f.dueOn)}.`
            : 'needed emergency time, and it wasn’t the first this term. This isn’t a miss.'}{' '}
          {STATUS[f.status]}
          {f.status === 'open' && `, with ${f.handler.name}`}.
        </p>
      </div>
      {f.outcome && <p>{OUTCOME[f.outcome]}</p>}
      {f.note && <p className="break-words whitespace-pre-line">Note: {f.note}</p>}
      {f.memberResponse && (
        <p className="break-words whitespace-pre-line">
          {f.mine ? 'You' : f.person.name} said{f.disputed && ' (disputes this)'}:{' '}
          {f.memberResponse}
        </p>
      )}
      {f.mine && (
        <Fold title={f.memberResponse ? 'Change your side' : 'Add your side'}>
          <Form
            submit="Save"
            onSubmit={({ response, disputed }) =>
              request('PUT', `/follow-ups/${f.id}/response`, {
                response,
                disputed: disputed === 'on',
              })
            }
          >
            <LongField
              label="What happened?"
              hint="Please leave out health or family details."
              name="response"
              required
              maxLength={1000}
              defaultValue={f.memberResponse ?? ''}
            />
            {isMiss && (
              <label className="flex items-center gap-2 py-1">
                <input
                  type="checkbox"
                  name="disputed"
                  defaultChecked={f.disputed}
                  className="size-4 accent-primary"
                />
                I don’t think this should count
              </label>
            )}
          </Form>
        </Fold>
      )}
      {f.canHandle && (
        <>
          {f.draft && <Draft text={f.draft} />}
          <Fold title="Record what happened">
            <Form
              submit="Save"
              onSubmit={({ outcome, note }) => act({ action: 'complete', outcome, note })}
            >
              <SelectField
                label="Outcome"
                name="outcome"
                required
                options={OUTCOMES.map((o) => ({ value: o, label: OUTCOME[o] }))}
              />
              <LongField
                label="Note"
                hint={`${f.person.name} can read this. Leave out health or family details.`}
                name="note"
                required
                maxLength={1000}
              />
            </Form>
          </Fold>
          <Fold title={isMiss ? 'Skip it, or decide it doesn’t count' : 'Skip it'}>
            <Form
              submit="Save"
              variant="outline"
              onSubmit={({ action, note }) => act({ action, note })}
            >
              <SelectField
                label="Choose one"
                name="action"
                required
                options={
                  isMiss
                    ? [
                        { value: 'skip', label: 'Skip this step. The miss still counts' },
                        { value: 'dismiss', label: 'It wasn’t really a miss, so don’t count it' },
                      ]
                    : [{ value: 'skip', label: 'We don’t need to talk about it' }]
                }
              />
              <LongField
                label="Reason"
                hint="Required from everyone, including the division head."
                name="note"
                required
                maxLength={1000}
              />
            </Form>
          </Fold>
        </>
      )}
    </li>
  );
}

function Draft({ text }: { text: string }) {
  const id = useId();
  const [value, setValue] = useState(text);
  const [result, setResult] = useState('');
  const copy = () =>
    navigator.clipboard.writeText(value).then(
      () => setResult('Copied.'),
      () => setResult('We couldn’t copy it. Select the text and copy it yourself.'),
    );
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>Draft message</Label>
      <Textarea id={id} value={value} rows={4} onChange={(event) => setValue(event.target.value)} />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={() => void copy()}>
          Copy message
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {result || 'Edit it first, then send it to them privately.'}
        </span>
      </div>
    </div>
  );
}
