/**
 * Changes to a scenario file's JSON text by the path of one part, so a
 * change in the form rewrites that part and nothing else in the file: the
 * rest of the text keeps its spacing, its order and its lines.
 *
 * Each function answers the new text, or `null` when the text does not
 * parse or the part's place cannot take the change.
 *
 * @module paracosm/dashboard/studio/creator/jsonEdit
 */
import { pathKey, readJson, type JsonPath, type ReadJson } from './jsonLines.js';

const INDENT = 2;

/** How far the line that holds `offset` is indented, in spaces. */
function indentAt(text: string, offset: number): number {
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  let n = 0;
  while (text[lineStart + n] === ' ') n += 1;
  return n;
}

/** `value` as JSON, its later lines indented to stand `indent` spaces deep. */
function written(value: unknown, indent: number): string {
  const lines = JSON.stringify(value, null, INDENT).split('\n');
  return lines.map((line, index) => (index === 0 ? line : ' '.repeat(indent) + line)).join('\n');
}

/** The value at `path` of a parsed file, or undefined. */
export function valueAt(root: unknown, path: JsonPath): unknown {
  let at: unknown = root;
  for (const part of path) {
    if (typeof at !== 'object' || at === null) return undefined;
    at = (at as Record<string | number, unknown>)[part];
  }
  return at;
}

/** Adds `key: value` as the last member of the object, or `value` as the last entry of the list, at `parent`. */
function appended(text: string, read: ReadJson, parent: JsonPath, key: string | number, value: unknown): string | null {
  const place = read.places.get(pathKey(parent));
  if (!place) return null;
  const open = text[place.valueStart];
  const isList = open === '[';
  if (open !== '{' && !isList) return null;
  if (isList !== (typeof key === 'number')) return null;
  const children = read.children.get(pathKey(parent)) ?? [];
  const parentIndent = indentAt(text, place.start);
  const label = isList ? '' : `${JSON.stringify(String(key))}: `;
  if (children.length === 0) {
    const childIndent = parentIndent + INDENT;
    const inner = `\n${' '.repeat(childIndent)}${label}${written(value, childIndent)}\n${' '.repeat(parentIndent)}`;
    return text.slice(0, place.valueStart + 1) + inner + text.slice(place.end - 1);
  }
  const last = read.places.get(pathKey([...parent, children[children.length - 1]]));
  const first = read.places.get(pathKey([...parent, children[0]]));
  if (!last || !first) return null;
  // A container written on one line keeps its one line.
  if (first.line === place.valueLine) {
    return `${text.slice(0, last.end)}, ${label}${JSON.stringify(value)}${text.slice(last.end)}`;
  }
  const childIndent = indentAt(text, first.start);
  return `${text.slice(0, last.end)},\n${' '.repeat(childIndent)}${label}${written(value, childIndent)}${text.slice(last.end)}`;
}

/**
 * The text with the part at `path` set to `value`. A part the file holds
 * keeps its place and takes the new value; a part it lacks is added as the
 * last member of the object that should hold it, with any object between
 * them that the file also lacks.
 */
export function setJsonValue(text: string, path: JsonPath, value: unknown): string | null {
  const read = readJson(text);
  if (!read.ok) return null;
  const place = read.places.get(pathKey(path));
  if (place) {
    const replacement = written(value, indentAt(text, place.start));
    if (text.slice(place.valueStart, place.end) === replacement) return text;
    return text.slice(0, place.valueStart) + replacement + text.slice(place.end);
  }
  if (path.length === 0) return null;
  // The nearest part the file holds takes what is missing under it.
  for (let depth = path.length - 1; depth >= 0; depth -= 1) {
    const parent = path.slice(0, depth);
    if (!read.places.get(pathKey(parent))) continue;
    let missing: unknown = value;
    for (let n = path.length - 1; n > depth; n -= 1) {
      const key = path[n];
      missing = typeof key === 'number' ? [missing] : { [key]: missing };
    }
    return appended(text, read, parent, path[depth], missing);
  }
  return null;
}

/**
 * The text without the part at `path`: the member or the entry goes with
 * its comma, and the parts beside it keep their lines. A part the file
 * does not hold leaves the text as it is.
 */
export function removeJsonValue(text: string, path: JsonPath): string | null {
  const read = readJson(text);
  if (!read.ok || path.length === 0) return read.ok ? text : null;
  const place = read.places.get(pathKey(path));
  if (!place) return text;
  const parent = path.slice(0, -1);
  const parentPlace = read.places.get(pathKey(parent));
  const children = read.children.get(pathKey(parent)) ?? [];
  const index = children.indexOf(path[path.length - 1]);
  if (!parentPlace || index < 0) return null;
  if (children.length === 1) {
    // The last part out leaves an empty object or list.
    return text.slice(0, parentPlace.valueStart + 1) + text.slice(parentPlace.end - 1);
  }
  if (index === children.length - 1) {
    const before = read.places.get(pathKey([...parent, children[index - 1]]));
    return before ? text.slice(0, before.end) + text.slice(place.end) : null;
  }
  const after = read.places.get(pathKey([...parent, children[index + 1]]));
  return after ? text.slice(0, place.start) + text.slice(after.start) : null;
}

/**
 * The text with the member `from` of the object at `parent` named `to`,
 * in its place and with its value as written.
 */
export function renameJsonKey(text: string, parent: JsonPath, from: string, to: string): string | null {
  const read = readJson(text);
  if (!read.ok) return null;
  const place = read.places.get(pathKey([...parent, from]));
  if (!place) return null;
  if (from === to) return text;
  if (read.places.get(pathKey([...parent, to]))) return null;
  // The key is the string that starts the member: it ends at its first quote no backslash escapes.
  let end = place.start + 1;
  while (end < text.length && text[end] !== '"') end += text[end] === '\\' ? 2 : 1;
  if (end >= text.length) return null;
  return text.slice(0, place.start) + JSON.stringify(to) + text.slice(end + 1);
}
