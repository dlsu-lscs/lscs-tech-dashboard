export type Fetch = typeof fetch;

/** Every call to another service goes through here, so none can hang. */
export const withTimeout =
  (fetchFn: Fetch, ms = 5000): Fetch =>
  (input, init) =>
    fetchFn(input, {
      ...init,
      signal: init?.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(ms)])
        : AbortSignal.timeout(ms),
    });
