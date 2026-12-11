/**
 * Studio's check of a scenario file as the person types: the JSON text
 * read with each part's line (jsonLines.ts), checked against Paracosm's
 * scenario source schema, the same one the server checks a save and a
 * compile with (src/engine/schema/scenario-source.ts), and each problem
 * written in the form's words with its line and that line quoted.
 *
 * The order is the one the problems list shows: a syntax problem first
 * (one row, since nothing else can be checked until the text parses), then
 * the size, then the id, then the rest in the file's order; the list shows
 * at most 50 rows and a count of the rest.
 *
 * @module paracosm/dashboard/studio/creator/scenarioCheck
 */
import { checkScenarioSource, type ScenarioSourceProblem } from '../../../../../engine/schema/scenario-source.js';
import { lineOf, pathKey, readJson, type ReadJson, type ValuePlace } from './jsonLines.js';

/** The most a saved scenario holds, as the server holds it (MEMORY_SCENARIO_MAX_BYTES). */
export const SCENARIO_MAX_BYTES = 256 * 1024;

/** The most problem rows the list shows before it counts the rest. */
export const MAX_PROBLEM_ROWS = 50;

/** One row of the problems list. */
export interface ScenarioProblem {
  /** The field's place in the file, dot-joined; `''` for the syntax and the size. */
  path: string;
  /** The same place as keys and indexes; empty for the syntax and the size. */
  segments: ReadonlyArray<string | number>;
  /** The field's name in the form's words: "Turns". */
  field: string;
  /** The rule it broke in words: "at most 100". */
  rule: string;
  /** The 1-based line it stands on. */
  line: number;
  /** The row's sentence: "Turns (line 32): at most 100". */
  sentence: string;
  /** That line of the JSON, as written. */
  quote: string;
  kind: 'syntax' | 'size' | 'field';
  /** Where the value at fault stands on that line, as 0-based columns, when the file holds it there. */
  mark?: { from: number; to: number };
}

/** What a check of the text answers. */
export interface ScenarioCheck {
  /** The parsed value when the text parses. */
  value?: unknown;
  /** The text as read, with each part's place, when it parses. */
  read?: ReadJson;
  /** The syntax problem's place when it does not. */
  syntax?: { line: number; column: number };
  /** Every problem, in the list's order. */
  problems: ScenarioProblem[];
  /** The text's size in bytes, as UTF-8. */
  bytes: number;
}

/** The form's words for the parts of a scenario, by path; the longest matching prefix names a field. */
const FIELD_NAMES: ReadonlyArray<[RegExp, string]> = [
  [/^id$/, 'Id'],
  [/^labels\.name$/, 'Title'],
  [/^labels\.summary$/, 'One-line summary'],
  [/^labels\.tagline$/, 'Brief'],
  [/^labels\.populationNoun$/, 'People are called'],
  [/^labels\.settlementNoun$/, 'The place is called'],
  [/^labels\.actorNoun$/, 'A leader is called'],
  [/^labels\.timeUnitNoun$/, 'Time is counted in'],
  [/^labels/, 'Names'],
  [/^setup\.defaultTurns$/, 'Turns'],
  [/^setup\.defaultPopulation$/, 'People at the start'],
  [/^setup\.defaultStartTime$/, 'Starts at'],
  [/^setup\.defaultTimePerTurn$/, 'Each turn covers'],
  [/^setup\.defaultSeed$/, 'Seed'],
  [/^setup\.maxEventsPerTurn$/, 'Events a turn, at most'],
  [/^setup/, 'Setup'],
  [/^departments/, 'Departments'],
  [/^world\.metrics/, 'Measures'],
  [/^world/, 'World'],
  [/^metrics/, 'Measures'],
  [/^ui\.headerMetrics/, 'Shown at the top of a run'],
  [/^ui/, 'Display'],
  [/^events/, 'Kinds of event'],
  [/^effects/, 'Effects'],
  [/^presets\.\d+\.(leaders|actors)/, 'Leaders'],
  [/^presets\.\d+\.personnel/, 'Key people'],
  [/^presets/, 'Leaders'],
  [/^knowledge/, 'Knowledge'],
  [/^policies/, 'Policies'],
  [/^theme/, 'Theme'],
  [/^names/, 'Names'],
  [/^dataDrivenHooks/, 'Run-time rules'],
];

