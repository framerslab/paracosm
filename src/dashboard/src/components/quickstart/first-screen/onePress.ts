/**
 * A first run in one press. The landing page's run keys and a shared
 * /sim/scenario/<id> link carry `start=1`: the page opens on Watch, and the
 * Run tab, which stays mounted out of view, starts the run itself, as one
 * press of its Start would. A typed what-if is compiled first, with no
 * press of Compile, and the compile is the run's first stage on Watch.
 *
 * With no free run left the press plays a saved run on Watch from turn 1:
 * the server's example run of that scenario, else its Mars Genesis one,
 * with a line that says so. A run that cannot start says why on Watch and
 * offers the same saved run.
 *
 * A run on the host's keys (a free run) starts from any address that
 * carries `start=1`, a shared link included. A run on the visitor's own key
 * or on a self-hosted server's keys starts at once only after a run key's
 * press in this tab on the home page; an address that arrives any other way
 * asks on Watch first, so a link alone spends no one's key. An address whose
 * scenario did not load starts nothing, and a press nothing acts on within
 * 30 seconds is said on Watch.
 *
 * The address keeps `start=1` until the run is under way or has given way
 * to a saved run, so the reload that loads a compiled what-if starts it; it
 * is then dropped, so a reload of Watch starts nothing.
 *
 * @module paracosm/dashboard/quickstart/first-screen/onePress
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { sendEvent } from '../../../analytics/send';
import { INSTEAD_WHAT_IF_PARAM } from './insteadAddress';
import { DEMO_RUNS_USED_UP, OWN_KEY_STARTS } from './words';

/** The address parameter a run key sets: `start=1`. */
export const ONE_PRESS_PARAM = 'start';
/** The scenario a run key's saved run falls back to when its own scenario has none. */
const FALLBACK_SCENARIO = 'mars-genesis';
/** The address value that marks a saved run played in place of a run: no free run was left. */
export const INSTEAD_NO_FREE_RUN = 'no_free_run';
/** The same, where the limit met was the demo's across every address. */
export const INSTEAD_DEMO_LIMIT = 'demo_limit';

/** What Watch shows from the press until the run draws. */
export type OnePressStage =
  | { kind: 'idle' }
  | { kind: 'starting' }
  /** The scenario is being built from the visitor's what-if, whose words Watch shows beside it. */
  | { kind: 'compiling'; whatIf?: string | null }
  /** The run would use the visitor's own key or this server's keys, and no run key was pressed in this tab: Watch asks first. */
  | { kind: 'confirm'; action: OnePressAction; payer: 'own' | 'server' }
  | { kind: 'failed'; words: string; savedRun: string | null };

/** What a press goes on to do: start the loaded scenario, or compile the what-if in the address first. */
export type OnePressAction = 'start' | 'compile';

/** A saved run the server offers every visitor (GET /sessions/examples), as a run key's fallback reads it. */
export interface SavedRun {
  id: string;
  /** When it was saved, in milliseconds since 1970. */
  createdAt?: number;
  scenarioId?: string;
  scenarioName?: string;
  turns?: number;
}

/** Whether an address asks for a run to start on arrival. */
export function asksOnePress(href: string): boolean {
  try {
    return new URL(href).searchParams.get(ONE_PRESS_PARAM) === '1';
  } catch {
    return false;
  }
}

/**
 * The address a run key's press opens, as the page first shows it: Watch,
 * where the run starts. Null for any other address, for the Run tab's
 * Digital twin side and for a saved run's replay.
 */
export function onePressWatchHref(href: string): string | null {
  if (!asksOnePress(href)) return null;
  const url = new URL(href);
  if (url.searchParams.get('make') === 'twin' || url.searchParams.has('replay')) return null;
  url.searchParams.set('tab', 'sim');
  return url.toString();
}

/** The address without `start`. */
export function withoutOnePress(href: string): string {
  const url = new URL(href);
  url.searchParams.delete(ONE_PRESS_PARAM);
  return url.toString();
}

