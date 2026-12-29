/**
 * A forged tool's code on lines a person can read.
 *
 * The models often write a whole tool on one line, which runs out of the code
 * box and has to be scrolled sideways to be read at all. Such code is laid out
 * here: a statement a line, each block indented, a short object on one line.
 * Only the white space between its words changes; every word, string and
 * comment stays as it was written, and Copy code copies the code as it ran.
 * A line break the code has is kept, since one can end a statement (`return`
 * and its value on the next line are two); only more of them are added, after
 * marks where a break changes nothing.
 * Code whose own lines are short is left as it is, and so is code this reader
 * cannot follow to its end. The lines made here are read again before they are
 * shown: they hold the same words and marks in the same order, or the code
 * stays as it was written.
 *
 * @module paracosm/dashboard/forge/codeLayout
 */

/** A line longer than this is too long to read across the code box. */
const LONG_LINE = 160;
/** An object or a list of arguments up to this long stays on one line. */
const SHORT = 88;
/** Templates inside templates deeper than this are followed no further. */
const DEEPEST = 20;

type Kind = 'word' | 'mark' | 'text' | 'note' | 'line-note';
interface Token {
  text: string;
  kind: Kind;
  /** The code has white space before it. */
  spaced: boolean;
  /** The code breaks its line before it. */
  broke: boolean;
}

