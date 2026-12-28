/**
 * The key on a twin's Result that runs its subject with no change: what it
 * says before it is pressed, its press, and what a press that brought no run
 * leaves under it.
 *
 * The run is a run of its own, started as Start starts one (launchTwin.ts),
 * counted and paid for the same way, so the line under the key is Start's own
 * sentences for whoever pays: one of today's free runs with the day's count,
 * the visitor's key, or the server's. It says nothing of adding a key.
 *
 * A press is taken once. The visitor's list and the day's count are read again
 * first, so a run another tab has finished since is shown and not run twice,
 * and none is asked for that the day has no room for. The server holds the
 * same line for two presses at one moment
 * (src/server/services/twin-baseline.ts).
 *
 * @module paracosm/dashboard/digital-twin/useBaselineStart
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { savedSessions } from '../../hooks/useSessions';
import { hostCountLine } from '../quickstart/first-screen/StartBand';
import { keyProviderName, payer, readLaunchSettings, safeLocalStorage, type Payer } from '../quickstart/first-screen/effectiveLaunch';
import { formatResetTime } from '../quickstart/first-screen/launchFailure';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { limitScope, noFreeRunLeft, useServerFacts, type ServerFacts } from '../quickstart/first-screen/useServerFacts';
import {
  CHECKING_FREE_RUNS, NOTICE_SERVER, NO_CHANGE_OFFLINE, NO_CHANGE_UNDER_WAY, TAKES_A_FREE_RUN, atLimitReset, otherPayerLine, ownKeyPays,
} from '../quickstart/first-screen/words';
import { visitorKeyTransportError } from '../settings/sessionProviderKeys';
import { launchTwin, twinCallFields, type TwinPage, type TwinRunToStart } from './launchTwin';
import { baselineRefusal, savedBaselineOf } from './twinBaseline';
import { engineFailed } from './twinFailure';

/** While a baseline runs in another tab, the visitor's list is read again after this long, until it is saved. */
const UNDER_WAY_READ_MS = 5_000;

/** That wait ends after this long: a run that was stopped or failed over there is never saved. */
const UNDER_WAY_WAIT_MS = 15 * 60_000;

/** A saved twin that can have a run of its subject with no change, ready to start. */
export interface FirstRun {
  /** Its saved session. */
  id: string;
  run: TwinRunToStart;
}

/** What the page does with a press. */
export interface BaselinePage {
  /** The page's own handling of a run it starts, for a baseline of the saved run `firstId`. */
  runs: (firstId: string) => TwinPage;
  /** A press brought no run: the first run's Result is what the page shows. */
  notStarted: (firstId: string) => void;
  /** There is a saved one already: the page opens it. */
  saved: (savedId: string) => void;
  /** Whether the page is on that first run, or on a baseline of it that failed. False once the visitor has gone on to another. */
  isOn: (firstId: string) => boolean;
}

/** The key as it stands under one first run's Result. */
export interface BaselineKey {
  active: boolean;
  /** What the run costs and who pays, or why the key is inactive. */
  line: string;
  refusal: string | null;
  /** True once after a press that brought no run. */
  takesFocus: () => boolean;
}

/** Who pays for a run started now, null while the server has not said whether it is the hosted demo, and the provider of the visitor's key. */
function payerNow(facts: Pick<ServerFacts, 'adminConfig'>): { who: Payer | null; provider?: string } {
  const settings = readLaunchSettings(safeLocalStorage());
  const who = payer(facts, settings.overrides);
  if (who === 'own') return { who, provider: keyProviderName(settings) };
  return { who: facts.adminConfig.status === 'ready' ? who : null };
}

/** The line under the key, and whether the key takes a press: none while one is `checking`. `first` is who paid for the first run. */
function costLine(facts: ServerFacts, online: boolean, checking: boolean, first: Payer): Pick<BaselineKey, 'active' | 'line'> {
  const { who, provider } = payerNow(facts);
  const waits = (line: string) => ({ active: false, line });
  if (!online) return waits(NO_CHANGE_OFFLINE);
  const { rateLimit } = facts;
  if (who === null || who === 'host' && (checking || rateLimit.status === 'loading')) return waits(CHECKING_FREE_RUNS);
  if (who !== first) return waits(otherPayerLine(first, who));
  if (who === 'own') return { active: !checking, line: ownKeyPays(provider) };
  if (who === 'server') return { active: !checking, line: NOTICE_SERVER };
  if (noFreeRunLeft(facts)) {
    const resetAt = rateLimit.status === 'ready' ? rateLimit.answer?.resetAt : undefined;
    return waits(atLimitReset(resetAt === undefined ? undefined : formatResetTime(resetAt) || undefined, limitScope(facts)));
  }
  const count = hostCountLine(rateLimit);
  return { active: true, line: rateLimit.status === 'unlimited' ? count : `${TAKES_A_FREE_RUN} ${count}` };
}

