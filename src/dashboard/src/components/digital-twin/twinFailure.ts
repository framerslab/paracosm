/**
 * Why a digital twin's run failed, in the words Watch writes where the run
 * was: the turn it stopped at, or that it did not start, then its cause.
 * DOM-free, so it runs under node:test.
 *
 * @module paracosm/dashboard/digital-twin/twinFailure
 */

/** A run of the page's own that failed: it stands on Watch until the visitor leaves it or another run takes its place. */
export interface TwinFailure {
  runKey: string;
  /** The server's stream had named the run, so the turns that arrived are its own. False for a run that never opened. */
  opened: boolean;
  /** What went wrong, as the sentence's end. */
  cause: string;
  /** Running the same twin again may work: not for a refused key, spent credits or a day with no run left. */
  again: boolean;
  /** The provider's own error, where that is the cause. */
  providerError?: { kind?: unknown; provider?: unknown };
}

/** The answers after which the same press would be refused again: no key, a refused one, and no run left. */
const NO_RETRY: ReadonlySet<number> = new Set([401, 402, 403, 429]);

/** Whether the same twin may run after the server answered `status`. */
export function mayRunAgain(status: number): boolean {
  return !NO_RETRY.has(status);
}

/**
 * The cause of a failure from the sentence the twin's card shows of it: the
 * server's own words without the route's opening, or a connection that never
 * reached it.
 */
export function failureCause(message: string): string {
  const said = message.replace(/^Intervention run failed:\s*/i, '').trim();
  if (!said) return 'the server gave no reason.';
  if (/^Paracosm could not reach the server\b/.test(said)) return 'Could not reach the server.';
  if (/^The run failed on the server\b/.test(said)) return 'the server ended it with an error.';
  return /[.!?]$/.test(said) ? said : `${said}.`;
}

/** The cause of a run its model provider ended, and whether the same twin may run again. */
export function providerFailure(error: { kind?: unknown; provider?: unknown }): Pick<TwinFailure, 'cause' | 'again' | 'providerError'> {
  const providerError = { kind: error.kind, provider: error.provider };
  switch (error.kind) {
    case 'auth': return { cause: 'the model provider refused the API key.', again: false, providerError };
    case 'quota': return { cause: 'the model provider ran out of credits.', again: false, providerError };
    case 'rate_limit': return { cause: 'the model provider took no more calls for now.', again: true, providerError };
    default: return { cause: 'the model provider did not answer.', again: true, providerError };
  }
}

/** The failure as one sentence, with the last turn that arrived: "The run stopped at turn 2: the model provider did not answer." */
export function failureLine(failure: Pick<TwinFailure, 'opened' | 'cause'>, lastTurn: number): string {
  if (!failure.opened) return `The run did not start: ${failure.cause}`;
  return lastTurn > 0 ? `The run stopped at turn ${lastTurn}: ${failure.cause}` : `The run stopped before the first turn: ${failure.cause}`;
}
