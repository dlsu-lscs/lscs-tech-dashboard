import type { Launch, ProjectDetail } from '@lscs/shared';
import { useState } from 'react';
import { Fold, Form, LongField, TextField } from '@/components/Form';
import { Section } from '@/components/Section';
import { Label } from '@/components/ui/label';
import { request } from '@/lib/api';
import { formatDay, formatInstant, plural } from '@/lib/format';

/** When the project launches, what last shipped, and what was merged that nobody confirmed. */
export function Delivery({ p }: { p: ProjectDetail }) {
  const { lastAt, waiting } = p.shipping;
  // Finished or stopped work owes nothing, so there's nothing to show unless something shipped.
  if (p.stage !== 'active' && !lastAt && !waiting && !p.launch) return null;
  return (
    <Section title="Shipping">
      <dl className="grid gap-3 rounded-lg border bg-card px-4 py-3 sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-sm text-muted-foreground">Launch</dt>
          <dd className="break-words">
            <LaunchText isLive={p.liveUrl !== null} launch={p.launch} />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm text-muted-foreground">Last shipped</dt>
          <dd>{lastAt ? formatInstant(lastAt) : 'Nothing confirmed yet'}</dd>
        </div>
      </dl>
      {waiting && <Waiting key={waiting.through} p={p} waiting={waiting} />}
      {p.can.setLaunch && <SetLaunch p={p} />}
    </Section>
  );
}

export function LaunchText({ isLive, launch }: { isLive: boolean; launch: Launch | null }) {
  if (isLive) return 'Live';
  if (!launch) return <span className="text-gold-text">No launch date yet</span>;
  return (
    <>
      <span className={launch.isLate ? 'font-medium text-red-text' : undefined}>
        {formatDay(launch.on)}
        {launch.isLate && ' (late)'}
      </span>
      {launch.timesMoved > 0 && (
        <span className="text-sm text-gold-text">
          {' '}
          · moved {plural(launch.timesMoved, 'time')}, first planned for {formatDay(launch.firstOn)}
        </span>
      )}
    </>
  );
}

function Waiting({
  p,
  waiting,
}: {
  p: ProjectDetail;
  waiting: NonNullable<ProjectDetail['shipping']['waiting']>;
}) {
  const [live, setLive] = useState(true);
  const more = waiting.count - waiting.pulls.length;
  return (
    <div className="grid gap-3 rounded-lg border border-brand/40 bg-card p-4">
      <h3 className="font-medium">
        {plural(waiting.count, 'pull request')} merged to main. Is it live?
      </h3>
      <ul className="grid gap-1 text-sm">
        {waiting.pulls.map((pull) => (
          <li key={pull.id}>
            <a
              href={pull.url}
              target="_blank"
              rel="noreferrer"
              className="break-words underline underline-offset-4"
            >
              {pull.title}
            </a>
          </li>
        ))}
        {more > 0 && <li className="text-muted-foreground">And {more} more.</li>}
      </ul>
      {p.can.edit ? (
        <Form
          submit="Save answer"
          onSubmit={(values) =>
            request('POST', `/projects/${p.id}/releases`, {
              ...values,
              live,
              through: waiting.through,
            })
          }
        >
          <fieldset className="grid gap-2">
            <legend className="sr-only">Is it live?</legend>
            {[
              { value: true, label: 'Yes, I opened it and it works' },
              { value: false, label: 'No, nothing new went live' },
            ].map((option) => (
              <Label key={option.label} className="items-start gap-2 font-normal">
                <input
                  type="radio"
                  name="answer"
                  checked={live === option.value}
                  onChange={() => setLive(option.value)}
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                {option.label}
              </Label>
            ))}
          </fieldset>
          {live && (
            <TextField
              label="Where people can open it"
              name="liveUrl"
              type="url"
              required
              defaultValue={p.liveUrl ?? ''}
            />
          )}
          <LongField
            label="What changed (optional)"
            name="note"
            hint="Everyone in the division can see this."
            maxLength={500}
          />
        </Form>
      ) : (
        <p className="text-sm text-muted-foreground">
          The Project Manager or Tech Lead confirms this.
        </p>
      )}
    </div>
  );
}

function SetLaunch({ p }: { p: ProjectDetail }) {
  const isMove = p.launch !== null;
  return (
    <Fold title={isMove ? 'Move the launch date' : 'Set the launch date'}>
      <Form
        key={p.launch?.on}
        submit={isMove ? 'Move it' : 'Set it'}
        onSubmit={(values) => request('POST', `/projects/${p.id}/launch-dates`, values)}
      >
        <TextField
          label="Launch date"
          hint={
            isMove
              ? 'The first date stays visible.'
              : 'The day people can first use it. After this, only the project’s head or the division head can move it.'
          }
          name="launchOn"
          type="date"
          required
          defaultValue={p.launch?.on ?? ''}
        />
        {isMove && <TextField label="Why is it moving?" name="reason" required maxLength={500} />}
      </Form>
    </Fold>
  );
}
