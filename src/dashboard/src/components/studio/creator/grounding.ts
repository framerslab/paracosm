/**
 * What grounds a preparation in facts besides the scenario's own file: a
 * brief, a link the server reads, and a web search that starts from them.
 * The words and the figures of Ground it, the panel under the creator's
 * keys, are read here.
 *
 * @module paracosm/dashboard/studio/creator/grounding
 */

/** The four fields of Ground it, as the visitor typed them. */
export interface Grounding {
  seedText: string;
  seedUrl: string;
  webSearch: boolean;
  /** The most searches, as typed: digits alone, or empty for the server's own. */
  maxSearches: string;
}

/** No grounding: the scenario's own words alone. */
export const NO_GROUNDING: Grounding = { seedText: '', seedUrl: '', webSearch: false, maxSearches: '5' };

/**
 * One string for what a preparation was grounded in, empty for nothing: a
 * version prepared with another grounding is prepared again. A search alone
 * grounds nothing, since it starts from the brief or the link.
 */
export function groundKey(grounding: Grounding): string {
  const brief = grounding.seedText.trim();
  const link = grounding.seedUrl.trim();
  if (!brief && !link) return '';
  return JSON.stringify([brief, link, grounding.webSearch ? grounding.maxSearches : 'no search']);
}

/** What the record of a preparation says of one grounded where this browser cannot see: it matches nothing Ground it holds here. */
export const GROUNDED_ELSEWHERE = 'grounded elsewhere';

/**
 * True when the preparation recorded as `made` (its {@link groundKey}) is the
 * one Ground it asks for now. One made with what the fields hold always is,
 * whatever the day's count says since: the last search of the day is
 * spent by the very preparation it grounds. One made without the search
 * the fields ask for (the server ran none: the day's count was used) is
 * too, while that search is still not to be had (`searchOff`); once it is,
 * Run prepares the version again with it.
 */
export function groundMatches(made: string, held: Grounding, searchOff: boolean): boolean {
  if (made === groundKey(held)) return true;
  return searchOff && made === groundKey({ ...held, webSearch: false });
}

/** True while the day's count is used: it says none is left, and its reset is still to come. */
export function dayUsed(free: { remaining: number; resetAt: number } | null, now: number = Date.now()): boolean {
  return free !== null && free.remaining === 0 && now < free.resetAt;
}

/** True while Ground it holds nothing a visitor typed or ticked. */
export function isUngrounded(grounding: Grounding): boolean {
  return !grounding.seedText && !grounding.seedUrl && !grounding.webSearch && grounding.maxSearches === NO_GROUNDING.maxSearches;
}

/** The grounding a browser's record holds, or none where it holds one this page cannot read. */
export function readGrounding(value: unknown): Grounding {
  if (typeof value !== 'object' || value === null) return NO_GROUNDING;
  const held = value as Record<string, unknown>;
  return typeof held.seedText === 'string' && typeof held.seedUrl === 'string' && typeof held.webSearch === 'boolean' && typeof held.maxSearches === 'string'
    ? { seedText: held.seedText, seedUrl: held.seedUrl, webSearch: held.webSearch, maxSearches: held.maxSearches }
    : NO_GROUNDING;
}

/** The Searches field after a change: digits alone, and never past the server's most. */
export function searchesTyped(text: string, most: number | null): string {
  const digits = text.replace(/[^0-9]/g, '').slice(0, 3);
  if (!digits) return '';
  const count = Number(digits);
  return String(most === null ? count : Math.min(count, most));
}

/** The sentence under Searches where the server caps them. */
export function mostSearchesWords(most: number): string {
  return `${most} ${most === 1 ? 'search' : 'searches'} at most on the hosted demo.`;
}

/**
 * The line at the foot of Ground it: what the fields as they stand will not
 * do, or null when they do what they say.
 */
export function groundLine(o: {
  grounding: Grounding;
  /** True when the visitor's own key pays on the hosted demo, whose searches are the host's. */
  ownKeyOnHosted: boolean;
  /** The day's count the host's searches and page reads share with its preparations. */
  free: { remaining: number; limit: number } | null;
}): string | null {
  const brief = o.grounding.seedText.trim() !== '';
  const link = o.grounding.seedUrl.trim() !== '';
  if (o.grounding.webSearch && !brief && !link) return 'A search starts from the brief or the link. Add one.';
  if (o.ownKeyOnHosted && o.free?.remaining === 0 && o.grounding.webSearch && brief && !link) {
    return `Past today's ${o.free.limit}, this preparation searches nothing.`;
  }
  if (brief && link) return "The link's page is read. If it cannot be, the brief is read instead.";
  return null;
}

/** What Run says when the day's preparations that read a link through the server are used, on the visitor's own key. */
export function linkLimitWords(limit: number | undefined, resets: string | undefined): string {
  return `Today's ${limit === undefined ? '' : `${limit} `}preparations that read a link through this server are used. Put the page's text in Brief, or try again ${resets ? `after ${resets}` : 'tomorrow'}.`;
}
