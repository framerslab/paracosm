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
 */
export type DraftKey = 'simulation:write' | 'simulation:prompt' | 'simulation:link' | 'twin';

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

/** Keeps a draft for a place; an empty draft removes it. */
export function writeDraft(key: DraftKey, value: string): void {
  memory.set(key, value);
  try {
    const store = sessionStore();
    if (!store) return;
    if (value) store.setItem(PREFIX + key, value);
    else store.removeItem(PREFIX + key);
  } catch {
    // A full or refused storage: the page's memory keeps the draft.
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
