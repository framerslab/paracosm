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
  /** Running the same twin again may work: not for a key the provider refused or credits that are spent. */
  again: boolean;
  /** The provider's own error, where that is the cause. */
  providerError?: { kind?: unknown; provider?: unknown };
}

/** How the route opens the words of an engine that threw: for a run with a change, and for one with none. */
const ENGINE_FAILED = /^(?:Intervention run|The run with no change) failed:\s*/i;

/** Whether a failure's words are the engine's own: the server had opened the run, so it was not refused. */
export const engineFailed = (message: string): boolean => ENGINE_FAILED.test(message);

/**
 * The cause of a failure from the sentence the twin's tab says of it above
 * Start: the engine's own words without the route's opening, or a connection
 * that never reached the server. A run the server refused is said there
 * alone, and never stands on Watch.
 */
export function failureCause(message: string): string {
  const said = message.replace(ENGINE_FAILED, '').trim();
  if (!said) return 'the server gave no reason.';
  if (/^Could not reach the server\b/.test(said)) return 'Could not reach the server.';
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
