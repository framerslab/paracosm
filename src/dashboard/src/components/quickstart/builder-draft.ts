/**
 * The Run tab's drafts: one for each tab and source (the Simulation tab's
 * brief, the Digital twin's fields), kept in this browser tab's session
 * storage so a reload or Back loses nothing, and in the page's memory
 * behind it, so a storage that is full or refused keeps the draft for as
 * long as the page is open. A draft never goes into the address.
 *
 * @module paracosm/dashboard/quickstart/builder-draft
 */

/**
 * A draft's place: the tab, then the source on that tab. `simulation:prompt`
 * is the landing prompt the Simulation brief started from, kept so that a
 * reload of that link shows the visitor's edit of it rather than its first words.
 * `simulation:link` is the address a brief was read from, kept with the brief
 * so that its compile names that address after a reload too.
 * `simulation:replaced` is the brief a chosen scenario's text took the place
 * of, kept as JSON through the reload that choice starts, so that Undo
 * brings it back.
 */
export type DraftKey = 'simulation:write' | 'simulation:prompt' | 'simulation:link' | 'simulation:replaced' | 'twin';

const PREFIX = 'paracosm:builder-draft:';

/** The drafts this page holds, read first; a storage write that fails leaves the draft here alone. */
const memory = new Map<DraftKey, string>();

function sessionStore(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** The draft kept for a place, or an empty string when there is none. */
export function readDraft(key: DraftKey): string {
  const held = memory.get(key);
  if (held !== undefined) return held;
  try {
    return sessionStore()?.getItem(PREFIX + key) ?? '';
  } catch {
    return '';
  }
}

/** Keeps a draft in memory and reports whether storage saved or removed it. */
export function writeDraft(key: DraftKey, value: string): boolean {
  memory.set(key, value);
  try {
    const store = sessionStore();
    if (!store) return false;
    if (value) store.setItem(PREFIX + key, value);
    else store.removeItem(PREFIX + key);
    return true;
  } catch {
    // A full or refused storage: the page's memory keeps the draft.
    return false;
  }
}

/** Reads a draft kept as JSON, or null when there is none or it is not an object. */
export function readDraftObject(key: DraftKey): Record<string, unknown> | null {
  const raw = readDraft(key);
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** A string field of a draft kept as JSON, or the fallback. */
export function draftString(draft: Record<string, unknown> | null | undefined, name: string, fallback: string): string {
  const value = draft?.[name];
  return typeof value === 'string' ? value : fallback;
}

/** A brief a chosen scenario's text took the place of: its words, the link they were read from, and that scenario's name. */
export interface ReplacedBrief {
  brief: string;
  link?: string;
  scenario: string;
}

/** The replaced brief kept for Undo, or null when none is kept or what is kept is not one. */
export function readReplacedBrief(): ReplacedBrief | null {
  const kept = readDraftObject('simulation:replaced');
  const brief = draftString(kept, 'brief', '');
  const scenario = draftString(kept, 'scenario', '');
  if (!brief.trim() || !scenario) return null;
  const link = draftString(kept, 'link', '');
  return link ? { brief, link, scenario } : { brief, scenario };
}

/** Keeps or removes the Undo brief and reports whether storage applied it. */
export function writeReplacedBrief(replaced: ReplacedBrief | null): boolean {
  return writeDraft('simulation:replaced', replaced ? JSON.stringify(replaced) : '');
}

/**
 * What a choice of another scenario does to the Simulation brief, worked out
 * before the page loads again: a draft of the visitor's own is kept for Undo
 * under the chosen scenario's name, a brief kept from an earlier choice
 * takes that name, and with neither nothing is kept. The brief itself is
 * emptied either way, so the page that loads shows the chosen scenario's text.
 */
export function replacedOnChoice(o: { draft: string; link?: string; kept: ReplacedBrief | null; scenario: string }): ReplacedBrief | null {
  if (o.draft.trim()) return o.link ? { brief: o.draft, link: o.link, scenario: o.scenario } : { brief: o.draft, scenario: o.scenario };
  return o.kept ? { ...o.kept, scenario: o.scenario } : null;
}
