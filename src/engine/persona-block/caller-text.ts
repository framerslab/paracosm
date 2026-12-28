/**
 * Reading caller text into a prompt block. Every value ends on one line,
 * cut to a limit, and what is not used is named and never quoted, so a
 * value cannot start a line of its own, imitate a heading or grow a block
 * without bound. Nothing here throws on a value of the wrong type.
 *
 * @module paracosm/engine/persona-block/caller-text
 */

/** How many names a {@link SkippedNames} holds at most, so a log line of them stays short whatever the input. */
export const SKIPPED_MAX = 40;
/** How many items of a list are read at most. */
const READ_MAX = 200;
/** The longest key of a caller's record that is printed or named, in characters. */
export const KEY_MAX = 40;

/** Line breaks, tabs and every other control character, U+0085, U+2028 and U+2029 among them. */
const CONTROL_RUN = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g;

/** Whether a value is a plain record: an object that is neither null nor an array. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Whether a value is a finite number. */
export function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** One line: each run of control characters becomes one space. */
export function flatten(text: string): string {
  return text.replace(CONTROL_RUN, ' ').trim();
}

/** One line, at most `max` characters of the caller's text, then "(cut)". */
export function clip(text: string, max: number): string {
  const flat = flatten(text);
  if (flat.length <= max) return flat;
  let end = max;
  const last = flat.charCodeAt(end - 1);
  // Never split a surrogate pair.
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return `${flat.slice(0, end)} (cut)`;
}

/** JSON on one line: `JSON.stringify`, then the same flattening as any caller text. */
export function jsonLine(value: unknown): string {
  return flatten(JSON.stringify(value));
}

/** A number with two decimals. */
export function twoDecimals(value: number): string {
  return value.toFixed(2);
}

/** Collects what was not applied, by name, up to {@link SKIPPED_MAX}. */
export class SkippedNames {
  readonly names: string[] = [];

  /** Adds one name, such as "subject.markers[2].value". */
  add(name: string): void {
    if (this.names.length < SKIPPED_MAX) this.names.push(name);
  }

  /** Names each key of `value` outside `known`. */
  unknownKeys(value: Record<string, unknown>, known: ReadonlySet<string>, path: string): void {
    for (const key of Object.keys(value)) {
      if (!known.has(key)) this.add(`${path}.${clip(key, KEY_MAX)}`);
    }
  }
}

/** A caller string, on one line and cut to `max`; undefined when absent, empty or not a string. */
export function textField(value: unknown, max: number, path: string, skipped: SkippedNames): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    skipped.add(path);
    return undefined;
  }
  return clip(value, max) || undefined;
}

/** A list as a block prints it: the items kept and, when the list was cut, how many it held. */
export interface KeptList<T> {
  items: T[];
  /** The input's length, when items past the limit were not printed. */
  of?: number;
}

/** " (the first 12 of 15)" for a list cut at its limit, so a model never reads a prefix as the whole list. */
export function countNote(list: KeptList<unknown>, how = ''): string {
  return list.of === undefined ? '' : ` (the first ${list.items.length} of ${list.of}${how})`;
}

/** The kept items and, when the read stopped before the end of `value`, its length; names the cut in `skipped`. */
function kept<T>(
  items: T[], read: number, value: readonly unknown[], path: string, skipped: SkippedNames,
): KeptList<T> | undefined {
  if (items.length === 0) return undefined;
  if (read >= value.length) return { items };
  skipped.add(`${path} beyond ${items.length}`);
  return { items, of: value.length };
}

/** How much of a list is kept: at most `items` of them, each cut to `chars` characters. */
export interface ListLimit {
  items: number;
  chars: number;
}

/** A list of caller strings, each on one line and cut. */
export function stringList(
  value: unknown, limit: ListLimit, path: string, skipped: SkippedNames,
): KeptList<string> | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) {
    skipped.add(path);
    return undefined;
  }
  const out: string[] = [];
  let i = 0;
  for (; i < value.length && i < READ_MAX && out.length < limit.items; i++) {
    const item: unknown = value[i];
    if (typeof item !== 'string') {
      skipped.add(`${path}[${i}]`);
      continue;
    }
    const text = clip(item, limit.chars);
    if (text) out.push(text);
  }
  return kept(out, i, value, path, skipped);
}

/** A list of records, each read by `read`, at most `max` of them. */
export function recordList(
  value: unknown, max: number, path: string, skipped: SkippedNames,
  read: (item: Record<string, unknown>, path: string) => Record<string, unknown>,
): KeptList<Record<string, unknown>> | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) {
    skipped.add(path);
    return undefined;
  }
  const out: Array<Record<string, unknown>> = [];
  let i = 0;
  for (; i < value.length && i < READ_MAX && out.length < max; i++) {
    const item: unknown = value[i];
    if (!isRecord(item)) {
      skipped.add(`${path}[${i}]`);
      continue;
    }
    const fields = read(item, `${path}[${i}]`);
    if (Object.keys(fields).length > 0) out.push(fields);
  }
  return kept(out, i, value, path, skipped);
}
