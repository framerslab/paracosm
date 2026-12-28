/**
 * A finished digital twin as the dashboard keeps and reopens it.
 *
 * - A twin's run is known by its artifact: one that records a subject, with
 *   the intervention it tested, or none for the run of a subject with no
 *   change. A saved run's replay, a run file and a run kept in this browser
 *   hold it among their results, and open in the twin's own view by it.
 * - A twin's run file is the run file Save writes (its events and its
 *   results), marked `kind: "digital-twin"`.
 * - While a finished twin's result stands on the page that ran it, the tab
 *   keeps the id the server saved it under, so a reload of that page opens
 *   it again by its saved run's address.
 * - While a twin runs, and while one that failed stands on Watch, the tab
 *   keeps what it was started with beside the key of its run, and why it
 *   failed, so a page that is loaded again goes on with it from the run's
 *   stream.
 *
 * @module paracosm/dashboard/digital-twin/keptTwin
 */
import type { RunArtifact } from '../../../../engine/schema/index.js';
import type { TwinRunFacts } from './twin-run.js';

/** The mark a twin's run file carries beside its events and results. */
export const TWIN_FILE_KIND = 'digital-twin';

/** A twin's subject and its change, each by the name its artifact records; a null change for a run with none. */
export interface TwinNames {
  subject: string;
  intervention: string | null;
}

/** What stands where a run with no change would name one. */
export const NO_CHANGE = 'No change';
/** What such a run did, in place of a change's description. */
export const NO_CHANGE_TEXT = 'The subject ran as they are, with nothing changed.';

/** Whether a run the page starts has no change: the one it shows on Watch then has no id (twinBaseline.ts), and every other has one. */
export const isNoChange = (change: { id: string }): boolean => change.id === '';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** True for an artifact that records a subject, and an intervention or none: a digital twin's. */
function isTwinArtifact(artifact: unknown): artifact is RunArtifact {
  return isRecord(artifact) && isRecord(artifact.subject)
    && (artifact.intervention === undefined || artifact.intervention === null || isRecord(artifact.intervention));
}

/**
 * The digital twin's artifact among a run's results, or null when the run
 * is not a twin's. `results` is what a run's `result` frames carried, as the
 * page, a run file and a run kept in this browser hold them.
 */
export function twinArtifactOf(results: readonly unknown[] | null | undefined): RunArtifact | null {
  if (!Array.isArray(results)) return null;
  for (const result of results) {
    const artifact = isRecord(result) ? result.artifact : undefined;
    if (isTwinArtifact(artifact)) return artifact;
  }
  return null;
}

/** The subject and the change a twin's artifact names, or null when it names neither. A run with no change is named by that. */
export function twinNamesOf(artifact: RunArtifact | null): TwinNames | null {
  if (!artifact) return null;
  const subject = typeof artifact.subject?.name === 'string' ? artifact.subject.name.trim() : '';
  if (!artifact.intervention) return { subject, intervention: null };
  const intervention = typeof artifact.intervention?.name === 'string' ? artifact.intervention.name.trim() : '';
  return subject || intervention ? { subject, intervention } : null;
}

/** A twin's two names as one line: "Maria Chen, Semaglutide", or "Maria Chen, no change". */
export function twinWords(twin: TwinNames): string {
  return [twin.subject, twin.intervention === null ? NO_CHANGE.toLowerCase() : twin.intervention].filter(Boolean).join(', ');
}

/**
 * Whether parsed JSON is a digital twin's run file: it carries the mark, or
 * its results hold a twin's artifact (a file whose mark was taken out reads
 * the same).
 */
export function isTwinRunFile(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return value.kind === TWIN_FILE_KIND || twinArtifactOf(Array.isArray(value.results) ? value.results : null) !== null;
}

/** The subject and the change of a twin's run file, or null for any other file. */
export function twinNamesOfFile(value: unknown): TwinNames | null {
  if (!isRecord(value)) return null;
  return twinNamesOf(twinArtifactOf(Array.isArray(value.results) ? value.results : null));
}

