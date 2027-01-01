'use client';

import type { DeliverableDetail } from '@lscs/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Fold, Form, FormError, LongField, SelectField, TextField } from '@/components/Form';
import { Load } from '@/components/Load';
import { Section } from '@/components/Section';
import { Button } from '@/components/ui/button';
import { request } from '@/lib/api';
import { addDays, plural } from '@/lib/format';
import { issuesOptions, peopleOptions, useAction } from '@/lib/queries';

/** Only what this person may do. The API checks each one again. */
export function Actions({ d }: { d: DeliverableDetail }) {
  const { can } = d;
  const send = (path: string, body: unknown) =>
    request('POST', `/deliverables/${d.id}/${path}`, body);
  const isWaitingForCheck = d.status === 'ready';
  if (!Object.values(can).some(Boolean)) return null;
  return (
    <Section title="What you can do">
      {can.accept && <Accept d={d} />}
      {can.update && (
        <Fold title="Post this week’s update" open>
          <Form
            submit="Post update"
            onSubmit={({ progress, note }) => send('updates', { progress, note })}
          >
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">Will you make the due date?</legend>
              {[
                ['on_track', 'Yes, it’s on track'],
                ['at_risk', 'Not sure, it’s at risk'],
                ['ready', 'It’s finished and ready to check'],
              ].map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 py-1">
                  <input
                    type="radio"
                    name="progress"
                    value={value}
                    required
                    className="size-4 accent-primary"
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <LongField label="Anything to add? (optional)" name="note" maxLength={1000} />
          </Form>
        </Fold>
      )}
      {can.update && d.dueOn && !isWaitingForCheck && d.status !== 'late' && (
        <MoreTime d={d} dueOn={d.dueOn} />
      )}
      {can.block && !d.blockedReason && !isWaitingForCheck && (
        <Fold title="Mark as blocked">
          <Form submit="Mark as blocked" onSubmit={({ reason }) => send('blockers', { reason })}>
            <LongField
              label="What’s in the way?"
              hint="The Tech Lead is asked to help first."
              name="reason"
              required
              maxLength={500}
            />
          </Form>
        </Fold>
      )}
      {can.block && d.openBlockerId && (
        <Form
          submit="It’s no longer blocked"
          variant="outline"
          onSubmit={() => request('DELETE', `/blockers/${d.openBlockerId}`)}
        />
      )}
      {can.complete && <Complete d={d} />}
      {can.decide && !isWaitingForCheck && <Decide d={d} />}
      {can.offer && (
        <Fold
          title={
            d.owner && d.dueOn
              ? 'Offer to someone else, or change the date'
              : 'Choose an owner and a date'
          }
          open={d.acceptance === 'declined' || !d.owner || !d.dueOn}
        >
          <Form
            submit="Send offer"
            onSubmit={({ ownerId, dueOn }) =>
              request('PUT', `/deliverables/${d.id}/offer`, { ownerId, dueOn })
            }
          >
            <PersonField label="Owner" name="ownerId" defaultValue={d.owner?.id} />
            <TextField
              label="Due date"
              name="dueOn"
              type="date"
              required
              defaultValue={d.dueOn ?? undefined}
            />
          </Form>
        </Fold>
      )}
      {can.linkIssues && (
        <Fold title="Link GitHub issues">
          <LinkIssues d={d} />
        </Fold>
      )}
    </Section>
  );
}

function Accept({ d }: { d: DeliverableDetail }) {
  const [declining, setDeclining] = useState(false);
  const respond = (body: unknown) => request('POST', `/deliverables/${d.id}/acceptance`, body);
  const accept = useAction(() => respond({ accept: true }));
  return (
    <div className="grid gap-3 rounded-lg border bg-card p-4">
      <p>
        You’ve been asked to take this on. Only accept it if you expect to finish by the due date.
      </p>
      <FormError error={accept.error} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => accept.mutate(undefined)} disabled={accept.isPending}>
          I’ll do it
        </Button>
        <Button
          variant="outline"
          aria-expanded={declining}
          onClick={() => setDeclining(!declining)}
        >
          I can’t
        </Button>
      </div>
      {declining && (
        <Form
          submit="Send"
          variant="outline"
          onSubmit={({ note }) => respond({ accept: false, note })}
        >
          <LongField
            label="What would work instead?"
            hint="For example, a later date or a smaller piece."
            name="note"
            required
            maxLength={500}
          />
        </Form>
      )}
    </div>
  );
}

