/**
 * Implementation of `paracosm twin`: check twin records, draw trait profiles
 * and score answers. Every part of it runs without a model and sends
 * nothing.
 *
 * @module paracosm/cli/twin
 */

import { readFileSync, writeFileSync } from 'node:fs';
import {
  ConversationTwinSchema, DEFAULT_GRID_24, IPIP_HEXACO_NORM_2007, MINI_IPIP_NORM_2011,
  instruments, sampleTwinProfiles, scoreInventory, scoreQuestionnaire,
  type ItemResponse, type TraitGrid,
} from '../engine/conversation-twin/index.js';

/** The grids `--grid` names. */
const GRIDS: Readonly<Record<string, TraitGrid>> = { [DEFAULT_GRID_24.id]: DEFAULT_GRID_24 };

/** What `--instrument` names, and how each scores a list of answers. */
const SCORERS: Readonly<Record<string, (answers: ItemResponse[]) => unknown>> = {
  'ipip-hexaco-240': (answers) => scoreInventory(answers, instruments.ipipHexaco240, IPIP_HEXACO_NORM_2007),
  'mini-ipip-20': (answers) => scoreInventory(answers, instruments.miniIpip20, MINI_IPIP_NORM_2011),
  'session-v1': (answers) => scoreQuestionnaire(answers, instruments.sessionQuestionnaireV1),
  'end-v1': (answers) => scoreQuestionnaire(answers, instruments.endQuestionnaireV1),
};

/** A fault of the command line or of a file, told in one line without a stack. */
class TwinCommandError extends Error {}

/** The words of a command line: its flags by name, each with the word after it, and the rest. */
function readArgs(argv: readonly string[], flags: readonly string[]): { flags: Map<string, string>; rest: string[] } {
  const read = { flags: new Map<string, string>(), rest: [] as string[] };
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i];
    if (!word.startsWith('--')) {
      read.rest.push(word);
      continue;
    }
    if (!flags.includes(word)) throw new TwinCommandError(`unknown option ${word}`);
    const value = argv[++i];
    if (value === undefined) throw new TwinCommandError(`${word} needs a value`);
    read.flags.set(word, value);
  }
  return read;
}

/** A flag that must be there. */
function needed(flags: ReadonlyMap<string, string>, name: string): string {
  const value = flags.get(name);
  if (value === undefined) throw new TwinCommandError(`${name} is required`);
  return value;
}

/** The entry of a table a flag names. */
function named<T>(table: Readonly<Record<string, T>>, flag: string, name: string): T {
  if (!Object.hasOwn(table, name)) throw new TwinCommandError(`${flag} must be one of ${Object.keys(table).join(', ')}, not ${name}`);
  return table[name];
}

/** A file's JSON. */
function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf-8'));
  } catch (error) {
    throw new TwinCommandError(`cannot read ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** `twin check <file>`: one record or a list of them. Names each fault by the record and the field's path. */
function check(argv: readonly string[]): number {
  const { rest: [path, ...more] } = readArgs(argv, []);
  if (path === undefined || more.length > 0) throw new TwinCommandError('check takes one file');
  const read = readJson(path);
  const records: unknown[] = Array.isArray(read) ? read : [read];
  if (records.length === 0) throw new TwinCommandError(`${path} holds no twin`);
  const faults = records.flatMap((record, index) => {
    const checked = ConversationTwinSchema.safeParse(record);
    if (checked.success) return [];
    const where = Array.isArray(read) ? `[${index}] ` : '';
    return checked.error.issues.map((issue) => `${where}${issue.path.join('.') || 'the record'}: ${issue.message}`);
  });
  if (faults.length > 0) {
    process.stderr.write(`${path}\n${faults.map((fault) => `  ${fault}\n`).join('')}`);
    return 1;
  }
  process.stdout.write(`${path}: ${records.length === 1 ? '1 twin, valid' : `${records.length} twins, all valid`}\n`);
  return 0;
}

/** `twin sample`: trait draws as JSON, the same bytes for the same seed. */
function sample(argv: readonly string[]): number {
  const { flags, rest } = readArgs(argv, ['--n', '--seed', '--grid', '--out']);
  if (rest.length > 0) throw new TwinCommandError(`sample takes no ${rest[0]}`);
  const n = Number(needed(flags, '--n'));
  if (!Number.isInteger(n) || n < 1) throw new TwinCommandError(`--n must be a whole number above 0, not ${flags.get('--n')}`);
  const seed = needed(flags, '--seed');
  const grid = named(GRIDS, '--grid', flags.get('--grid') ?? DEFAULT_GRID_24.id);
  const text = `${JSON.stringify(sampleTwinProfiles({ n, grid, norm: IPIP_HEXACO_NORM_2007, seed }), null, 2)}\n`;
  const out = flags.get('--out');
  if (out === undefined) {
    process.stdout.write(text);
  } else {
    try {
      writeFileSync(out, text);
    } catch (error) {
      throw new TwinCommandError(`cannot write ${out}: ${error instanceof Error ? error.message : String(error)}`);
    }
    process.stdout.write(`${out}: ${n} trait ${n === 1 ? 'draw' : 'draws'}\n`);
  }
  return 0;
}

/** `twin score`: the scores of a file of answers as JSON. */
function score(argv: readonly string[]): number {
  const { flags, rest } = readArgs(argv, ['--instrument', '--answers']);
  if (rest.length > 0) throw new TwinCommandError(`score takes no ${rest[0]}`);
  const scorer = named(SCORERS, '--instrument', needed(flags, '--instrument'));
  const path = needed(flags, '--answers');
  const answers = readJson(path);
  if (!Array.isArray(answers) || !answers.every((answer) => typeof answer?.id === 'string')) {
    throw new TwinCommandError(`${path} must hold a list of answers, each { "id": ..., "value": ... }`);
  }
  let scores: unknown;
  try {
    scores = scorer(answers as ItemResponse[]);
  } catch (error) {
    throw new TwinCommandError(error instanceof Error ? error.message : String(error));
  }
  process.stdout.write(`${JSON.stringify(scores, null, 2)}\n`);
  return 0;
}

const SUBCOMMANDS: Readonly<Record<string, (argv: readonly string[]) => number>> = { check, sample, score };

/**
 * Run `paracosm twin <check|sample|score>`. Returns the process exit code:
 * 0, or 1 for a refused record, a wrong option or a file that cannot be read.
 */
export function runTwin(argv: readonly string[]): number {
  const [name = '', ...rest] = argv;
  try {
    return named(SUBCOMMANDS, 'twin', name === '' ? '(nothing)' : name)(rest);
  } catch (error) {
    if (!(error instanceof TwinCommandError)) throw error;
    process.stderr.write(`paracosm twin: ${error.message}\nRun \`paracosm help twin\` for usage.\n`);
    return 1;
  }
}