/**
 * The saved run a run key plays in place of a run: the example of the
 * scenario asked for, else the Mars Genesis one, else the first the server
 * lists. `fallback` is true when it is not of the scenario asked for.
 */
export function chooseSavedRun(examples: readonly SavedRun[], scenarioId: string | null): { run: SavedRun; fallback: boolean } | null {
  const own = scenarioId ? examples.find(example => example.scenarioId === scenarioId) : undefined;
  if (own) return { run: own, fallback: false };
  const other = examples.find(example => example.scenarioId === FALLBACK_SCENARIO) ?? examples[0];
  return other ? { run: other, fallback: true } : null;
}

/**
 * The address that plays a saved run on Watch from turn 1. In place of a run
 * (no free run left) it says so, with the id of the scenario asked for when
 * the run is of another: Watch names that scenario only when it is the one
 * the page holds, so the address carries no words of its own to show. In
 * place of a typed what-if it says that (`whatif=1`), never the what-if.
 */
export function savedRunHref(origin: string, id: string, instead?: { asked?: string; whatIf?: boolean; scope?: 'address' | 'demo' }): string {
  const url = new URL('/sim', origin);
  url.searchParams.set('tab', 'sim');
  url.searchParams.set('replay', id);
  url.searchParams.set('watchTurn', '1');
  url.searchParams.set('watchPlay', '1');
  if (instead) {
    url.searchParams.set('instead', instead.scope === 'demo' ? INSTEAD_DEMO_LIMIT : INSTEAD_NO_FREE_RUN);
    if (instead.asked) url.searchParams.set('asked', instead.asked);
    if (instead.whatIf) url.searchParams.set(INSTEAD_WHAT_IF_PARAM, '1');
  }
  return url.toString();
}

/**
 * What an address says of a saved run played in place of a run, `asked`
 * being a scenario id and `whatIf` whether the run asked for was the
 * visitor's typed what-if: null when it was not played in place of one.
 * `scope` is `demo` where the demo's limit across every address was met.
 */
export function readInstead(href: string): { asked: string | null; whatIf: boolean; scope?: 'demo' } | null {
  try {
    const url = new URL(href);
    const why = url.searchParams.get('instead');
    if (why !== INSTEAD_NO_FREE_RUN && why !== INSTEAD_DEMO_LIMIT) return null;
    return {
      asked: url.searchParams.get('asked'),
      whatIf: url.searchParams.get(INSTEAD_WHAT_IF_PARAM) === '1',
      ...(why === INSTEAD_DEMO_LIMIT ? { scope: 'demo' as const } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * The line on Watch over a saved run a run key played in place of a run, as
 * no free run was left: it says so, says the visitor's typed what-if did not
 * run when the press carried one (`whatIf`), else names the scenario asked
 * for when the run is of another, names the saved run, and says when free
 * runs return when the day's count names it. Once the demo's free runs
 * across every address are used up (`scope`), it says that instead, and that
 * the visitor's own key starts a run. Settings' API key field is linked
 * beside it.
 */
export function savedRunInsteadWords(o: { scenario?: string; asked?: string | null; resetTime?: string; whatIf?: boolean; scope?: 'address' | 'demo' }): string {
  const run = o.scenario ? `a saved run of ${o.scenario}` : 'a saved run';
  const demo = o.scope === 'demo';
  const none = demo ? DEMO_RUNS_USED_UP : 'No free run is left today';
  const back = `${o.resetTime ? ` Free runs return at ${o.resetTime}.` : ''}${demo ? ` ${OWN_KEY_STARTS}` : ''}`;
  if (o.whatIf) return `${none}, so your what-if did not run. This is ${run}.${back}`;
  const missing = o.asked && o.asked !== o.scenario ? `, and ${o.asked} has no saved run,` : ',';
  return `${none}${missing} so this is ${run}.${back}`;
}

/** How long the server's example runs may take to answer before the read counts as failed. */
const EXAMPLES_WAIT_MS = 10_000;

let examplesRead: Promise<SavedRun[]> | null = null;
/** The server's example runs, read once a page; a read that failed or stalled is asked again next time. */
export function readExamples(): Promise<SavedRun[]> {
  if (!examplesRead) {
    const ctrl = new AbortController();
    // The wait covers the body too: a body that stalls aborts, and the read can be asked again.
    const timer = setTimeout(() => ctrl.abort(), EXAMPLES_WAIT_MS);
    examplesRead = fetch('/sessions/examples', { signal: ctrl.signal })
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: { examples?: SavedRun[] }) => (Array.isArray(data.examples) ? data.examples : []))
      .finally(() => clearTimeout(timer))
      .catch((err: unknown) => {
        examplesRead = null;
        throw err;
      });
  }
  return examplesRead;
}

/**
 * The saved run of a scenario (or its fallback) once the server's examples
 * are read (`chosen`, null until then or with none), whether the read failed,
 * and a retry that reads them again.
 */
export function useSavedRun(scenarioId: string | null, enabled: boolean): {
  chosen: { run: SavedRun; fallback: boolean } | null;
  failed: boolean;
  retry: () => void;
} {
  const [examples, setExamples] = useState<SavedRun[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled || examples !== null) return;
    let live = true;
    readExamples().then(
      list => { if (live) { setExamples(list); setFailed(false); } },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; };
  }, [enabled, examples, attempt]);
  const retry = useCallback(() => {
    setFailed(false);
    setAttempt(value => value + 1);
  }, []);
  return { chosen: enabled && examples ? chooseSavedRun(examples, scenarioId) : null, failed: enabled && failed, retry };
}

