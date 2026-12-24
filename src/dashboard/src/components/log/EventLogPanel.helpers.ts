/**
 * Pure helpers for EventLogPanel filtering. DOM / React imports
 * forbidden so the module runs under node:test without a shim.
 *
 * @module paracosm/cli/dashboard/components/log/EventLogPanel.helpers
 */
import type { SimEvent } from '../../hooks/useSSE';
import { eventWords } from './eventLogWords';

/**
 * Filter state owned by EventLogPanel. Every axis is independently
 * optional; the empty value for each means "do not filter on this
 * axis". {@link shownPlaces} applies them conjunctively.
 */
export interface LogFilters {
  /** Free-text substring, lower-cased on compare. `''` = no filter. */
  query: string;
  /** Types allowed through. Empty set = all types pass. */
  types: Set<string>;
  /** Specific leader name. `null` = all leaders (and events without a leader). */
  leader: string | null;
  /** Inclusive `[min, max]` turn range. `null` = no range filter. */
  turnRange: [number, number] | null;
  /** Legacy `#log=<substring>` hash filter (tool-name substring). */
  toolHash: string;
  /**
   * Whether `toolHash` names one tool by its whole name (`#log=<name>&logExact=1`,
   * the hash Show in Event Log writes) rather than a part of a name typed into
   * the address by hand.
   */
  toolExact: boolean;
}

/** Canonical empty filter — matches every event. */
export function emptyFilters(): LogFilters {
  return {
    query: '',
    types: new Set<string>(),
    leader: null,
    turnRange: null,
    toolHash: '',
    toolExact: false,
  };
}

/** Whether any filter is set. Spaces alone in Find find every event, and are no filter. */
export function hasLogFilter(filters: LogFilters): boolean {
  return sheetFilterCount(filters) > 0 || filters.query.trim() !== '' || filters.toolHash !== '';
}

/** How many of the three filters behind a phone's Filters key are set: the kinds, the leader and the turns. */
export function sheetFilterCount(filters: LogFilters): number {
  return Number(filters.types.size > 0) + Number(filters.leader !== null) + Number(filters.turnRange !== null);
}

/**
 * Whether an event passes the filter set. Axes are AND'd together: an
 * event must pass every active filter.
 */
function logMatcher(filters: LogFilters): (event: SimEvent) => boolean {
  const q = filters.query.trim().toLowerCase();
  const typesActive = filters.types.size > 0;
  const range = filters.turnRange;
  const hash = filters.toolHash.toLowerCase();

  return (e) => {
    if (typesActive && !filters.types.has(e.type)) return false;

    if (filters.leader !== null && e.leader !== filters.leader) return false;

    if (range) {
      const t = extractTurn(e);
      if (t === undefined || t < range[0] || t > range[1]) return false;
    }

    if (hash && !matchesToolHash(e, hash, filters.toolExact)) return false;

    return !q || searchedWords(e).includes(q);
  };
}

/** The places in `events` of the events that pass the filter set, in their order: a row keeps its event's own number. */
export function shownPlaces(events: readonly SimEvent[], filters: LogFilters): number[] {
  const matches = logMatcher(filters);
  const places: number[] = [];
  events.forEach((event, place) => { if (matches(event)) places.push(place); });
  return places;
}

/** Where `place` stands in `places`, which run upward; -1 when it is not among them. */
export function rowOf(places: readonly number[], place: number): number {
  let low = 0;
  let high = places.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (places[middle] === place) return middle;
    if (places[middle] < place) low = middle + 1;
    else high = middle - 1;
  }
  return -1;
}

function extractTurn(e: SimEvent): number | undefined {
  const t = (e.data as Record<string, unknown> | undefined)?.turn;
  return typeof t === 'number' ? t : undefined;
}

/** What a search reads of each event, kept so that typing on a large run reads each event once. */
const searched = new WeakMap<SimEvent, string>();

/**
 * The words a search looks through, lower-cased: the event's kind, leader,
 * title, summary, department, tool name and outcome, and what its row says,
 * so a person finds what they can read.
 */
function searchedWords(e: SimEvent): string {
  const known = searched.get(e);
  if (known !== undefined) return known;
  const d = (e.data ?? {}) as Record<string, unknown>;
  const { lead, text } = eventWords(e);
  const words = [e.type, e.leader, d.title, d.summary, d.department, d.name, d.outcome, lead + text]
    .filter((v): v is string => typeof v === 'string')
    .join('\n')
    .toLowerCase();
  searched.set(e, words);
  return words;
}

/**
 * Whether an event names the tool: a forge's own `name`, or an entry of a
 * report's `forgedTools`. `wanted` is lower-cased; a whole name matches only
 * that name, and a part of a name matches every name that holds it.
 */
function matchesToolHash(e: SimEvent, wanted: string, whole: boolean): boolean {
  const matches = (name: string) => (whole ? name === wanted : name.includes(wanted));
  const d = (e.data ?? {}) as Record<string, unknown>;
  // Names are read trimmed, as the toolbox's registry reads them.
  const name = typeof d.name === 'string' ? d.name.trim().toLowerCase() : '';
  if (name && matches(name)) return true;
  const tools = Array.isArray(d.forgedTools) ? d.forgedTools : [];
  for (const t of tools) {
    const tn =
      t && typeof t === 'object' && typeof (t as Record<string, unknown>).name === 'string'
        ? ((t as Record<string, unknown>).name as string).trim().toLowerCase()
        : '';
    if (tn && matches(tn)) return true;
  }
  return false;
}

