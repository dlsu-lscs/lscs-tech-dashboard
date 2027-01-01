'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { newDeliverable, type NewStory, type ProjectDetail } from '@lscs/shared';
import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Fold, FormError } from '@/components/Form';
import { Load } from '@/components/Load';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { request } from '@/lib/api';
import { peopleOptions, useAction, type PersonOption } from '@/lib/queries';

type Values = z.input<typeof newDeliverable>;
type Name = keyof typeof EMPTY;
const EMPTY = { title: '', ownerId: '', headId: '', dueOn: '' };
const PROBLEM: Record<Name, string> = {
  title: 'Say what will be finished.',
  ownerId: 'Choose one owner.',
  headId: 'Choose the head who steps in if the team can’t settle it.',
  dueOn: 'Choose a due date.',
};

/** With a story from GitHub, its title is filled in and its issues are linked. */
export function NewDeliverable({ project, story }: { project: ProjectDetail; story?: NewStory }) {
  return (
    <Fold title={story ? 'Add to the dashboard' : 'Add a deliverable'}>
      <Load query={useQuery(peopleOptions)} what="the member list">
        {(people) => <DeliverableForm project={project} people={people} story={story} />}
      </Load>
    </Fold>
  );
}

function DeliverableForm({
  project,
  people,
  story,
}: {
  project: ProjectDetail;
  people: PersonOption[];
  story?: NewStory | undefined;
}) {
  const id = useId();
  const start: Values = {
    ...EMPTY,
    headId: project.head?.id ?? '',
    ...(story && {
      title: story.title,
      ownerId: story.ownerId ?? '',
      dueOn: story.dueOn ?? '',
      issueIds: story.issues.map((issue) => issue.id),
    }),
  };
  const { register, handleSubmit, reset, formState } = useForm<Values>({
    resolver: zodResolver(newDeliverable),
    defaultValues: start,
  });
  const add = useAction(
    (values: Values) => request('POST', `/projects/${project.id}/deliverables`, values),
    () => reset(start),
  );
  const props = (name: Name) => ({
    id: `${id}-${name}`,
    'aria-invalid': Boolean(formState.errors[name]),
    'aria-describedby': formState.errors[name] ? `${id}-${name}-error` : undefined,
    ...register(name),
  });
  const problem = (name: Name) =>
    formState.errors[name] && (
      <p id={`${id}-${name}-error`} className="text-sm text-destructive">
        {PROBLEM[name]}
      </p>
    );
  const choices = (options: PersonOption[]) => [
    <option key="" value="" disabled>
      Choose one
    </option>,
    ...options.map((p) => (
      <option key={p.id} value={p.id}>
        {p.name}
      </option>
    )),
  ];
  return (
    <form
      noValidate
      className="grid max-w-2xl gap-3"
      onSubmit={(event) => void handleSubmit((values) => add.mutate(values))(event)}
    >
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-title`}>What will people be able to do?</Label>
        <Input placeholder="Students can sign in" {...props('title')} />
        {problem('title')}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-ownerId`}>Owner</Label>
        <NativeSelect {...props('ownerId')}>{choices(people)}</NativeSelect>
        {problem('ownerId')}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-headId`}>Head</Label>
        <NativeSelect {...props('headId')}>
          {choices(people.filter((p) => p.canBeHead))}
        </NativeSelect>
        {problem('headId')}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-dueOn`}>Due date</Label>
        <Input type="date" {...props('dueOn')} />
        {problem('dueOn')}
      </div>
      <p className="text-sm text-muted-foreground">The owner has to accept it before it counts.</p>
      <FormError error={add.error} />
      <div>
        <Button type="submit" disabled={add.isPending}>
          {add.isPending ? 'Sending…' : 'Ask them to take it on'}
        </Button>
      </div>
      {add.isSuccess && <p role="status">Sent. They’ll be asked to accept it.</p>}
    </form>
  );
}
