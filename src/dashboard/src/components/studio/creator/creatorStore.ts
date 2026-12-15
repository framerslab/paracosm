/**
 * The scenarios Studio's creator keeps in this browser: each scenario in
 * hand as it is typed, so a reload, a closed tab or a server that
 * restarted loses nothing, with when it was last saved to the server and
 * which version Run last prepared.
 *
 * One entry a scenario id, in localStorage. A browser that blocks storage,
 * or has no room left, keeps the scenario for the page alone, and the
 * creator says so. Each write reads the store and writes it back in one
 * turn, so a second tab's entries are read before they are written.
 *
 * @module paracosm/dashboard/studio/creator/creatorStore
 */

import type { Grounding } from './grounding.js';

/** A scenario this browser keeps. */
export interface KeptScenario {
  /** The id its file carries. */
  id: string;
  /** Its title, for the list. */
  title: string;
  /** The file's text as last typed. */
  text: string;
  /** When it was last changed here, in milliseconds. */
  editedAt: number;
  /** How many problems its last check found. */
  problems: number;
  /** The text the server last saved, and when; absent for a scenario never saved. */
  saved?: { text: string; at: number };
  /** The digest of the version Run last prepared; absent for one never prepared. */
  preparedDigest?: string;
  /** When Run last prepared it, in milliseconds; absent for one never prepared. */
  preparedAt?: number;
  /** The id it was prepared under, which its link opens; absent for one never prepared, or kept before the id was recorded. */
  preparedId?: string;
  /** What that preparation was grounded in besides the file (`groundKey`); absent for nothing. */
  preparedGround?: string;
  /** Which preparation of its id the server named it (`revision`); absent for one kept before revisions were named. */
  preparedRevision?: string;
  /** The id of the scenario it was made a copy of; absent for one made any other way. */
  copyOf?: string;
  /** What Ground it holds for it: its brief, its link and its search; absent while it holds nothing. */
  grounding?: Grounding;
}

const STORE_KEY = 'paracosm:studioScenarios';

/** What a write to the browser's store answers. */
export type KeepResult = 'kept' | 'no_room' | 'blocked';

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function isKept(value: unknown): value is KeptScenario {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.id === 'string' && typeof entry.text === 'string' && typeof entry.editedAt === 'number';
}

/** Every scenario this browser keeps, by id. An unreadable store reads as empty. */
export function readKept(): Record<string, KeptScenario> {
  const store = storage();
  if (!store) return {};
  try {
    const parsed: unknown = JSON.parse(store.getItem(STORE_KEY) ?? '{}');
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const out: Record<string, KeptScenario> = {};
    for (const [id, entry] of Object.entries(parsed)) {
      if (isKept(entry) && entry.id === id) {
        out[id] = { ...entry, title: typeof entry.title === 'string' ? entry.title : id, problems: typeof entry.problems === 'number' ? entry.problems : 0 };
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** The scenario this browser keeps under `id`, or null. */
export function keptScenario(id: string): KeptScenario | null {
  return Object.hasOwn(readKept(), id) ? readKept()[id] : null;
}

function write(all: Record<string, KeptScenario>): KeepResult {
  const store = storage();
  if (!store) return 'blocked';
  try {
    store.setItem(STORE_KEY, JSON.stringify(all));
    return 'kept';
  } catch (err) {
    return err instanceof DOMException && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED') ? 'no_room' : 'blocked';
  }
}

/**
 * Keeps a scenario under its id. When its id changed since it was last
 * kept, `was` names the earlier id, whose entry leaves with this write.
 */
export function keepScenario(entry: KeptScenario, was?: string): KeepResult {
  const all = readKept();
  if (was !== undefined && was !== entry.id) delete all[was];
  all[entry.id] = entry;
  return write(all);
}

/** The id a scenario file's text carries, or undefined when the text does not parse or holds none. */
export function idOfText(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  try {
    const id = (JSON.parse(text) as { id?: unknown } | null)?.id;
    return typeof id === 'string' && id ? id : undefined;
  } catch {
    return undefined;
  }
}

/**
 * True when this browser keeps another scenario under `id`: an entry that
 * is neither the scenario in hand's own (kept under `own`) nor one the
 * scenario in hand was saved over (`savedAs`, the id the server last saved
 * it under). Such an entry is never written over by a change of the Id
 * field alone.
 */
export function keptByAnother(id: string, own: string | undefined, savedAs?: string): boolean {
  if (id === own || id === savedAs) return false;
  return keptScenario(id) !== null;
}

/** Lets go of the scenario kept under `id`. */
export function dropKept(id: string): void {
  const all = readKept();
  if (!Object.hasOwn(all, id)) return;
  delete all[id];
  write(all);
}

/** The scenarios this browser keeps, newest edit first. */
export function listKept(): KeptScenario[] {
  return Object.values(readKept()).sort((a, b) => b.editedAt - a.editedAt);
}

/** `id`, or `id-2`, `id-3`: the first id no entry of `taken` holds, 64 characters at most. */
export function freeId(id: string, taken: ReadonlySet<string>): string {
  if (!taken.has(id)) return id;
  for (let n = 2; ; n += 1) {
    const suffix = `-${n}`;
    const next = `${id.slice(0, 64 - suffix.length)}${suffix}`;
    if (!taken.has(next)) return next;
  }
}

/** The id a copy of `id` is offered: `id-copy`, 64 characters at most, or the first free one after it ({@link freeId}). */
export function copyIdOf(id: string, taken: ReadonlySet<string>): string {
  return freeId(`${id.slice(0, 64 - '-copy'.length)}-copy`, taken);
}

/** When a scenario was last changed or saved, in the visitor's own words and zone: "12 minutes ago", "yesterday at 4:10 PM". */
export function whenWords(at: number, now: number = Date.now(), locale?: string): string {
  const seconds = Math.round((at - now) / 1000);
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const abs = Math.abs(seconds);
  if (abs < 45) return 'just now';
  if (abs < 3600) return relative.format(Math.round(seconds / 60), 'minute');
  if (abs < 86_400) return relative.format(Math.round(seconds / 3600), 'hour');
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(at);
  if (abs < 2 * 86_400) return `${relative.format(Math.round(seconds / 86_400), 'day')} at ${time}`;
  return `${new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(at)} at ${time}`;
}