/**
 * The start of a baseline, for the page that shows twins. `shown` is the
 * first run on screen that can have one, by its saved session, with who paid
 * for it; null while there is none.
 */
export function useBaselineStart(page: BaselinePage, shown: { id: string; payer: Payer } | null): {
  start: (first: FirstRun) => Promise<void>;
  key: BaselineKey | null;
} {
  const facts = useServerFacts();
  const online = useOnline();
  const factsNow = useRef(facts);
  factsNow.current = facts;
  const pageNow = useRef(page);
  pageNow.current = page;
  const pressed = useRef(false);
  // Each start's place: the request of a run the visitor stopped can still be out when they press again.
  const starts = useRef(0);
  const [checking, setChecking] = useState(false);
  const [refusal, setRefusal] = useState<{ id: string; words: string; underWay: boolean } | null>(null);
  const focusOwed = useRef(false);

  const start = useCallback(async ({ id, run }: FirstRun): Promise<void> => {
    if (pressed.current) return;
    pressed.current = true;
    starts.current += 1;
    const place = starts.current;
    focusOwed.current = false;
    setRefusal(null);
    const notStarted = (words: string | null, underWay = false): void => {
      focusOwed.current = true;
      if (words !== null) setRefusal({ id, words, underWay });
    };
    try {
      const unsendable = visitorKeyTransportError(twinCallFields());
      if (unsendable) {
        pageNow.current.notStarted(id);
        notStarted(unsendable);
        return;
      }
      setChecking(true);
      const host = payerNow(factsNow.current).who === 'host';
      const [, count] = await Promise.all([savedSessions.refresh(), host ? factsNow.current.rateLimit.refresh() : null]);
      if (!pageNow.current.isOn(id)) return;
      const there = savedBaselineOf(savedSessions.getSnapshot().sessions, id);
      if (there) {
        pageNow.current.saved(there.id);
        return;
      }
      if (count?.status === 'ready' && count.answer?.remaining === 0) {
        // The line under the key says so itself, with when the runs come back.
        pageNow.current.notStarted(id);
        notStarted(null);
        return;
      }
      setChecking(false);
      const launched = launchTwin(run, pageNow.current.runs(id), () => factsNow.current);
      // The page shows the new run from here, which has no such key; the next press is one after it was stopped or failed.
      pressed.current = false;
      const failed = await launched;
      if (failed?.kind === 'limit') factsNow.current.markLimitMet(failed.resetAt, failed.scope);
      // A refused run gives its free run back, and one that ended spent it.
      if (host) void factsNow.current.rateLimit.refresh();
      // The engine's own failure stands on Watch with the turns that arrived.
      if (failed === null || engineFailed(failed.words)) return;
      if (failed.baseline) void savedSessions.refresh();
      if (failed.baseline?.savedId) return;
      notStarted(failed.kind === 'limit' ? null : failed.baseline ? NO_CHANGE_UNDER_WAY : baselineRefusal(failed), failed.baseline !== undefined);
    } finally {
      if (place === starts.current) {
        pressed.current = false;
        setChecking(false);
      }
    }
  }, []);

  // One that another tab runs shows here once it is saved: the list is read until it holds it, while this page is on its first run.
  const waitsFor = refusal?.underWay === true && refusal.id === shown?.id ? refusal.id : null;
  useEffect(() => {
    if (waitsFor === null) return;
    const timer = window.setInterval(() => { if (document.visibilityState !== 'hidden') void savedSessions.refresh(); }, UNDER_WAY_READ_MS);
    const over = window.setTimeout(() => setRefusal(null), UNDER_WAY_WAIT_MS);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(over);
    };
  }, [waitsFor]);

  const takesFocus = useCallback((): boolean => {
    const owed = focusOwed.current;
    focusOwed.current = false;
    return owed;
  }, []);

  return {
    start,
    key: shown === null ? null : {
      ...costLine(facts, online, checking, shown.payer),
      refusal: refusal?.id === shown.id ? refusal.words : null,
      takesFocus,
    },
  };
}