// ---------------------------------------------------------------- the press

/** The session storage key under which the home page keeps the time a run key was pressed (assets/landing-replay.js). */
export const RUN_KEY_PRESSED_AT = 'paracosm:run-key-pressed-at';
/** How long a run key's press stands as the visitor's own ask: a compile and its load fit in it. */
const PRESS_STANDS_MS = 10 * 60 * 1000;
/** How long a press may wait on the server's answers before Watch says it did not start. */
const PRESS_WAIT_MS = 30_000;
/** Said on Watch when the server's answers did not come in time. */
export const PRESS_TIMED_OUT = 'The demo did not answer in time. Press the run key again, or open the Run tab.';
/** Said on Watch when the scenario a link names is not the one that loaded. */
export const LINK_SCENARIO_MISSING = 'The scenario this link names did not load, so no run started. Open the Run tab to choose a scenario.';

// Read as the page loads: an address for the Digital twin side or a replay asks for no run.
const asked = typeof window !== 'undefined' && onePressWatchHref(window.location.href) !== null;
// The scenario the link picked, read before the Run tab takes `pick` out of the address.
const askedPick = asked ? new URL(window.location.href).searchParams.get('pick') : null;
// The typed what-if, read before the Run tab takes `prompt` out of the address.
const askedWhatIf = asked ? new URL(window.location.href).searchParams.get('prompt')?.trim() || null : null;

/** Where a page that hands a launch on to the next page keeps when its wait began (sessionStorage). */
const WAIT_KEY = 'paracosm:one-press-wait';
/** How long a handed-on wait stands for the next page to take it up. */
const CARRY_MS = 15_000;
/** How long a run key's press counts as the start of a page it led to. */
const PRESS_LEADS_MS = 30_000;
/** When this page started loading, in milliseconds since 1970. */
const loadedAt = typeof window === 'undefined' ? 0 : Date.now() - Math.round(performance.now());
/** The wait the page before handed on, read once as the page loads and then forgotten. */
const carried = ((): number | null => {
  if (typeof window === 'undefined') return null;
  try {
    const held = JSON.parse(window.sessionStorage.getItem(WAIT_KEY) ?? 'null') as { since?: unknown; carry?: unknown } | null;
    window.sessionStorage.removeItem(WAIT_KEY);
    if (!held || typeof held.since !== 'number' || typeof held.carry !== 'number') return null;
    const now = Date.now();
    return now - held.carry >= 0 && now - held.carry < CARRY_MS ? held.since : null;
  } catch {
    return null;
  }
})();
/**
 * When this launch's wait began: the wait the page before handed on, else
 * the run key's press when it led straight to this page, else this page's
 * own load. Null on a page no launch opened.
 */
