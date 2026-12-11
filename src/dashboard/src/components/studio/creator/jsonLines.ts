/**
 * Reads JSON text the way Studio's creator needs it: the value, where each
 * part of it stands (its line and column), and for text that does not
 * parse, the line and column of the first problem with a sentence on what
 * belongs there.
 *
 * `JSON.parse` gives neither: its errors name a character offset in words
 * that differ between engines, and it keeps no place for a value. This
 * reader follows RFC 8259 and answers the same values `JSON.parse` does.
 *
 * @module paracosm/dashboard/studio/creator/jsonLines
 */

/** Where a part of the text starts: 1-based line and column. */
export interface TextPlace {
  line: number;
  column: number;
}

/**
 * A value's place: where its key starts (or the value, for an array entry
 * and the root), where the value itself starts, and where it ends.
 */
export interface ValuePlace extends TextPlace {
  /** The line its value ends on. */
  endLine: number;
  /** The 0-based offset of its key (or its value, for an array entry and the root) in the text. */
  start: number;
  /** The 0-based offset of the value's first character. */
  valueStart: number;
  /** The line the value starts on, and its column there. */
  valueLine: number;
  valueColumn: number;
  /** The 0-based offset just past the value's last character. */
  end: number;
}

/** A part's path in the file: its keys and indexes from the root down. */
export type JsonPath = ReadonlyArray<string | number>;

/**
 * The key a path's place is kept under: its parts as a JSON list of text,
 * so no two paths share a key whatever characters a file's keys hold (a
 * dot, a NUL). An index and the same figure as text give one key, as one
 * parent is a list or an object, never both. The root's key is `''`.
 */
export function pathKey(path: JsonPath): string {
  return path.length === 0 ? '' : JSON.stringify(path.map(String));
}

/** What the reader answers for text that parses. */
export interface ReadJson {
  ok: true;
  value: unknown;
  /** Each part's place, by its {@link pathKey}. */
  places: Map<string, ValuePlace>;
  /** The keys of each object and the indexes of each list, in the file's order, by the container's {@link pathKey}. */
  children: Map<string, Array<string | number>>;
}

/** What the reader answers for text that does not parse. */
export interface JsonSyntaxProblem {
  ok: false;
  line: number;
  column: number;
  /** What belongs at that place, in words: "a comma or a closing brace belongs here". */
  message: string;
}

/** A JSON number, read at a given offset (sticky). */
const NUMBER = /-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/y;

class Reader {
  private i = 0;
  private line = 1;
  private lineStart = 0;
  readonly places = new Map<string, ValuePlace>();
  readonly children = new Map<string, Array<string | number>>();

  constructor(private readonly text: string) {}

  private place(): TextPlace {
    return { line: this.line, column: this.i - this.lineStart + 1 };
  }

  /** Drops the places and lists of a part and of every part under it. */
  private forget(path: Array<string | number>): void {
    const key = pathKey(path);
    const under = `${key.slice(0, -1)},`;
    for (const map of [this.places, this.children] as Array<Map<string, unknown>>) {
      for (const held of [...map.keys()]) if (held === key || held.startsWith(under)) map.delete(held);
    }
  }

  private fail(message: string): never {
    throw Object.assign(new Error(message), { at: this.place() });
  }

  private space(): void {
    for (;;) {
      const ch = this.text.charCodeAt(this.i);
      if (ch === 0x20 || ch === 0x09 || ch === 0x0d) this.i += 1;
      else if (ch === 0x0a) {
        this.i += 1;
        this.line += 1;
        this.lineStart = this.i;
      } else return;
    }
  }

  /** The place of a part whose key (or value) starts at `at` and whose value starts at `valueAt`, read up to here. */
  private placed(at: TextPlace & { offset: number }, valueAt: TextPlace & { offset: number }): ValuePlace {
    return {
      line: at.line,
      column: at.column,
      start: at.offset,
      valueStart: valueAt.offset,
      valueLine: valueAt.line,
      valueColumn: valueAt.column,
      endLine: this.line,
      end: this.i,
    };
  }

  private here(): TextPlace & { offset: number } {
    return { ...this.place(), offset: this.i };
  }

  read(): unknown {
    this.space();
    const start = this.here();
    const value = this.value([]);
    this.places.set('', this.placed(start, start));
    this.space();
    if (this.i < this.text.length) this.fail('the file ends after its one value');
    return value;
  }

