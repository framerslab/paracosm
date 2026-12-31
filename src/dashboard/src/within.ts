/**
 * A read that may not take for ever. A browser gives a request no time limit
 * of its own, so a connection that goes quiet leaves a view on its blocks for
 * good. {@link within} fails such a read, and the view says so and offers
 * Retry as for any other failure.
 *
 * It is for the short answers a view opens on (a list, a scenario). A run's
 * whole recording may well take longer on a slow line, so its views count the
 * wait instead (components/shared/Loading.tsx) and never cut the read.
 *
 * @module paracosm/dashboard/within
 */
import { whenAborted } from './earlyAnswers';

/** How long such a read may take, its body included: as long as a wait stands before it offers Retry. */
export const READ_DEADLINE_MS = 15_000;

/**
 * What `read` answers, or its failure once it has taken `ms`. `read` is given
 * a signal that aborts then, or with the caller's own `signal`, and need not
 * listen to it: the wait ends either way.
 */
export async function within<Answer>(
  read: (signal: AbortSignal) => Promise<Answer>,
  { ms = READ_DEADLINE_MS, signal }: { ms?: number; signal?: AbortSignal } = {},
): Promise<Answer> {
  signal?.throwIfAborted();
  const bounded = new AbortController();
  const leave = () => bounded.abort(signal?.reason);
  signal?.addEventListener('abort', leave, { once: true });
  const timer = setTimeout(() => bounded.abort(new DOMException('The answer took too long.', 'TimeoutError')), ms);
  try {
    return await Promise.race([read(bounded.signal), whenAborted(bounded.signal)]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', leave);
  }
}