const waitSince = ((): number | null => {
  if (carried !== null) return carried;
  if (typeof window === 'undefined' || !asked) return null;
  let pressAt = Number.NaN;
  try { pressAt = Number(window.sessionStorage.getItem('paracosm:run-key-pressed-at')); } catch { /* storage is optional */ }
  return Number.isFinite(pressAt) && loadedAt - pressAt >= 0 && loadedAt - pressAt < PRESS_LEADS_MS ? pressAt : loadedAt;
})();
let taken = false;
let confirmed: OnePressAction | null = null;
// A what-if in the address is compiled first; any other press starts at once.
let stage: OnePressStage = !asked ? { kind: 'idle' }
  : askedWhatIf ? { kind: 'compiling', whatIf: askedWhatIf } : { kind: 'starting' };
const listeners = new Set<() => void>();

/** Whether this page was opened by a run key's press. */
export function onePressAsked(): boolean {
  return asked;
}

/** The scenario id the link picked (`pick`), or null when it named none. */
export function onePressPick(): string | null {
  return askedPick;
}

/**
 * When the wait Watch shows began, in milliseconds since 1970 (waitSince): a
 * launch's pages count from one start, and a page with no launch counts from
 * its own load.
 */
export function onePressSince(): number {
  return waitSince ?? loadedAt;
}

/** Set once the launch this page's wait belongs to has drawn its run: a later launch from the page waits on its own. */
let waitEnded = false;

/** Whether the page before handed this page a launch's wait: the run's page that opens after Start shows it too. */
export function onePressWaitCarried(): boolean {
  return carried !== null && !waitEnded;
}

/**
 * Ends this page's launch wait, so a later launch from the page shows its own
 * wait and clock. App calls it once the launch's run draws, whichever tab is
 * open, and as a later launch from the page starts.
 */
export function endOnePressWait(): void {
  waitEnded = true;
}

/** Set once this page has handed its press's wait on: the press's own launch has left the page. */
let handedOn = false;

/**
 * Hands the press's wait on to the page about to load, once, from the page a
 * run key's address opened: that hand-off is the press's own launch. A later
 * launch from any page, the run's page the press led to included, waits on
 * its own, and so does a page no press opened or whose run is drawn.
 */
export function carryOnePressWait(): void {
  if (!asked || handedOn || waitSince === null || waitEnded) return;
  handedOn = true;
  try { window.sessionStorage.setItem(WAIT_KEY, JSON.stringify({ since: waitSince, carry: Date.now() })); } catch { /* storage is optional */ }
}

/** True once, for the part of the page that acts on the press; false for every later ask, and on a page no run key opened. */
export function takeOnePress(): boolean {
  if (!asked || taken) return false;
  taken = true;
  return true;
}

/** Whether a run key was pressed on the home page in this tab a short while ago: the visitor's own ask. */
export function pressedInThisTab(now = Date.now()): boolean {
  try {
    const at = Number(window.sessionStorage.getItem(RUN_KEY_PRESSED_AT));
    return Number.isFinite(at) && at > 0 && now - at >= 0 && now - at < PRESS_STANDS_MS;
  } catch {
    return false;
  }
}

/** Forgets the home page's press: a press that ended in no run, and a run started on the Run tab, time no first turn. */
export function forgetPressTime(): void {
  try {
    window.sessionStorage.removeItem(RUN_KEY_PRESSED_AT);
    window.sessionStorage.removeItem(WAIT_KEY);
  } catch { /* storage is optional */ }
}

/** Drops `start` from the address: a reload starts nothing. */
export function forgetOnePressAddress(): void {
  if (typeof window === 'undefined') return;
  window.history.replaceState(window.history.state, '', withoutOnePress(window.location.href));
}

/** Tells Watch the stage the press is at. */
export function setOnePressStage(next: OnePressStage): void {
  stage = next;
  for (const listener of [...listeners]) listener();
}

