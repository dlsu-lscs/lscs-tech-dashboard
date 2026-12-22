import type { Problem } from '@lscs/shared';
import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

/** An error whose message is safe and useful to show to the user. */
export class AppError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export const notFound = () => new AppError(404, 'We couldn’t find that.');
export const forbidden = () => new AppError(403, 'You don’t have permission to do that.');
export const conflict = (message: string) => new AppError(409, message);

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  const requestId = String(res.locals.requestId);
  const send = (status: number, title: string, fields?: Problem['fields']) => {
    const problem: Problem = { title, status, requestId, ...(fields && { fields }) };
    res.status(status).type('application/problem+json').send(JSON.stringify(problem));
  };

  if (error instanceof AppError) return send(error.status, error.message);
  if (error instanceof ZodError) {
    const fields = Object.fromEntries(error.issues.map((i) => [i.path.join('.'), i.message]));
    return send(400, 'Some of that isn’t valid.', fields);
  }
  // Express's own errors, such as a body that isn't JSON or a badly encoded URL.
  const status = (error as { status?: unknown }).status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return send(status, 'We couldn’t read that request.');
  }
  // The driver's message can contain member data, so only the kind of error is logged.
  const cause = (error as { cause?: { code?: string } }).cause;
  const stack =
    error instanceof Error
      ? error.stack
          ?.split('\n')
          .filter((l) => l.startsWith('    at'))
          .slice(0, 6)
      : [];
  console.error(
    JSON.stringify({
      level: 'error',
      requestId,
      method: req.method,
      path: req.route?.path,
      name: error?.name,
      code: cause?.code,
      stack,
    }),
  );
  send(500, 'Something went wrong on our side. Please try again.');
};
