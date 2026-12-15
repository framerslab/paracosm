/**
 * The Library's date range: a preset of days (`range`) or a custom range
 * of local days (`from` and `to`, YYYY-MM-DD), as the address keeps them,
 * turned into the two instants the list asks the server with. Each
 * boundary is the start of a local day, computed with the browser's own
 * time zone rules for that day, so a range across a clock change holds
 * whole local days.
 *
 * @module paracosm/dashboard/library/dateRange
 */

/** The presets, in the order the range's list offers them. */
export const RANGE_PRESETS = ['today', '7d', '30d', '90d', '12m', 'year', 'all'] as const;
export type RangePreset = typeof RANGE_PRESETS[number];

/** Each preset's words. */
export const RANGE_WORDS: Record<RangePreset, string> = {
  today: 'Today',
  '7d': '7 days',
  '30d': '30 days',
  '90d': '90 days',
  '12m': '12 months',
  year: 'This year',
  all: 'All',
};

/** A range the address holds: a preset, or two local days. */
export type DateRange =
  | { kind: 'preset'; preset: RangePreset }
  | { kind: 'custom'; from: string; to: string };

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A local day typed as YYYY-MM-DD, or null for anything else (a day no calendar has included). */
export function parseDay(raw: string | null | undefined): { y: number; m: number; d: number } | null {
  const match = DAY.exec((raw ?? '').trim());
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return { y, m, d };
}

/** The address's range: `range` for a preset, `from` and `to` for a custom range; All when neither reads. */
export function rangeFromParams(params: URLSearchParams): DateRange {
  const from = params.get('from');
  const to = params.get('to');
  if (parseDay(from) && parseDay(to)) return { kind: 'custom', from: from!, to: to! };
  const preset = params.get('range');
  return { kind: 'preset', preset: (RANGE_PRESETS as readonly string[]).includes(preset ?? '') ? preset as RangePreset : 'all' };
}

/** Writes a range into the address's parameters: nothing for All. */
export function rangeToParams(range: DateRange, params: URLSearchParams): void {
  params.delete('range');
  params.delete('from');
  params.delete('to');
  if (range.kind === 'custom') {
    params.set('from', range.from);
    params.set('to', range.to);
  } else if (range.preset !== 'all') {
    params.set('range', range.preset);
  }
}

/** The start of the local day `days` after `day`. */
function startOfDay(day: { y: number; m: number; d: number }, days = 0): Date {
  return new Date(day.y, day.m - 1, day.d + days);
}

/** Today as a local day. */
function today(now: Date): { y: number; m: number; d: number } {
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

/**
 * The two instants a range asks the server with, ISO 8601 in UTC: the start
 * of its first day and the start of the day after its last. All asks none.
 * A custom range whose To comes before its From is read with the two swapped.
 */
export function rangeInstants(range: DateRange, now = new Date()): { createdFrom?: string; createdBefore?: string } {
  if (range.kind === 'custom') {
    let from = parseDay(range.from)!;
    let to = parseDay(range.to)!;
    if (startOfDay(to) < startOfDay(from)) [from, to] = [to, from];
    return { createdFrom: startOfDay(from).toISOString(), createdBefore: startOfDay(to, 1).toISOString() };
  }
  const day = today(now);
  const before = startOfDay(day, 1).toISOString();
  switch (range.preset) {
    case 'today': return { createdFrom: startOfDay(day).toISOString(), createdBefore: before };
    case '7d': return { createdFrom: startOfDay(day, -6).toISOString(), createdBefore: before };
    case '30d': return { createdFrom: startOfDay(day, -29).toISOString(), createdBefore: before };
    case '90d': return { createdFrom: startOfDay(day, -89).toISOString(), createdBefore: before };
    // The day after this day a year ago: from 29 February, the day after 28 February of a year that has none.
    case '12m': {
      const lastYearDay = Math.min(day.d, new Date(day.y - 1, day.m, 0).getDate());
      return { createdFrom: new Date(day.y - 1, day.m - 1, lastYearDay + 1).toISOString(), createdBefore: before };
    }
    case 'year': return { createdFrom: new Date(day.y, 0, 1).toISOString(), createdBefore: before };
    default: return {};
  }
}

/** A range's words on its key: "All", "7 days", "2 Dec to 8 Dec 2026". */
export function rangeWords(range: DateRange): string {
  if (range.kind === 'preset') return RANGE_WORDS[range.preset];
  let from = parseDay(range.from)!;
  let to = parseDay(range.to)!;
  if (startOfDay(to) < startOfDay(from)) [from, to] = [to, from];
  const short = (day: { y: number; m: number; d: number }) => startOfDay(day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const year = startOfDay(to).toLocaleDateString(undefined, { year: 'numeric' });
  return from.y === to.y ? `${short(from)} to ${short(to)} ${year}` : `${short(from)} ${from.y} to ${short(to)} ${year}`;
}

/** True when the range narrows the list. */
export function rangeActive(range: DateRange): boolean {
  return range.kind === 'custom' || range.preset !== 'all';
}