/** The form's name for the field at `path`, or the path itself. */
export function fieldNameOf(path: string): string {
  for (const [pattern, name] of FIELD_NAMES) if (pattern.test(path)) return name;
  return path || 'The file';
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

/**
 * A rule about one entry of a list says which entry: "the department has no
 * id" at `departments.1.id` reads "the second department has no id".
 */
function withOrdinal(rule: string, segments: ReadonlyArray<string | number>): string {
  const index = segments.find((part): part is number => typeof part === 'number');
  const match = /^the (department|leader|kind of event|score|person|entry) /.exec(rule);
  if (index === undefined || !match) return rule;
  const ordinal = ORDINALS[index] ?? `number ${index + 1}`;
  return `the ${ordinal} ${rule.slice('the '.length)}`;
}

/**
 * The place of the nearest part of `segments` the text holds: the field
 * itself; for a field the file leaves out, the first line of the part that
 * should hold it ("label": "Engineering" for a department with no id), or
 * that part's own line when it holds nothing.
 */
function placeOf(read: ReadJson, segments: ReadonlyArray<string | number>): ValuePlace {
  const exact = read.places.get(pathKey(segments));
  if (exact) return exact;
  for (let n = segments.length - 1; n >= 0; n -= 1) {
    const parentPath = segments.slice(0, n);
    const parent = read.places.get(pathKey(parentPath));
    if (!parent) continue;
    let first: ValuePlace | undefined;
    for (const child of read.children.get(pathKey(parentPath)) ?? []) {
      const place = read.places.get(pathKey([...parentPath, child]));
      if (place && (!first || place.line < first.line)) first = place;
    }
    return first && first.line > parent.line ? first : parent;
  }
  return { line: 1, column: 1, endLine: 1, start: 0, valueStart: 0, valueLine: 1, valueColumn: 1, end: 0 };
}

/** The size in the list's words: "301 KB". */
export function sizeWords(bytes: number): string {
  const kb = bytes / 1024;
  return `${kb >= 100 ? Math.round(kb) : Math.round(kb * 10) / 10} KB`;
}

/** Checks the text of a scenario file and lists its problems in the list's order. */
export function checkScenarioText(text: string): ScenarioCheck {
  const bytes = new TextEncoder().encode(text).length;
  const read = readJson(text);
  if (!read.ok) {
    const sentence = `Line ${read.line}, column ${read.column}: ${read.message}`;
    return {
      syntax: { line: read.line, column: read.column },
      bytes,
      problems: [{ path: '', segments: [], field: 'Syntax', rule: read.message, line: read.line, sentence, quote: lineOf(text, read.line), kind: 'syntax' }],
    };
  }

  const problems: ScenarioProblem[] = [];
  if (bytes > SCENARIO_MAX_BYTES) {
    problems.push({
      path: '',
      segments: [],
      field: 'Size',
      rule: 'too large to save',
      line: 1,
      sentence: `The file is ${sizeWords(bytes)}; a saved scenario holds ${sizeWords(SCENARIO_MAX_BYTES)} at most. Download keeps it.`,
      quote: lineOf(text, 1),
      kind: 'size',
    });
  }

  // The file's lines, split once: a file with thousands of problems reads each quote at once.
  const lines = text.split('\n');
  const fields = checkScenarioSource(read.value).problems.map((found: ScenarioSourceProblem): ScenarioProblem => {
    const place = placeOf(read, found.segments);
    const field = fieldNameOf(found.path);
    const rule = withOrdinal(found.message, found.segments);
    const quote = (lines[place.line - 1] ?? '').replace(/\r$/, '');
    // The value at fault is marked where the file holds it on the row's own line.
    const exact = read.places.get(pathKey(found.segments));
    const mark = exact && exact.valueLine === place.line
      ? { from: exact.valueColumn - 1, to: exact.endLine === place.line ? exact.valueColumn - 1 + (exact.end - exact.valueStart) : quote.length }
      : undefined;
    return {
      path: found.path,
      segments: found.segments,
      field,
      rule,
      line: place.line,
      sentence: `${field} (line ${place.line}): ${rule}`,
      quote,
      kind: 'field',
      ...(mark && mark.to > mark.from ? { mark } : {}),
    };
  });
  // The id first, then the file's order; problems on one line keep the schema's order.
  const rank = (problem: ScenarioProblem) => (problem.path === 'id' ? 0 : 1);
  fields.sort((a, b) => rank(a) - rank(b) || a.line - b.line);
  problems.push(...fields);
  return { value: read.value, read, problems, bytes };
}

/** "No problems", "1 problem", "2 problems". */
export function problemCount(count: number): string {
  if (count === 0) return 'No problems';
  return count === 1 ? '1 problem' : `${count} problems`;
}

/** A rule as the line under a form's field says it: "At most 100." */
export function fieldSentence(rule: string): string {
  const sentence = rule.charAt(0).toUpperCase() + rule.slice(1);
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}