/** What a run's events can be narrowed by. */
export interface LogFacets {
  /** The kinds of event, by name. */
  types: string[];
  /** How many events there are of each kind. */
  counts: ReadonlyMap<string, number>;
  /** The leaders, in the order they first speak. */
  actors: string[];
  maxTurn: number;
}

/**
 * Derive the universe of filter facets from the events currently in
 * view. Used to populate the tick boxes with their counts, the leader
 * dropdown, and the turn fields' bounds.
 */
export function extractAvailableFacets(events: readonly SimEvent[]): LogFacets {
  const counts = new Map<string, number>();
  const actors: string[] = [];
  const seenActors = new Set<string>();
  let maxTurn = 0;
  for (const e of events) {
    if (e.type) counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
    if (typeof e.leader === 'string' && e.leader && !seenActors.has(e.leader)) {
      seenActors.add(e.leader);
      actors.push(e.leader);
    }
    const t = extractTurn(e);
    if (t !== undefined && t > maxTurn) maxTurn = t;
  }
  return {
    types: [...counts.keys()].sort(),
    counts,
    actors,
    maxTurn,
  };
}

/**
 * The turn filter that two typed ends stand for, whichever is the larger;
 * null when they span every turn the run has, which filters nothing.
 */
export function turnRangeOf(from: number, to: number, maxTurn: number): [number, number] | null {
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  return low <= 0 && high >= maxTurn ? null : [low, high];
}

/**
 * Serialize active filters into a `?key=value&...` query string (no
 * leading `?`). Empty axes are omitted. Values URL-encoded via
 * URLSearchParams. Returns `''` when every axis is empty.
 */
export function serializeFiltersToUrl(filters: LogFilters): string {
  const params = new URLSearchParams();
  if (filters.query) params.set('logQuery', filters.query);
  if (filters.types.size > 0) {
    params.set('logTypes', [...filters.types].join(','));
  }
  if (filters.leader !== null) params.set('logLeader', filters.leader);
  if (filters.turnRange) {
    params.set('logTurnMin', String(filters.turnRange[0]));
    params.set('logTurnMax', String(filters.turnRange[1]));
  }
  const str = params.toString();
  return str ? `?${str}` : '';
}

/** The query parameters the Event Log keeps its filters in ({@link serializeFiltersToUrl}). */
export const LOG_FILTER_PARAMS = ['logQuery', 'logTypes', 'logLeader', 'logTurnMin', 'logTurnMax'] as const;

/**
 * The address with the Event Log's filters replaced by `filters`. Only the
 * log parameters change: every other parameter (the replay, the tab, the
 * sub view) stays, so a refresh reopens the same view. The hash stays
 * unless `dropHash` is set, which the panel does when the `#log=<tool>`
 * chip is cleared. Returns a path, query and hash, without the origin.
 */
export function hrefWithLogFilters(currentHref: string, filters: LogFilters, dropHash: boolean): string {
  const url = new URL(currentHref);
  for (const key of LOG_FILTER_PARAMS) url.searchParams.delete(key);
  new URLSearchParams(serializeFiltersToUrl(filters)).forEach((value, key) => url.searchParams.append(key, value));
  if (dropHash) url.hash = '';
  return url.pathname + url.search + url.hash;
}

/**
 * Parse filters out of a URL search + hash pair. `search` can include
 * or omit the leading `?`. Hash can include or omit the leading `#`.
 * Returns {@link emptyFilters} when everything is absent.
 */
export function parseFiltersFromUrl(
  search: string,
  hash: string,
): LogFilters {
  const filters = emptyFilters();
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const query = params.get('logQuery');
  if (query) filters.query = query;
  const types = params.get('logTypes');
  if (types) {
    const list = types.split(',').map((s) => s.trim()).filter(Boolean);
    filters.types = new Set(list);
  }
  const leader = params.get('logLeader');
  if (leader) filters.leader = leader;
  const tMin = params.get('logTurnMin');
  const tMax = params.get('logTurnMax');
  if (tMin !== null && tMax !== null) {
    const min = Number(tMin);
    const max = Number(tMax);
    if (Number.isFinite(min) && Number.isFinite(max)) {
      // Normalize so an inverted URL (tMin > tMax) doesn't silently
      // exclude every event — swap into [low, high] order.
      filters.turnRange = [Math.min(min, max), Math.max(min, max)];
    }
  }
  const hashBody = hash.startsWith('#') ? hash.slice(1) : hash;
  const hashMatch = hashBody.match(/(?:^|&)log=([^&]+)/);
  if (hashMatch) {
    try {
      filters.toolHash = decodeURIComponent(hashMatch[1]);
    } catch {
      filters.toolHash = hashMatch[1];
    }
    filters.toolExact = /(?:^|&)logExact=1(?:&|$)/.test(hashBody);
  }
  return filters;
}
