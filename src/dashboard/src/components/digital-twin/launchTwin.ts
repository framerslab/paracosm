/**
 * Starts a digital twin's run and hands what comes of it to the page: the
 * run Start starts on the Digital twin tab, and the run of the same subject
 * with no change (twinBaseline.ts).
 *
 * One start is one run: a run key and its token made here, the page told of
 * them before the request goes out (App.tsx clears the run it showed, follows
 * the new one on the event stream and opens Watch), one
 * POST /api/quickstart/simulate-intervention, and its artifact, or why there
 * is none. A run the server refused, or one that failed, comes back as the
 * sentence the band says above Start, and the page is told which it was: a
 * refused one takes the visitor back to the tab, a failed one stands on Watch.
 *
 * @module paracosm/dashboard/digital-twin/launchTwin
 */
import type { RunArtifact } from '../../../../engine/schema/index.js';
import { emitLaunched } from '../../scenario-sync.js';
import { newRunToken } from '../../tab-run.js';
import { modelCallFields, readTabKeyOverrides } from '../../hooks/useLastLaunchConfig.js';
import { sessionProviderKeys, visitorKeyTransportError } from '../settings/sessionProviderKeys.js';
import { safeLocalStorage, twinLaunch, type LaunchFailureInput, type TwinLaunch } from '../quickstart/first-screen/effectiveLaunch.js';
import { FAILURE_WORDS, classifyLaunchFailure, formatResetTime, type LaunchFailureKind } from '../quickstart/first-screen/launchFailure.js';
import { readLimitScope, type LimitScope, type ServerFacts } from '../quickstart/first-screen/useServerFacts.js';
import { atLimitReset } from '../quickstart/first-screen/words.js';
import type { TwinRunFacts, TwinRunRequest } from './twin-run.js';
import { engineFailed } from './twinFailure.js';

/** What a run's request says of the run: its subject, its change or the run it is a baseline for, its world, decider, turns and seed. */
export type TwinRequest = TwinRunRequest & { subject: object } & ({ intervention: object; baselineOf?: undefined } | { intervention?: undefined; baselineOf: string });

/** What Watch shows of the run from its start: its subject and its change, or none, with its world and its decider. */
export interface TwinOnWatch {
  subject: { id: string; name: string; profile?: Record<string, unknown> };
  /**
   * The change, and with it the run's world, its decider and how long the
   * change lasts against its turns (`run`).
   */
  intervention: { id: string; name: string; description: string; duration?: { value: number; unit: string }; run?: TwinRunFacts };
}

/** A digital twin's run, ready to start. */
export interface TwinRunToStart {
  request: TwinRequest;
  watch: TwinOnWatch;
}

/** What the page (App.tsx) does with a run it starts. */
export interface TwinPage {
  /** Told of the run before its request goes out, with the key and the token this tab's stream follows it by. */
  onRunStart?: (payload: TwinOnWatch & { runKey: string; runToken: string }) => void | Promise<void>;
  /** Told the run's launch as its request goes out: the run's key and who pays, read from the provider keys that request posts. */
  onLaunch?: (launch: TwinLaunch) => void;
  /** The run's artifact, with the key the run was started under and the run key the answer names (null when it names none). */
  onResult: (artifact: RunArtifact, runKey: string, acknowledged: string | null) => void;
  /**
   * Returns false when the page has left the run and its failure should stay
   * silent. `refused` where the server would not start the run: nothing of it
   * is on Watch, and the tab says why above Start. `failure` is the same
   * failure by its kind, as the start is handed it.
   */
  onError?: (message: string, runKey: string, refused: boolean, failure: TwinFailure) => boolean | void;
  /**
   * Told that the run's answer never came from Paracosm: the connection
   * dropped, or a proxy in front of the server gave up on a long run. Where
   * the page goes on with the run from its stream, a promise of what the run
   * came to there: null, or the words of its failure, which the page has said.
   * Null where it cannot, and the run is reported as failed.
   */
  onAnswerLost?: (runKey: string) => Promise<string | null> | null;
}

/** Why a run did not start, or did not finish: its kind, the sentence for above Start, and the day's reset where the limit was met. */
export interface TwinFailure {
  kind: LaunchFailureKind | 'key_refused';
  words: string;
  resetAt?: number;
  scope?: LimitScope;
  /** The first run of a baseline has one already: saved, by its session's id, or under way (null). Absent for any other failure. */
  baseline?: { savedId: string | null };
}

/** The baseline a refusal says a first run has already (src/server/services/twin-baseline.ts); undefined for any other answer. */
function baselineThere({ status, body }: LaunchFailureInput): TwinFailure['baseline'] {
  if (status !== 409) return undefined;
  if (body?.code === 'baseline_running') return { savedId: null };
  return body?.code === 'baseline_exists' && typeof body.savedId === 'string' ? { savedId: body.savedId } : undefined;
}

/** Where a twin's model calls go, as Settings says now: a model on this machine, else the visitor's own key. */
export const twinCallFields = () => modelCallFields(sessionProviderKeys(readTabKeyOverrides()), safeLocalStorage());

