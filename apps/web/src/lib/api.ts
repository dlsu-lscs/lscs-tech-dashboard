import type { Problem } from '@lscs/shared';

/** The API writes these messages for users, so they're safe to show. */
export class ApiError extends Error {
  readonly status: number;
  readonly fields: Record<string, string>;
  constructor(problem: Problem) {
    super(problem.title);
    this.status = problem.status;
    this.fields = problem.fields ?? {};
  }
}

const isProblem = (body: unknown): body is Problem =>
  typeof body === 'object' && body !== null && 'title' in body && 'status' in body;

export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    method,
    ...(body !== undefined && {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (response.status === 204) return undefined as T;
  const parsed: unknown = await response.json().catch(() => null);
  if (response.ok) return parsed as T;
  throw isProblem(parsed)
    ? new ApiError(parsed)
    : new Error(`${method} ${path} failed: ${response.status}`);
}

export const get = <T>(path: string) => request<T>('GET', path);

/** Shows the API's own message, or a general one when we never got an answer. */
export const messageFor = (error: unknown) =>
  error instanceof ApiError ? error.message : 'We couldn’t reach the dashboard. Please try again.';