/** Nothing, or a value of the kind `is` tells: what a file may hold where the twin's view reads one. */
const absentOr = (value: unknown, is: (value: unknown) => boolean): boolean => value === undefined || value === null || is(value);
const isText = (value: unknown): boolean => typeof value === 'string';
/** What the view writes as it stands. */
const isWord = (value: unknown): boolean => typeof value === 'string' || typeof value === 'number';
const isListOf = (is: (value: unknown) => boolean) => (value: unknown): boolean => Array.isArray(value) && value.every(is);

/**
 * Whether the twin's own view can draw an artifact: each part it reads
 * (TwinRunView.tsx) is absent or of its own kind. A file's JSON can
 * hold anything, and a list that is no list, or an object where the view
 * writes a word, would stop the page as it draws.
 */
function isDrawable(artifact: RunArtifact): boolean {
  const { metadata, subject, intervention, trajectory } = artifact as unknown as Record<string, unknown>;
  return absentOr(metadata, value => isRecord(value) && absentOr(value.runId, isText) && absentOr(value.seed, isWord)
      && absentOr(value.scenario, scenario => isRecord(scenario) && absentOr(scenario.id, isText) && absentOr(scenario.name, isText)))
    && isRecord(subject) && absentOr(subject.id, isWord) && absentOr(subject.name, isText)
    && absentOr(subject.signals, isListOf(signal => isRecord(signal) && absentOr(signal.label, isWord) && absentOr(signal.unit, isWord)))
    && absentOr(intervention, change => isRecord(change) && absentOr(change.id, isWord) && absentOr(change.name, isText)
      && absentOr(change.description, isWord)
      && absentOr(change.duration, value => isRecord(value) && absentOr(value.value, isWord) && absentOr(value.unit, isWord)))
    && absentOr(trajectory, value => isRecord(value) && absentOr(value.timepoints, isListOf(point => isRecord(point) && absentOr(point.label, isWord))));
}

/**
 * Why a digital twin's run file cannot open, by the file's name, or null for
 * one that can and for every other file. A file marked a twin's with no
 * twin's result among its results has nothing for the twin's own view to
 * show, and a twin opens in no other; a result that view cannot draw is
 * refused before it is drawn.
 */
export function twinFileRefused(name: string, value: unknown): string | null {
  if (!isRecord(value)) return null;
  const artifact = twinArtifactOf(Array.isArray(value.results) ? value.results : null);
  if (artifact === null) {
    return value.kind === TWIN_FILE_KIND ? `${name} is marked as a digital twin’s saved run, and it holds no twin’s result to open.` : null;
  }
  return isDrawable(artifact) ? null : `${name} holds a digital twin’s result that cannot be read.`;
}

/** The scenario a twin's run file is stamped with: the one its artifact says it ran in, or null when it names none. */
export function twinScenarioStamp(artifact: RunArtifact): { id: string; version: string; shortName: string; sourceDigest?: string } | null {
  const played = artifact.metadata?.scenario;
  if (!played?.id) return null;
  return {
    id: played.id, version: played.version ?? '', shortName: played.name ?? played.id,
    ...(played.sourceDigest ? { sourceDigest: played.sourceDigest } : {}),
  };
}

/** A name as a file name's part: lower case, letters and digits, a dash between words, 40 characters at most. */
function fileWord(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
}

/**
 * The name a twin's run file downloads under, by its subject's name, else its
 * id: "digital-twin-maria-chen-21events.json". A run with no change says so,
 * so it lands beside the first run's file and not over it.
 */
export function twinFileName(artifact: RunArtifact, eventCount: number): string {
  // A file made elsewhere can name its subject by a number.
  const subject = fileWord(String(artifact.subject?.name?.trim() || artifact.subject?.id || ''));
  const none = artifact.subject && !artifact.intervention ? `${fileWord(NO_CHANGE)}-` : '';
  return `digital-twin-${subject ? `${subject}-` : ''}${none}${eventCount}events.json`;
}

/** Where the tab keeps the saved run's id of the twin whose result stands on the page. */
export const KEPT_TWIN_KEY = 'paracosm:keptTwin';

/** A saved run's id as the server mints it (a UUID); anything else is not put in an address. */
const SAVED_RUN_ID = /^[\w-]{1,100}$/;

function tabStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** Notes the saved run of the twin whose result the page shows, for a reload of this tab. */
export function keepTwinForReload(sessionId: string, storage: Pick<Storage, 'setItem'> | null = tabStorage()): void {
  if (!SAVED_RUN_ID.test(sessionId)) return;
  try {
    storage?.setItem(KEPT_TWIN_KEY, sessionId);
  } catch {
    // Storage the browser refuses: a reload then opens the page without the result, which Library still lists.
  }
}

/** Forgets that note: the result left the page, so a reload opens it no more. */
export function forgetKeptTwin(storage: Pick<Storage, 'removeItem'> | null = tabStorage()): void {
  try {
    storage?.removeItem(KEPT_TWIN_KEY);
  } catch {
    // Nothing was kept.
  }
}

/** Forgets that note when it names a saved run just deleted, which a reload could open no more. */
export function forgetDeletedTwin(sessionId: string, storage: Pick<Storage, 'getItem' | 'removeItem'> | null = tabStorage()): void {
  try {
    if (storage?.getItem(KEPT_TWIN_KEY) === sessionId) storage.removeItem(KEPT_TWIN_KEY);
  } catch {
    // Nothing was kept.
  }
}

/**
 * The address a load of the page opens when the tab holds that note: the
 * same address with `replay=<id>`, the saved run's own address form, so the
 * twin opens again as any saved run does. Only a reload, or a step back or
 * forward to the page, brings the result back; any other load leaves it to
 * Library. An address that already names a saved run, a file to load or a
 * run to start is left as it is. The note is spent either way: from here the
 * address says what the page shows.
 *
 * @param href The address the page loaded on.
 * @param navigation How the page was loaded: the navigation entry's `type`.
 * @returns The address to show, or null to keep `href`.
 */
export function keptTwinReloadHref(
  href: string,
  navigation: string | undefined,
  storage: Pick<Storage, 'getItem' | 'removeItem'> | null = tabStorage(),
): string | null {
  let id: string | null = null;
  try {
    id = storage?.getItem(KEPT_TWIN_KEY) ?? null;
    storage?.removeItem(KEPT_TWIN_KEY);
  } catch {
    return null;
  }
  if (id === null || !SAVED_RUN_ID.test(id)) return null;
  if (navigation !== 'reload' && navigation !== 'back_forward') return null;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.searchParams.has('replay') || url.searchParams.has('load') || url.searchParams.get('start') === '1') return null;
  url.searchParams.set('replay', id);
  return url.toString();
}

/** The part of a history entry's state that names the saved run of the twin whose result the page showed there. */
const ENTRY_TWIN = 'paracosmTwin';

/**
 * Notes on the page's history entry the saved run of the twin whose result it
 * shows, whose address names no saved run; null takes the note off. A visitor
 * who goes Back from that result to a saved run's entry finds the result
 * again on Forward ({@link entryTwinHref}).
 */
export function noteTwinOnEntry(sessionId: string | null, history: Pick<History, 'state' | 'replaceState'> = window.history): void {
  const state: Record<string, unknown> = isRecord(history.state) ? history.state : {};
  const { [ENTRY_TWIN]: noted, ...rest } = state;
  if (noted === (sessionId ?? undefined)) return;
  history.replaceState(sessionId === null ? rest : { ...rest, [ENTRY_TWIN]: sessionId }, '');
}

/** The address of the saved run an entry's note names, or null for an entry with no such note or that names a run itself. */
export function entryTwinHref(href: string, state: unknown): string | null {
  const id = isRecord(state) ? state[ENTRY_TWIN] : undefined;
  if (typeof id !== 'string' || !SAVED_RUN_ID.test(id)) return null;
  const url = new URL(href);
  if (url.searchParams.has('replay') || url.searchParams.has('load')) return null;
  url.searchParams.set('replay', id);
  return url.toString();
}

/** Where the tab keeps what its running twin was started with. */
export const RUNNING_TWIN_KEY = 'paracosm:runningTwin';

/**
 * A running twin as its tab keeps it: the key of its run, who pays, when it
 * started, its subject and its change, for one that failed, why, and, for a
 * run with no change started from a twin's Result, the saved run it is a
 * baseline for.
 */
