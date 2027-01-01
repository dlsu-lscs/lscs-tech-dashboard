import type {
  AdminPerson,
  DeliverableDetail,
  DeliverableSummary,
  FollowUp,
  Integration,
  IssueRef,
  Me,
  ProjectDetail,
  Projects,
  SprintOverview,
  Teams,
} from '@lscs/shared';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { get } from './api';

export interface PersonOption {
  id: string;
  name: string;
  canBeHead: boolean;
}

export const meOptions = queryOptions({ queryKey: ['me'], queryFn: () => get<Me>('/me') });
export const attentionOptions = queryOptions({
  queryKey: ['attention'],
  queryFn: () => get<DeliverableSummary[]>('/attention'),
});
export const teamsOptions = queryOptions({
  queryKey: ['teams'],
  queryFn: () => get<Teams>('/teams'),
});
export const projectsOptions = queryOptions({
  queryKey: ['projects'],
  queryFn: () => get<Projects>('/projects'),
});
export const projectOptions = (slug: string) =>
  queryOptions({
    queryKey: ['projects', slug],
    queryFn: () => get<ProjectDetail>(`/projects/${encodeURIComponent(slug)}`),
  });
/** Every project, or only one. */
export const sprintsOptions = (slug?: string) =>
  queryOptions({
    queryKey: ['sprints', slug ?? 'all'],
    queryFn: () =>
      get<SprintOverview>(slug ? `/sprints?project=${encodeURIComponent(slug)}` : '/sprints'),
  });
export const issuesOptions = (projectId: string) =>
  queryOptions({
    queryKey: ['issues', projectId],
    queryFn: () =>
      get<(IssueRef & { deliverableId: string | null })[]>(`/projects/${projectId}/issues`),
  });
export const deliverableOptions = (id: string) =>
  queryOptions({
    queryKey: ['deliverables', id],
    queryFn: () => get<DeliverableDetail>(`/deliverables/${encodeURIComponent(id)}`),
  });
export const peopleOptions = queryOptions({
  queryKey: ['people'],
  queryFn: () => get<PersonOption[]>('/people'),
});
export const followUpsOptions = queryOptions({
  queryKey: ['follow-ups'],
  queryFn: () => get<FollowUp[]>('/follow-ups'),
});
export const examModesOptions = queryOptions({
  queryKey: ['exam-modes'],
  queryFn: () => get<{ id: string; startsOn: string; endsOn: string }[]>('/exam-modes'),
});
export const adminPeopleOptions = queryOptions({
  queryKey: ['admin', 'people'],
  queryFn: () => get<AdminPerson[]>('/admin/people'),
});
export const integrationsOptions = queryOptions({
  queryKey: ['admin', 'integrations'],
  queryFn: () => get<Integration[]>('/admin/integrations'),
});

/** Runs a change, then reloads what's on screen, since one change can affect several lists. */
export function useAction<T>(run: (input: T) => Promise<unknown>, onDone?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      onDone?.();
    },
  });
}