function MoreTime({ d, dueOn }: { d: DeliverableDetail; dueOn: string }) {
  const [emergency, setEmergency] = useState(d.extensionsLeft === 0);
  return (
    <Fold title="Ask for more time">
      <Form
        submit="Move my date"
        onSubmit={({ newDate, reason }) =>
          request('POST', `/deliverables/${d.id}/extensions`, {
            kind: emergency ? 'emergency' : 'extension',
            dueOn: newDate,
            ...(!emergency && { reason }),
          })
        }
      >
        <p className="text-sm">
          You have {plural(d.extensionsLeft, 'extension')} left this term, for up to 7 days each.
          Emergencies don’t use one.
        </p>
        <TextField
          label="New date"
          name="newDate"
          type="date"
          required
          min={addDays(dueOn, 1)}
          max={addDays(dueOn, emergency ? 14 : 7)}
        />
        <label className="flex items-center gap-2 py-1">
          <input
            type="checkbox"
            checked={emergency}
            onChange={(event) => setEmergency(event.target.checked)}
            className="size-4 accent-primary"
          />
          This is an emergency
        </label>
        {emergency ? (
          <p className="text-sm text-muted-foreground">
            You don’t need to explain. If you need this more than once in a term, your Project
            Manager checks in privately about your workload. It isn’t a penalty.
          </p>
        ) : (
          <TextField label="Reason" name="reason" required maxLength={500} />
        )}
      </Form>
    </Fold>
  );
}

function Complete({ d }: { d: DeliverableDetail }) {
  const ready = d.status === 'ready';
  const send = (body: unknown) => request('POST', `/deliverables/${d.id}/completion`, body);
  return (
    <Fold title={ready ? 'Check this work' : 'Mark as done'} open={ready}>
      <div className="grid gap-4">
        <p>
          Mark it as done only if you’ve checked that it works. A merged pull request alone isn’t
          enough.
        </p>
        <Form submit="It works" onSubmit={() => send({ done: true })} />
        {ready && (
          <Form
            submit="Send it back"
            variant="outline"
            onSubmit={({ note }) => send({ done: false, note })}
          >
            <LongField label="What’s still missing?" name="note" required maxLength={1000} />
          </Form>
        )}
      </div>
    </Fold>
  );
}

const DECISIONS = [
  { value: 'help', label: 'Get them help' },
  { value: 'cut_scope', label: 'Cut the scope' },
  { value: 'move_date', label: 'Move the date' },
  { value: 'reassign', label: 'Give it to someone else' },
];

function Decide({ d }: { d: DeliverableDetail }) {
  const [kind, setKind] = useState('');
  const needsDate = kind === 'move_date' || kind === 'reassign';
  return (
    <Fold title="Decide what happens next" open={d.needsDecision}>
      <Form
        submit="Save decision"
        onSubmit={({ note, dueOn, ownerId }) =>
          request('POST', `/deliverables/${d.id}/decisions`, {
            kind,
            note,
            ...(needsDate && { dueOn }),
            ...(kind === 'reassign' && { ownerId }),
          })
        }
      >
        <SelectField
          label="Decision"
          options={DECISIONS}
          required
          onChange={(event) => setKind(event.target.value)}
        />
        {kind === 'reassign' && <PersonField label="New owner" name="ownerId" />}
        {needsDate && <TextField label="New date" name="dueOn" type="date" required />}
        <LongField label="What was decided, and why?" name="note" required maxLength={1000} />
      </Form>
    </Fold>
  );
}

export function PersonField({
  label,
  name,
  defaultValue,
}: {
  label: string;
  name: string;
  defaultValue?: string | undefined;
}) {
  return (
    <Load query={useQuery(peopleOptions)} what="the member list">
      {(people) => (
        <SelectField
          label={label}
          name={name}
          required
          defaultValue={defaultValue}
          options={people.map((p) => ({ value: p.id, label: p.name }))}
        />
      )}
    </Load>
  );
}

function LinkIssues({ d }: { d: DeliverableDetail }) {
  const linked = new Set(d.issues.map((i) => i.id));
  return (
    <Load query={useQuery(issuesOptions(d.project.id))} what="this project’s issues">
      {(issues) => {
        const free = issues.filter((i) => !i.deliverableId && !linked.has(i.id));
        const choices = [...d.issues, ...free];
        if (choices.length === 0) return <p>This project has no open issues to link.</p>;
        return (
          <Form
            submit="Save links"
            onSubmit={(values) =>
              request('PUT', `/deliverables/${d.id}/issues`, {
                issueIds: Object.keys(values).map(Number),
              })
            }
          >
            <fieldset className="grid max-h-72 gap-1 overflow-y-auto">
              <legend className="mb-1 text-sm font-medium">Issues that are part of this</legend>
              {choices.map((i) => (
                <label key={i.id} className="flex items-start gap-2 py-1">
                  <input
                    type="checkbox"
                    name={String(i.id)}
                    defaultChecked={linked.has(i.id)}
                    className="mt-1 size-4 shrink-0 accent-primary"
                  />
                  <span className="min-w-0 break-words">
                    {i.label} {i.title}
                  </span>
                </label>
              ))}
            </fieldset>
          </Form>
        );
      }}
    </Load>
  );
}