  private value(path: Array<string | number>): unknown {
    const ch = this.text[this.i];
    if (ch === '{') return this.object(path);
    if (ch === '[') return this.array(path);
    if (ch === '"') return this.string();
    if (ch === '-' || (ch >= '0' && ch <= '9')) return this.number();
    for (const [word, value] of [['true', true], ['false', false], ['null', null]] as const) {
      if (this.text.startsWith(word, this.i)) {
        this.i += word.length;
        return value;
      }
    }
    if (ch === undefined) this.fail('a value belongs here, and the file ends');
    this.fail('a value belongs here');
  }

  private object(path: Array<string | number>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    const keys: string[] = [];
    const seen = new Set<string>();
    this.children.set(pathKey(path), keys);
    this.i += 1;
    this.space();
    if (this.text[this.i] === '}') {
      this.i += 1;
      return out;
    }
    for (;;) {
      this.space();
      if (this.text[this.i] !== '"') this.fail(this.text[this.i] === '}' ? 'a key belongs here, after the comma' : 'a key in double quotes belongs here');
      const keyPlace = this.here();
      const key = this.string();
      this.space();
      if (this.text[this.i] !== ':') this.fail('a colon belongs here');
      this.i += 1;
      this.space();
      const childPath = [...path, key];
      // A key written twice keeps its last value, as JSON.parse does: the earlier member's places go.
      if (seen.has(key)) this.forget(childPath);
      const valuePlace = this.here();
      const value = this.value(childPath);
      // `__proto__` is kept as an own key, as JSON.parse keeps it.
      Object.defineProperty(out, key, { value, enumerable: true, writable: true, configurable: true });
      // A key written twice keeps its last value, as JSON.parse does, and its last place.
      if (!seen.has(key)) {
        seen.add(key);
        keys.push(key);
      }
      this.places.set(pathKey(childPath), this.placed(keyPlace, valuePlace));
      this.space();
      const next = this.text[this.i];
      if (next === ',') {
        this.i += 1;
        continue;
      }
      if (next === '}') {
        this.i += 1;
        return out;
      }
      this.fail('a comma or a closing brace belongs here');
    }
  }

  private array(path: Array<string | number>): unknown[] {
    const out: unknown[] = [];
    const indexes: number[] = [];
    this.children.set(pathKey(path), indexes);
    this.i += 1;
    this.space();
    if (this.text[this.i] === ']') {
      this.i += 1;
      return out;
    }
    for (;;) {
      this.space();
      const childPath = [...path, out.length];
      const start = this.here();
      if (this.text[this.i] === ']') this.fail('a value belongs here, after the comma');
      indexes.push(out.length);
      out.push(this.value(childPath));
      this.places.set(pathKey(childPath), this.placed(start, start));
      this.space();
      const next = this.text[this.i];
      if (next === ',') {
        this.i += 1;
        continue;
      }
      if (next === ']') {
        this.i += 1;
        return out;
      }
      this.fail('a comma or a closing bracket belongs here');
    }
  }

  private string(): string {
    this.i += 1;
    let out = '';
    for (;;) {
      const ch = this.text[this.i];
      if (ch === undefined) this.fail('a closing quote belongs here, and the file ends');
      if (ch === '"') {
        this.i += 1;
        return out;
      }
      if (ch === '\n') this.fail('a closing quote belongs here, before the line ends');
      if (ch < ' ') this.fail('a control character is not allowed in text; write it as an escape');
      if (ch === '\\') {
        const esc = this.text[this.i + 1];
        const simple: Record<string, string> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
        if (esc !== undefined && esc in simple) {
          out += simple[esc];
          this.i += 2;
          continue;
        }
        if (esc === 'u' && /^[0-9a-fA-F]{4}$/.test(this.text.slice(this.i + 2, this.i + 6))) {
          out += String.fromCharCode(parseInt(this.text.slice(this.i + 2, this.i + 6), 16));
          this.i += 6;
          continue;
        }
        this.i += 1;
        this.fail('an escape such as \\n, \\" or \\u00e9 belongs here');
      }
      out += ch;
      this.i += 1;
    }
  }

