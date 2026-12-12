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
 * The address keeps `start=1` until the run is under way or has given way
 * to a saved run, so the reload that loads a compiled what-if starts it; it
 * is then dropped, so a reload of Watch starts nothing.
 *
 * @module paracosm/dashboard/quickstart/first-screen/onePress
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { sendEvent } from '../../../analytics/send';

/** The address parameter a run key sets: `start=1`. */
export const ONE_PRESS_PARAM = 'start';
/** The scenario a run key's saved run falls back to when its own scenario has none. */
const FALLBACK_SCENARIO = 'mars-genesis';
/** The address value that marks a saved run played in place of a run: no free run was left. */
export const INSTEAD_NO_FREE_RUN = 'no_free_run';

/** What Watch shows from the press until the run draws. */
export type OnePressStage =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | { kind: 'compiling' }
  | { kind: 'failed'; words: string; savedRun: string | null };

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
 * (no free run left) it says so, and names the scenario asked for when the
 * run is of another.
 */
export function savedRunHref(origin: string, id: string, instead?: { asked?: string }): string {
  const url = new URL('/sim', origin);
  url.searchParams.set('tab', 'sim');
  url.searchParams.set('replay', id);
  url.searchParams.set('watchTurn', '1');
  url.searchParams.set('watchPlay', '1');
  if (instead) {
    url.searchParams.set('instead', INSTEAD_NO_FREE_RUN);
    if (instead.asked) url.searchParams.set('asked', instead.asked);
  }
  return url.toString();
}

/** What an address says of a saved run played in place of a run: null when it was not. */
export function readInstead(href: string): { asked: string | null } | null {
  try {
    const url = new URL(href);
    if (url.searchParams.get('instead') !== INSTEAD_NO_FREE_RUN) return null;
    return { asked: url.searchParams.get('asked') };
  } catch {
    return null;
  }
}

/**
 * The line on Watch over a saved run a run key played in place of a run, as
 * no free run was left: it says so, names the scenario asked for when the
 * run is of another, and says when free runs return when the day's count
 * names it. Settings' API key field is linked beside it.
 */
export function savedRunInsteadWords(o: { scenario?: string; asked?: string | null; resetTime?: string }): string {
  const run = o.scenario ? `a saved run of ${o.scenario}` : 'a saved run';
  const missing = o.asked && o.asked !== o.scenario ? `, and ${o.asked} has no saved run,` : ',';
  const back = o.resetTime ? ` Free runs return at ${o.resetTime}.` : '';
  return `No free run is left today${missing} so this is ${run}.${back}`;
}

let examplesRead: Promise<SavedRun[]> | null = null;
/** The server's example runs, read once a page; a read that failed is asked again next time. */
export function readExamples(): Promise<SavedRun[]> {
  if (!examplesRead) {
    examplesRead = fetch('/sessions/examples')
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: { examples?: SavedRun[] }) => (Array.isArray(data.examples) ? data.examples : []))
      .catch((err: unknown) => {
        examplesRead = null;
        throw err;
      });
  }
  return examplesRead;
}

/** The saved run of a scenario (or its fallback) once the server's examples are read; null until then, or with none. */
export function useSavedRun(scenarioId: string | null, enabled: boolean): { run: SavedRun; fallback: boolean } | null {
  const [examples, setExamples] = useState<SavedRun[] | null>(null);
  useEffect(() => {
    if (!enabled || examples !== null) return;
    let live = true;
    readExamples().then(list => { if (live) setExamples(list); }, () => undefined);
    return () => { live = false; };
  }, [enabled, examples]);
  return enabled && examples ? chooseSavedRun(examples, scenarioId) : null;
}

// ---------------------------------------------------------------- the press

// Read as the page loads: an address for the Digital twin side or a replay asks for no run.
const asked = typeof window !== 'undefined' && onePressWatchHref(window.location.href) !== null;
let taken = false;
// A what-if in the address is compiled first; any other press starts at once.
let stage: OnePressStage = !asked ? { kind: 'idle' }
  : new URL(window.location.href).searchParams.get('prompt')?.trim() ? { kind: 'compiling' } : { kind: 'starting' };
const listeners = new Set<() => void>();

/** Whether this page was opened by a run key's press. */
export function onePressAsked(): boolean {
  return asked;
}

/** True once, for the part of the page that acts on the press; false for every later ask, and on a page no run key opened. */
export function takeOnePress(): boolean {
  if (!asked || taken) return false;
  taken = true;
  return true;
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
 * left: the page moves to it. With no saved run on the server, Watch says
 * the run did not start, with `words`.
 */
export async function playSavedRunInstead(scenario: { id: string | null; name: string | null }, words: string): Promise<void> {
  forgetOnePressAddress();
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
  sendEvent('saved_run_shown_instead', { reason: INSTEAD_NO_FREE_RUN });
  const askedName = chosen.fallback && scenario.name ? scenario.name : undefined;
  window.location.replace(savedRunHref(window.location.origin, chosen.run.id, { asked: askedName }));
}

/** Says on Watch that the run did not start, with the saved run of the scenario (or its fallback) to play instead. */
export async function failOnePress(scenarioId: string | null, words: string): Promise<void> {
  forgetOnePressAddress();
  let savedRun: string | null = null;
  try {
    const chosen = chooseSavedRun(await readExamples(), scenarioId);
    savedRun = chosen ? savedRunHref(window.location.origin, chosen.run.id) : null;
  } catch {
    savedRun = null;
  }
  setOnePressStage({ kind: 'failed', words, savedRun });
}