/** A name, a word of the language or the digits of a number. */
const NAME = /[$\u200c\u200d\p{ID_Continue}]+/uy;
/** The language's marks. Any other character outside a string means the reader has lost its place. */
const MARK = /[{}()[\].;,<>=+\-*%&|^!~?:#@]/;
/** Where a line of code ends. */
const LINE_END = /[\n\u2028\u2029]/g;

/** Words after which a slash starts a pattern, never a division. */
const BEFORE_PATTERN = new Set(['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'instanceof']);
/** Words whose brackets hold a condition: a slash after them starts a statement, and so a pattern. */
const CONDITIONAL = new Set(['if', 'while', 'for', 'with']);

/** The end of a template literal that starts at `from`, its `${}` parts read as the code they are; -1 where it has none. */
function templateEnd(code: string, from: number, depth: number): number {
  for (let at = from + 1; at < code.length; at += 1) {
    if (code[at] === '\\') at += 1;
    else if (code[at] === '`') return at + 1;
    else if (code[at] === '$' && code[at + 1] === '{') {
      const part = read(code, at + 2, depth + 1);
      if (!part) return -1;
      at = part.end - 1;
    }
  }
  return -1;
}

function stringEnd(code: string, from: number): number {
  for (let at = from + 1; at < code.length; at += 1) {
    if (code[at] === '\\') at += 1;
    else if (code[at] === code[from]) return at + 1;
    else if (code[at] === '\n') return -1;
  }
  return -1;
}

function patternEnd(code: string, from: number): number {
  let inClass = false;
  for (let at = from + 1; at < code.length; at += 1) {
    if (code[at] === '\\') at += 1;
    else if (code[at] === '\n') return -1;
    else if (code[at] === '[') inClass = true;
    else if (code[at] === ']') inClass = false;
    else if (code[at] === '/' && !inClass) {
      let end = at + 1;
      while (/[a-z]/i.test(code[end] ?? '')) end += 1;
      return end;
    }
  }
  return -1;
}

/**
 * The code from `from` as its words, marks, strings and comments, and where it
 * ends: the code's own end, or inside a template (`depth` over 0) past the
 * brace that closes its `${`. Null where one of its parts has no end.
 */
function read(code: string, from = 0, depth = 0): { tokens: Token[]; end: number } | null {
  if (depth > DEEPEST) return null;
  const tokens: Token[] = [];
  /** The last token that is no comment, and the one before it. */
  let last: Token | undefined;
  let earlier: Token | undefined;
  /** For each open round bracket, whether it holds a condition; and whether the one closed last did. */
  const conditions: boolean[] = [];
  let conditionClosed = false;
  /** How many braces of its own stand open. */
  let braces = 0;
  let spaced = false;
  let broke = false;
  let at = from;
  while (at < code.length) {
    const mark = code[at];
    if (/\s/.test(mark)) { spaced = true; broke ||= /[\n\r\u2028\u2029]/.test(mark); at += 1; continue; }
    if (depth > 0 && mark === '}' && braces === 0) return { tokens, end: at + 1 };
    let end = at + 1;
    let kind: Kind = 'mark';
    NAME.lastIndex = at;
    const name = NAME.exec(code);
    if (name) {
      end = at + name[0].length;
      // A number's own dot and its exponent's sign belong to it.
      if (/\d/.test(mark)) while (/[\w.]/.test(code[end] ?? '') || /[+-]/.test(code[end] ?? '') && /[eE]/.test(code[end - 1]) && !/^0x/i.test(code.slice(at, at + 2))) end += 1;
      kind = 'word';
    } else if (mark === '"' || mark === "'") { end = stringEnd(code, at); kind = 'text'; }
    else if (mark === '`') { end = templateEnd(code, at, depth); kind = 'text'; }
    else if (mark === '/' && code[at + 1] === '/') { LINE_END.lastIndex = at; end = LINE_END.exec(code)?.index ?? code.length; kind = 'line-note'; }
    else if (mark === '/' && code[at + 1] === '*') { end = code.indexOf('*/', at + 2) + 2; if (end < 2) return null; kind = 'note'; }
    else if (mark === '/') {
      // After a brace a slash divides an object or starts a statement, and which is not known here.
      if (last?.text === '}') return null;
      const counted = (last?.text === '++' || last?.text === '--') && earlier !== undefined && isValueEnd(earlier);
      const pattern = !last || last.kind === 'word' && BEFORE_PATTERN.has(last.text)
        || last.kind === 'mark' && !counted && (last.text === ')' ? conditionClosed : last.text !== ']');
      if (pattern) { end = patternEnd(code, at); kind = 'text'; }
      else if (code[at + 1] === '=') end = at + 2;
    } else {
      if (!MARK.test(mark)) return null;
      const sign = /^(?:>>>=|\.\.\.|===|!==|\*\*=|<<=|>>=|>>>|&&=|\|\|=|\?\?=|=>|==|!=|<=|>=|&&|\|\||\?\?|\?\.(?!\d)|\+\+|--|\+=|-=|\*=|%=|&=|\|=|\^=|<<|>>|\*\*)/.exec(code.slice(at, at + 4));
      if (sign) end = at + sign[0].length;
    }
    if (end < 0) return null;
    const text = code.slice(at, end);
    const token: Token = { text: kind === 'line-note' ? text.trimEnd() : text, kind, spaced, broke };
    if (kind === 'mark') {
      if (text === '(') conditions.push(last?.kind === 'word' && CONDITIONAL.has(last.text));
      else if (text === ')') conditionClosed = conditions.pop() === true;
      else if (text === '{') braces += 1;
      else if (text === '}') braces -= 1;
    }
    tokens.push(token);
    if (kind !== 'note' && kind !== 'line-note') [earlier, last] = [last, token];
    spaced = false;
    broke = false;
    at = end;
  }
  return depth > 0 ? null : { tokens, end: at };
}

/** Whether a value can end here: a name, a string, a bracket that closes one. */
function isValueEnd({ kind, text }: Token): boolean {
  return kind === 'text' || kind === 'word' && !BEFORE_PATTERN.has(text) || kind === 'mark' && (text === ')' || text === ']' || text === '}');
}

const OPENS: Readonly<Record<string, string>> = { '{': '}', '(': ')', '[': ']' };

/** The place of the mark that closes each opening one, and the opening mark each token stands in (-1 for none); null where they do not pair up. */
function pairs(tokens: readonly Token[]): { closing: Map<number, number>; inside: number[] } | null {
  const closing = new Map<number, number>();
  const inside: number[] = [];
  const open: number[] = [];
  for (const [i, { text, kind }] of tokens.entries()) {
    inside.push(open.at(-1) ?? -1);
    if (kind !== 'mark') continue;
    if (OPENS[text]) open.push(i);
    else if (text === ')' || text === ']' || text === '}') {
      const from = open.pop();
      if (from === undefined || OPENS[tokens[from].text] !== text) return null;
      closing.set(from, i);
    }
  }
  return open.length === 0 ? { closing, inside } : null;
}

/** Signs with a space on both sides. The rest (`.`, `!`, `(`, `++`, …) stand against their words. */
const SPACED = new Set(['=', '==', '===', '!=', '!==', '<', '>', '<=', '>=', '&&', '||', '??', '=>', '+=', '-=', '*=', '/=', '%=', '**=', '&&=', '||=', '??=', '&=', '|=', '^=', '<<=', '>>=', '>>>=', '*', '/', '%', '**', '?', '&', '|', '^', '<<', '>>', '>>>']);

/** Whether a sign at `i` joins two values, where `+` and `-` can also stand before one. */
function joins(tokens: readonly Token[], i: number): boolean {
  const { text } = tokens[i];
  if (text !== '+' && text !== '-') return SPACED.has(text);
  const [earlier, before] = [tokens[i - 2], tokens[i - 1]];
  if (before?.text === '++' || before?.text === '--') return earlier !== undefined && isValueEnd(earlier);
  return before !== undefined && isValueEnd(before);
}

function spaceBetween(tokens: readonly Token[], i: number, ternary: ReadonlySet<number>): string {
  const [a, b] = [tokens[i - 1], tokens[i]];
  if (!a) return '';
  const words = (token: Token) => token.kind === 'word' || token.kind === 'text';
  if (b.kind === 'note' || a.kind === 'note' || b.kind === 'line-note') return ' ';
  if (a.kind === 'mark' && joins(tokens, i - 1) || b.kind === 'mark' && joins(tokens, i)) return ' ';
  if (a.text === ',' || a.text === ';') return ' ';
  if (a.text === ':' || b.text === ':' && ternary.has(i)) return ' ';
  if (words(a) && words(b)) return ' ';
  if (b.text === '{') return a.text === '(' || a.text === '[' || a.text === '!' ? '' : ' ';
  if (a.text === '}' && words(b)) return ' ';
  if (b.text === '(' && a.kind === 'word' && /^(?:if|for|while|switch|catch|return|typeof|await|of|in|case)$/.test(a.text)) return ' ';
  if (a.text === ')' && words(b)) return ' ';
  if (a.kind === 'word' && BEFORE_PATTERN.has(a.text) && /^(?:[[!~]|[+-]{1,2})$/.test(b.text)) return ' ';
  if (b.text === '[' && /^(?:const|let|var)$/.test(a.text)) return ' ';
  // Two the code keeps apart, which would read as one mark or one number: `+ +x`, `1 .toFixed()`.
  if (b.spaced && (/^[+-]/.test(b.text) && a.text.endsWith(b.text[0]) || b.text === '.' && /^\d/.test(a.text))) return ' ';
  return '';
}

/** The colons that belong to a `? :` rather than to an object's field or a case. */
function ternaryColons(tokens: readonly Token[]): Set<number> {
  const colons = new Set<number>();
  const asked: number[] = [];
  let depth = 0;
  for (const [i, { text, kind }] of tokens.entries()) {
    if (kind !== 'mark') continue;
    if (OPENS[text]) depth += 1;
    else if (text === ')' || text === ']' || text === '}') depth -= 1;
    else if (text === '?') asked.push(depth);
    else if (text === ':' && asked.at(-1) === depth) { asked.pop(); colons.add(i); }
  }
  return colons;
}

/** The code laid out, a line each; null where it cannot be followed, or where laying it out would change it. */
function lay(code: string): string | null {
  const tokens = read(code)?.tokens;
  if (!tokens) return null;
  const paired = pairs(tokens);
  if (!paired) return null;
  const { closing, inside } = paired;
  const ternary = ternaryColons(tokens);
  const flat = (from: number, to: number) => {
    let text = '';
    for (let i = from; i <= to; i += 1) text += (i === from ? '' : spaceBetween(tokens, i, ternary)) + tokens[i].text;
    return text;
  };
  /** A brace that holds statements: it follows `)`, `=>` or a word such as `try`, or holds a semicolon of its own. */
  const isBlock = (i: number): boolean => {
    const before = tokens[i - 1];
    if (before && (before.text === ')' || before.text === '=>' || /^(?:try|finally|else|do)$/.test(before.text))) return true;
    for (let k = i + 1; k < closing.get(i)!; k += 1) {
      if (closing.has(k)) k = closing.get(k)!;
      else if (tokens[k].text === ';') return true;
    }
    return false;
  };

  const lines: string[] = [];
  /** Blocks in blocks without end would be more white space than code: such code stays as it is. */
  const most = 4 * code.length + 1_024;
  let size = 0;
  let line = '';
  let indent = 0;
  const end = () => {
    const words = line.trim();
    if (words) {
      size += 2 * indent + words.length + 1;
      if (size <= most) lines.push('  '.repeat(Math.max(0, indent)) + words);
    }
    line = '';
  };
  /** Each brace whose insides stand on lines of their own: where it opens and closes, and whether it holds statements. */
  const open: Array<{ from: number; close: number; block: boolean }> = [];
  let parens = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    if (size > most) return null;
    const { text, kind, broke } = tokens[i];
    const holder = open.at(-1);
    if (broke) end();
    if (holder?.close === i) {
      end();
      open.pop();
      indent -= 1;
      line = text;
      const next = tokens[i + 1];
      if (holder.block && next && !(next.kind === 'word' && /^(?:else|catch|finally|while)$/.test(next.text)) && !/^[),;.\]]$/.test(next.text)) end();
      continue;
    }
    line += (line ? spaceBetween(tokens, i, ternary) : '') + text;
    if (kind === 'line-note') { end(); continue; }
    if (kind !== 'mark') continue;
    if (text === '{') {
      const close = closing.get(i)!;
      const block = isBlock(i);
      // A short object the code keeps on one line, and a block with nothing in it, stay on the line.
      const whole = (close === i + 1 || !block && close - i <= SHORT) && !tokens.slice(i + 1, close + 1).some(token => token.broke || token.kind === 'line-note')
        ? flat(i, close) : null;
      if (whole !== null && (close === i + 1 || whole.length <= SHORT)) {
        line += whole.slice(1);
        i = close;
        continue;
      }
      open.push({ from: i, close, block });
      end();
      indent += 1;
    } else if (text === '(') parens += 1;
    else if (text === ')') parens -= 1;
    else if (text === ';' && (parens === 0 || holder && inside[i] === holder.from)) end();
    else if (text === ',' && holder && !holder.block && inside[i] === holder.from) end();
  }
  end();
  const laid = lines.join('\n');
  // Only white space may differ: the same words and marks in the same order, and every line break of the code's own.
  const again = size <= most ? read(laid)?.tokens : undefined;
  return again?.length === tokens.length && again.every(({ text, kind, broke }, i) => text === tokens[i].text && kind === tokens[i].kind && (broke || !tokens[i].broke || i === 0))
    ? laid : null;
}

/** A tool's code as the view shows it. */
export interface CodeLines {
  /** The lines, in order. */
  lines: string[];
  /** Whether the lines were made here, from code whose own were too long to read. */
  laidOut: boolean;
}

function readLines(code: string): CodeLines {
  const text = code.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  const own = text.split('\n');
  const laid = own.some(line => line.length > LONG_LINE) ? lay(text)?.split('\n') : undefined;
  return laid && laid.length > own.filter(line => line.trim()).length ? { lines: laid, laidOut: true } : { lines: own, laidOut: false };
}

/** The code read last: a tool's Code station and the line over it ask for the same one with every render. */
let latest: { code: string; read: CodeLines } | null = null;

/** The code as the view shows it: its lines, and whether they were laid out here. */
export function codeLines(code: string): CodeLines {
  if (latest?.code !== code) latest = { code, read: readLines(code) };
  return latest.read;
}