/**
 * Asks on Watch before a run on the visitor's own key or this server's keys:
 * the address alone does not start it. A what-if keeps `start=1` in the
 * address, so the page that loads its compiled scenario starts the run.
 */
export function askOnePressConfirm(action: OnePressAction, payer: 'own' | 'server'): void {
  if (action === 'start') forgetOnePressAddress();
  setOnePressStage({ kind: 'confirm', action, payer });
}

/**
 * The visitor's yes on Watch: the part of the page that asked goes on. The
 * yes stands as a run key's press in this tab, so the page that loads a
 * compiled what-if starts its run with no second question.
 */
export function confirmOnePress(): void {
  if (stage.kind !== 'confirm') return;
  confirmed = stage.action;
  try { window.sessionStorage.setItem(RUN_KEY_PRESSED_AT, String(Date.now())); } catch { /* storage is optional */ }
  setOnePressStage(stage.action === 'compile' ? { kind: 'compiling', whatIf: askedWhatIf } : { kind: 'starting' });
}

/** True once after the visitor's yes to `action`, for the part of the page that goes on with it. */
export function takeOnePressConfirm(action: OnePressAction): boolean {
  if (confirmed !== action) return false;
  confirmed = null;
  return true;
}

/** A failure Watch says gives way once Watch is left: Watch then shows what it holds. */
export function dismissFailedOnePress(): void {
  if (stage.kind === 'failed' || stage.kind === 'confirm') setOnePressStage({ kind: 'idle' });
}

function subscribeStage(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const readStage = (): OnePressStage => stage;

/** The stage the press is at, for Watch. */
export function useOnePressStage(): OnePressStage {
  return useSyncExternalStore(subscribeStage, readStage, readStage);
}

/**
 * Plays the scenario's saved run in place of the run, as no free run is
 * left: the page moves to it, and its address says when the press carried a
 * typed what-if (`whatIf`). With no saved run on the server, Watch says the
 * run did not start, with `words`.
 */
export async function playSavedRunInstead(scenario: { id: string | null; whatIf?: boolean; scope?: 'address' | 'demo' }, words: string): Promise<void> {
  forgetOnePressAddress();
  forgetPressTime();
  let chosen: { run: SavedRun; fallback: boolean } | null = null;
  try {
    chosen = chooseSavedRun(await readExamples(), scenario.id);
  } catch {
    chosen = null;
  }
  if (!chosen) {
    setOnePressStage({ kind: 'failed', words, savedRun: null });
    return;
  }
  sendEvent('saved_run_shown_instead', { reason: scenario.scope === 'demo' ? INSTEAD_DEMO_LIMIT : INSTEAD_NO_FREE_RUN });
  const askedId = chosen.fallback && scenario.id ? scenario.id : undefined;
  window.location.replace(savedRunHref(window.location.origin, chosen.run.id, { asked: askedId, whatIf: scenario.whatIf, scope: scenario.scope }));
}

/**
 * Says on Watch that the run did not start, at once, then adds the saved
 * run of the scenario (or its fallback) to play instead once the server's
 * examples answer.
 */
export async function failOnePress(scenarioId: string | null, words: string): Promise<void> {
  forgetOnePressAddress();
  forgetPressTime();
  const failed: OnePressStage = { kind: 'failed', words, savedRun: null };
  setOnePressStage(failed);
  let savedRun: string | null = null;
  try {
    const chosen = chooseSavedRun(await readExamples(), scenarioId);
    savedRun = chosen ? savedRunHref(window.location.origin, chosen.run.id) : null;
  } catch {
    savedRun = null;
  }
  // Only while Watch still says this failure: one left behind, or said since, is not changed.
  if (savedRun && stage === failed) setOnePressStage({ kind: 'failed', words, savedRun });
}

// A press nothing has acted on once the server's answers should have come is said on Watch.
if (asked) {
  window.setTimeout(() => {
    if (takeOnePress()) void failOnePress(askedPick, PRESS_TIMED_OUT);
  }, PRESS_WAIT_MS);
}
