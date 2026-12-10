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

/** A value's place: where its key starts (or the value, for an array entry and the root) and where the value ends. */
export interface ValuePlace extends TextPlace {
  /** The line its value ends on. */
  endLine: number;
}

/** What the reader answers for text that parses. */
export interface ReadJson {
  ok: true;
  value: unknown;
  /** Each part's place, by its path joined with dots (`setup.defaultTurns`, `departments.1.id`); the root is `''`. */
  places: Map<string, ValuePlace>;
}

/** What the reader answers for text that does not parse. */
export interface JsonSyntaxProblem {
  ok: false;
  line: number;
  column: number;
  /** What belongs at that place, in words: "a comma or a closing brace belongs here". */
  message: string;
}

class Reader {
  private i = 0;
  private line = 1;
  private lineStart = 0;
  readonly places = new Map<string, ValuePlace>();

  constructor(private readonly text: string) {}

  private place(): TextPlace {
    return { line: this.line, column: this.i - this.lineStart + 1 };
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

  read(): unknown {
    this.space();
    const start = this.place();
    const value = this.value('');
    this.places.set('', { ...start, endLine: this.line });
    this.space();
    if (this.i < this.text.length) this.fail('the file ends after its one value');
    return value;
  }

  private value(path: string): unknown {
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

  private child(path: string, key: string | number): string {
    return path === '' ? String(key) : `${path}.${key}`;
  }

  private object(path: string): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    this.i += 1;
    this.space();
    if (this.text[this.i] === '}') {
      this.i += 1;
      return out;
    }
    for (;;) {
      this.space();
      if (this.text[this.i] !== '"') this.fail(this.text[this.i] === '}' ? 'a key belongs here, after the comma' : 'a key in double quotes belongs here');
      const keyPlace = this.place();
      const key = this.string();
      this.space();
      if (this.text[this.i] !== ':') this.fail('a colon belongs here');
      this.i += 1;
      this.space();
      const childPath = this.child(path, key);
      const value = this.value(childPath);
      // `__proto__` is kept as an own key, as JSON.parse keeps it.
      Object.defineProperty(out, key, { value, enumerable: true, writable: true, configurable: true });
      this.places.set(childPath, { ...keyPlace, endLine: this.line });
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

  private array(path: string): unknown[] {
    const out: unknown[] = [];
    this.i += 1;
    this.space();
    if (this.text[this.i] === ']') {
      this.i += 1;
      return out;
    }
    for (;;) {
      this.space();
      const childPath = this.child(path, out.length);
      const start = this.place();
      if (this.text[this.i] === ']') this.fail('a value belongs here, after the comma');
      out.push(this.value(childPath));
      this.places.set(childPath, { ...start, endLine: this.line });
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
    const match = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(this.text.slice(this.i, this.i + 400));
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
    return { ok: true, value, places: reader.places };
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