/** A run key. crypto.randomUUID exists only in a secure context, and a server on a LAN address is not one. */
function newRunKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

const pageOnline = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

/**
 * A twin's failure as the band says it: Simulation's sentences for no
 * connection, a busy server and every run slot in use, the day's reset time
 * where the limit was met, and the server's own sentence for the rest, which
 * says what to change (a world it no longer holds, a model that is not
 * running). A free run is told none that asks for an API key.
 */
export function twinFailure(input: LaunchFailureInput, who: TwinLaunch['payer'], online: boolean = pageOnline()): TwinFailure {
  // A page that has lost its connection since says so of a request with no answer alone.
  const { kind } = classifyLaunchFailure({ ...input, online: online || input.status !== undefined });
  const free = who === 'host' || who === 'unknown';
  if (kind === 'limit' && free) {
    const named = input.body?.resetAt;
    const resetAt = typeof named === 'number' && Number.isInteger(named) && named > 0 ? named : undefined;
    const scope = readLimitScope(input.body?.scope);
    return {
      kind,
      words: atLimitReset(resetAt === undefined ? undefined : formatResetTime(resetAt) || undefined, scope),
      ...(resetAt === undefined ? {} : { resetAt }),
      ...(scope ? { scope } : {}),
    };
  }
  if (who === 'own' && (input.status === 401 || input.status === 403)) return { kind: 'key_refused', words: FAILURE_WORDS.key_refused };
  const said = typeof input.body?.error === 'string' ? input.body.error.trim() : '';
  const baseline = baselineThere(input);
  if (kind === 'limit' || kind === 'other' || (kind === 'busy' && !free)) return { kind: 'other', words: said || FAILURE_WORDS.other, ...(baseline ? { baseline } : {}) };
  return { kind, words: FAILURE_WORDS[kind] };
}

/**
 * Starts the run and waits for its answer, or for the end its stream brings
 * where the answer was lost. Null once the page has the run's end, or has left
 * the run. Else why there is no run to show, which the page was told too.
 *
 * `facts` is read when the request goes out: the server may have answered
 * since the press.
 */
export async function launchTwin(run: TwinRunToStart, page: TwinPage, facts: () => Pick<ServerFacts, 'adminConfig'> | null): Promise<TwinFailure | null> {
  const runKey = newRunKey();
  const runToken = newRunToken();
  let who: TwinLaunch['payer'] = 'unknown';
  const failed = (input: LaunchFailureInput): TwinFailure | null => {
    const failure = twinFailure(input, who);
    // The engine's own failure is of a run the server had opened, and one that never reached the server got no answer to be refused by.
    const refused = !input.networkError && !engineFailed(failure.words);
    return page.onError?.(failure.words, runKey, refused, failure) === false ? null : failure;
  };
  /** What a run whose answer was lost came to on its stream, or why it is a failure where the page cannot follow it. */
  const lost = async (input: LaunchFailureInput): Promise<TwinFailure | null> => {
    const ended = page.onAnswerLost?.(runKey);
    if (!ended) return failed(input);
    const why = await ended;
    return why === null ? null : { kind: 'other', words: why };
  };
  try {
    // Wait for the previous run's reset so its /clear cannot stop this run.
    await page.onRunStart?.({ runKey, runToken, ...run.watch });

    // The keys may have been removed in Settings while /clear was out.
    const modelFields = twinCallFields();
    if (visitorKeyTransportError(modelFields)) return failed({ visitorKeyTransport: true });
    // Who pays is this request's own: read from the keys it posts, held with the run's key.
    const launch = twinLaunch(facts() ?? { adminConfig: { status: 'loading' as const } }, runKey, modelFields);
    who = launch.payer;
    page.onLaunch?.(launch);
    const res = await fetch('/api/quickstart/simulate-intervention', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...run.request, runKey, runToken, ...modelFields }),
    }).catch(() => undefined);
    if (!res) return await lost({ networkError: true });
    if (!res.ok) {
      const body = await res.json().catch(() => undefined) as Record<string, unknown> | null | undefined;
      // A 5xx with no word of Paracosm's own is a proxy's: the run can be going on behind it.
      if (typeof body?.error !== 'string' && res.status >= 500) return await lost({ status: res.status });
      return failed({ status: res.status, body: body ?? undefined });
    }
    // A run on a model on this machine answers 200 as it starts, so its failure comes in the body.
    const body = await res.json().catch(() => undefined) as { artifact?: RunArtifact; error?: unknown; visitorId?: string; runKey?: unknown } | null | undefined;
    // An answer cut in its body is lost as well.
    if (body === undefined) return await lost({ status: res.status });
    if (!body?.artifact) return failed({ status: res.status, body: body ? { error: body.error } : undefined });
    emitLaunched(window, body);
    page.onResult(body.artifact, runKey, typeof body.runKey === 'string' ? body.runKey : null);
    return null;
  } catch {
    return failed({});
  }
}