export interface RunningTwin {
  runKey: string;
  failure?: { cause: string; again: boolean; providerError?: { kind?: unknown; provider?: unknown } };
  payer: 'host' | 'own' | 'server' | 'unknown';
  startedAt: number;
  subject: { id: string; name: string; profile?: Record<string, unknown> };
  intervention: { id: string; name: string; description: string; duration?: { value: number; unit: string }; run?: TwinRunFacts };
  baselineOf?: string;
}

/** Notes the twin this tab is running, for a page loaded again while it runs. */
export function keepRunningTwin(twin: RunningTwin, storage: Pick<Storage, 'setItem'> | null = tabStorage()): void {
  try {
    storage?.setItem(RUNNING_TWIN_KEY, JSON.stringify(twin));
  } catch {
    // Storage the browser refuses: a reload opens the page without the run, which Library lists once it is over.
  }
}

/** Forgets that note: the run is over, was stopped, or left the page. */
export function forgetRunningTwin(storage: Pick<Storage, 'removeItem'> | null = tabStorage()): void {
  try {
    storage?.removeItem(RUNNING_TWIN_KEY);
  } catch {
    // Nothing was kept.
  }
}

/** The run facts of a note, each part read on its own. */
function runFactsOf(value: unknown): TwinRunFacts | undefined {
  if (!isRecord(value) || typeof value.world !== 'string' || typeof value.decider !== 'string') return undefined;
  const { world, decider, worldId, turns, lasts } = value;
  return {
    world,
    decider,
    ...(typeof worldId === 'string' ? { worldId } : {}),
    ...(typeof turns === 'number' ? { turns } : {}),
    ...(typeof lasts === 'string' ? { lasts } : {}),
  };
}

/**
 * The twin the tab was running, or held as failed, when the page was loaded again, or null. It is
 * taken up only while the tab holds the token of that same run (tab-run.ts),
 * and never on an address that opens a run of its own.
 */
export function readRunningTwin(
  href: string,
  tabRunKey: string | null,
  storage: Pick<Storage, 'getItem'> | null = tabStorage(),
): RunningTwin | null {
  let kept: unknown;
  try {
    const url = new URL(href);
    if (tabRunKey === null || url.searchParams.has('replay') || url.searchParams.has('load') || url.searchParams.get('start') === '1') return null;
    kept = JSON.parse(storage?.getItem(RUNNING_TWIN_KEY) ?? 'null');
  } catch {
    return null;
  }
  if (!isRecord(kept) || kept.runKey !== tabRunKey) return null;
  const { payer, startedAt, subject, intervention, baselineOf } = kept;
  if (!isRecord(subject) || typeof subject.id !== 'string' || typeof subject.name !== 'string') return null;
  if (!isRecord(intervention) || typeof intervention.id !== 'string' || typeof intervention.name !== 'string') return null;
  const duration = isRecord(intervention.duration) && typeof intervention.duration.value === 'number' && typeof intervention.duration.unit === 'string'
    ? { value: intervention.duration.value, unit: intervention.duration.unit } : undefined;
  const run = runFactsOf(intervention.run);
  const { failure } = kept;
  const failed = isRecord(failure) && typeof failure.cause === 'string' ? {
    cause: failure.cause,
    again: failure.again === true,
    ...(isRecord(failure.providerError) ? { providerError: { kind: failure.providerError.kind, provider: failure.providerError.provider } } : {}),
  } : undefined;
  return {
    runKey: tabRunKey,
    ...(failed ? { failure: failed } : {}),
    payer: payer === 'host' || payer === 'own' || payer === 'server' ? payer : 'unknown',
    startedAt: typeof startedAt === 'number' && Number.isFinite(startedAt) ? startedAt : Date.now(),
    subject: { id: subject.id, name: subject.name, ...(isRecord(subject.profile) ? { profile: subject.profile } : {}) },
    intervention: {
      id: intervention.id,
      name: intervention.name,
      description: typeof intervention.description === 'string' ? intervention.description : '',
      ...(duration ? { duration } : {}),
      ...(run ? { run } : {}),
    },
    ...(typeof baselineOf === 'string' && SAVED_RUN_ID.test(baselineOf) ? { baselineOf } : {}),
  };
}

/** How this page was loaded, as the browser records it: `navigate`, `reload`, `back_forward` or `prerender`. */
export function pageNavigationType(): string | undefined {
  try {
    const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    return entry?.type;
  } catch {
    return undefined;
  }
}
