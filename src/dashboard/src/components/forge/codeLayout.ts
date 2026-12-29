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
 * cannot follow to its end.
 *
 * @module paracosm/dashboard/forge/codeLayout
 */

/** A line longer than this is too long to read across the code box. */
const LONG_LINE = 160;
/** An object or a list of arguments up to this long stays on one line. */
const SHORT = 88;

type Kind = 'word' | 'mark' | 'text' | 'note' | 'line-note';
interface Token {
  text: string;
  kind: Kind;
  /** The code breaks its line before it. */
  broke: boolean;
}

/** Words after which a slash starts a pattern, never a division. */
const BEFORE_PATTERN = new Set(['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'instanceof']);
/** Words whose brackets hold a condition: a slash after them starts a statement, and so a pattern. */
const CONDITIONAL = new Set(['if', 'while', 'for', 'with']);

/** The end of a template literal that starts at `from`, its `${}` parts read as code; -1 where it has none. */
function templateEnd(code: string, from: number): number {
  for (let at = from + 1; at < code.length; at += 1) {
    if (code[at] === '\\') at += 1;
    else if (code[at] === '`') return at + 1;
    else if (code[at] === '$' && code[at + 1] === '{') {
      let depth = 1;
      for (at += 2; at < code.length && depth > 0; at += 1) {
        const mark = code[at];
        if (mark === '{') depth += 1;
        else if (mark === '}') depth -= 1;
        else if (mark === '`') {
          const inner = templateEnd(code, at);
          if (inner < 0) return -1;
          at = inner - 1;
        } else if (mark === '"' || mark === "'") {
          const inner = stringEnd(code, at);
          if (inner < 0) return -1;
          at = inner - 1;
        }
      }
      at -= 1;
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

/** The code as its words, marks, strings and comments; null where one of them has no end. */
function read(code: string): Token[] | null {
  const tokens: Token[] = [];
  /** The last token that is no comment, and the one before it. */
  let last: Token | undefined;
  let earlier: Token | undefined;
  /** For each open round bracket, whether it holds a condition; and whether the one closed last did. */
  const conditions: boolean[] = [];
  let conditionClosed = false;
  let broke = false;
  let at = 0;
  while (at < code.length) {
    const mark = code[at];
    if (/\s/.test(mark)) { broke ||= mark === '\n' || mark === '\r'; at += 1; continue; }
    let end = at + 1;
    let kind: Kind = 'mark';
    if (mark === '"' || mark === "'") { end = stringEnd(code, at); kind = 'text'; }
    else if (mark === '`') { end = templateEnd(code, at); kind = 'text'; }
    else if (mark === '/' && code[at + 1] === '/') { end = code.indexOf('\n', at); if (end < 0) end = code.length; kind = 'line-note'; }
    else if (mark === '/' && code[at + 1] === '*') { end = code.indexOf('*/', at) + 2; if (end < 2) return null; kind = 'note'; }
    else if (mark === '/') {
      // After a brace a slash divides an object or starts a statement, and which is not known here.
      if (last?.text === '}') return null;
      const counted = (last?.text === '++' || last?.text === '--') && earlier !== undefined && (earlier.kind === 'word' || /^[)\]]$/.test(earlier.text));
      const pattern = !last || last.kind === 'word' && BEFORE_PATTERN.has(last.text)
        || last.kind === 'mark' && !counted && (last.text === ')' ? conditionClosed : last.text !== ']');
      if (pattern) { end = patternEnd(code, at); kind = 'text'; }
    } else if (/[\w$]/.test(mark)) {
      while (/[\w$]/.test(code[end] ?? '')) end += 1;
      // A number's own dot and its exponent's sign belong to it.
      if (/^\d/.test(code.slice(at, end))) while (/[\w.]/.test(code[end] ?? '') || /[+-]/.test(code[end] ?? '') && /[eE]$/.test(code.slice(at, end))) end += 1;
      kind = 'word';
    } else {
      const sign = /^(?:>>>=|\.\.\.|===|!==|\*\*=|<<=|>>=|>>>|&&=|\|\|=|\?\?=|=>|==|!=|<=|>=|&&|\|\||\?\?|\?\.(?!\d)|\+\+|--|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|<<|>>|\*\*)/.exec(code.slice(at, at + 4));
      if (sign) end = at + sign[0].length;
    }
    if (end < 0) return null;
    const token: Token = { text: code.slice(at, end), kind, broke };
    if (token.text === '(' && kind === 'mark') conditions.push(last?.kind === 'word' && CONDITIONAL.has(last.text));
    else if (token.text === ')' && kind === 'mark') conditionClosed = conditions.pop() === true;
    tokens.push(token);
    if (kind !== 'note' && kind !== 'line-note') [earlier, last] = [last, token];
    broke = false;
    at = end;
  }
  return tokens;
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
  const before = tokens[i - 1];
  return before !== undefined && (before.kind === 'text' || before.kind === 'word' && !BEFORE_PATTERN.has(before.text) || /^[)\]}]$/.test(before.text));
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
  if (words(b) && a.kind === 'word' || a.kind === 'word' && (b.text === '[' || b.text === '!' || b.text === '-' || b.text === '+') && BEFORE_PATTERN.has(a.text)) return ' ';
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

function lay(code: string): string | null {
  const tokens = read(code);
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
  let line = '';
  let indent = 0;
  const end = () => {
    if (line.trim()) lines.push('  '.repeat(Math.max(0, indent)) + line.trim());
    line = '';
  };
  /** Each brace whose insides stand on lines of their own: where it opens and closes, and whether it holds statements. */
  const open: Array<{ from: number; close: number; block: boolean }> = [];
  let parens = 0;
  for (let i = 0; i < tokens.length; i += 1) {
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
      const whole = close === i + 1 || !block && close - i <= SHORT && !tokens.slice(i + 1, close + 1).some(token => token.broke || token.kind === 'line-note')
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
  return lines.join('\n');
}

/** The code's words with no white space: what laying it out leaves as it was. */
const bare = (code: string): string => code.replace(/\s+/g, '');

export interface CodeLines { lines: string[]; laidOut: boolean }

function readLines(code: string): CodeLines {
  const own = code.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  if (!own.some(line => line.length > LONG_LINE)) return { lines: own, laidOut: false };
  const laid = lay(code);
  if (laid === null || bare(laid) !== bare(code)) return { lines: own, laidOut: false };
  const lines = laid.split('\n');
  return lines.length > own.filter(line => line.trim()).length ? { lines, laidOut: true } : { lines: own, laidOut: false };
}

/** The code read last: a tool's Code station and the line over it ask for the same one with every render. */
let latest: { code: string; read: CodeLines } | null = null;

/** The code as the view shows it: its lines, and whether they were laid out here. */
export function codeLines(code: string): CodeLines {
  if (latest?.code !== code) latest = { code, read: readLines(code) };
  return latest.read;
}