  private number(): number {
    // Read where the number stands, however long, with no copy of the rest of the text.
    NUMBER.lastIndex = this.i;
    const match = NUMBER.exec(this.text);
    if (!match) this.fail('a number belongs here');
    this.i += match[0].length;
    const next = this.text[this.i];
    if (next !== undefined && /[0-9.eE+\-a-zA-Z_]/.test(next)) this.fail('a number ends here');
    return Number(match[0]);
  }
}

/**
 * Reads JSON text: its value and each part's place, or the place of its
 * first syntax problem and what belongs there.
 */
export function readJson(text: string): ReadJson | JsonSyntaxProblem {
  const reader = new Reader(text);
  try {
    const value = reader.read();
    return { ok: true, value, places: reader.places, children: reader.children };
  } catch (err) {
    const at = (err as { at?: TextPlace }).at ?? { line: 1, column: 1 };
    return { ok: false, line: at.line, column: at.column, message: (err as Error).message };
  }
}

/** The 1-based line `line` of `text`, as written. */
export function lineOf(text: string, line: number): string {
  let start = 0;
  for (let n = 1; n < line; n += 1) {
    const next = text.indexOf('\n', start);
    if (next < 0) return '';
    start = next + 1;
  }
  const end = text.indexOf('\n', start);
  return text.slice(start, end < 0 ? text.length : end).replace(/\r$/, '');
}

/**
 * The {@link pathKey} of the innermost part of the text that holds the
 * 0-based `offset`, or `''` (the root) when none does.
 */
export function pathAt(places: Map<string, ValuePlace>, offset: number): string {
  let found = '';
  let size = Infinity;
  for (const [path, place] of places) {
    if (path === '' || offset < place.start || offset > place.end) continue;
    if (place.end - place.start < size) {
      found = path;
      size = place.end - place.start;
    }
  }
  return found;
}

/** The 1-based line and column of a 0-based `offset` in `text`. */
export function placeOfOffset(text: string, offset: number): TextPlace {
  const upTo = text.slice(0, Math.max(0, Math.min(offset, text.length)));
  const lastBreak = upTo.lastIndexOf('\n');
  let line = 1;
  for (let at = upTo.indexOf('\n'); at >= 0; at = upTo.indexOf('\n', at + 1)) line += 1;
  return { line, column: upTo.length - lastBreak };
}

/**
 * The text laid out with two spaces a level, from its own tokens: only the
 * spaces and line breaks between parts change. Each number keeps the
 * figure as written (a number past 2^53, `1e999`), each string and key its
 * escapes, and each object every member in the file's order, a key written
 * twice included. Answers `null` for text that does not parse.
 */
export function formatJson(text: string): string | null {
  if (!readJson(text).ok) return null;
  const SPACE = ' \t\n\r';
  let out = '';
  let depth = 0;
  const pad = () => `\n${'  '.repeat(depth)}`;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (SPACE.includes(ch)) {
      i += 1;
    } else if (ch === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (ch === '{' || ch === '[') {
      let k = i + 1;
      while (k < text.length && SPACE.includes(text[k])) k += 1;
      const close = ch === '{' ? '}' : ']';
      if (text[k] === close) {
        out += ch + close;
        i = k + 1;
      } else {
        depth += 1;
        out += ch + pad();
        i += 1;
      }
    } else if (ch === '}' || ch === ']') {
      depth -= 1;
      out += pad() + ch;
      i += 1;
    } else if (ch === ',') {
      out += `,${pad()}`;
      i += 1;
    } else if (ch === ':') {
      out += ': ';
      i += 1;
    } else {
      let j = i;
      while (j < text.length && !(SPACE + ',:{}[]"').includes(text[j])) j += 1;
      out += text.slice(i, j);
      i = j;
    }
  }
  return out;
}

/**
 * The path of the innermost part of the text that holds the 0-based
 * `offset`: the root's (`[]`) when no part under it does.
 */
export function pathOfOffset(read: ReadJson, offset: number): Array<string | number> {
  const path: Array<string | number> = [];
  for (;;) {
    const children = read.children.get(pathKey(path));
    if (!children) return path;
    const inside = children.find((child) => {
      const place = read.places.get(pathKey([...path, child]));
      return !!place && offset >= place.start && offset <= place.end;
    });
    if (inside === undefined) return path;
    path.push(inside);
  }
}
