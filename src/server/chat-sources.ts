/**
 * The records an answer of `POST /chat` drew on.
 *
 * The route picks, for each question, the few records of the person that
 * bear on it, hands them to the model with the question, each under its
 * id, and asks the model to name the ones its answer rests on. The answer
 * goes back with those records as `sources`, each marked named or not. A
 * record the route did not give the model is never listed, whatever id the
 * model writes, so the list holds only what the server can stand behind.
 *
 * @module paracosm/server/chat-sources
 */
import type { ColonistMemoryEntry } from '../runtime/agents/chat-agents.js';

/** The most records the model is given for one question. */
export const RECORDS_PER_QUESTION = 5;

/** One record the model was given for an answer, as the answer carries it. */
export interface ChatSource {
  /** The record's id among the person's records: `t2-crisis-1`. */
  id: string;
  turn: number;
  /** The turn's time as the run counts it: a year in most scenarios. */
  year: number;
  /** What the record is: the person's own `reaction`, or the colony's `crisis`, `department`, `decision` or `outcome`. */
  kind: ColonistMemoryEntry['type'];
  /** The title of the turn's event, or '' where the run holds none. */
  title: string;
  /** The record's own words. */
  words: string;
  /** Whether the model named the record as one its answer rests on. */
  named: boolean;
}

/** Words too common to tell one record from another. */
const COMMON = new Set([
  'what', 'when', 'where', 'which', 'while', 'with', 'would', 'could', 'should', 'about', 'after', 'before', 'there',
  'their', 'them', 'they', 'this', 'that', 'these', 'those', 'have', 'from', 'your', 'you', 'were', 'was', 'did',
  'does', 'the', 'and', 'for', 'how', 'why', 'who', 'are', 'had', 'has', 'turn', 'year', 'happened', 'think',
]);

/** What a record's kind adds to its score, so a turn's event, decision and own words come before its reports. */
const KIND_WEIGHT: Partial<Record<ColonistMemoryEntry['type'], number>> = { crisis: 2, decision: 1, reaction: 1 };

function wordsOf(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[a-z][a-z'-]{2,}/g)?.filter(word => !COMMON.has(word)) ?? []);
}

/** The turns a question names: "turn 2", "T2", or a time the run counts turns by ("2043"). */
function turnsNamed(question: string, memories: readonly ColonistMemoryEntry[]): Set<number> {
  const named = new Set<number>();
  for (const match of question.matchAll(/\b(?:turn|t)\s*#?(\d{1,3})\b/gi)) named.add(Number(match[1]));
  for (const match of question.matchAll(/\b(\d{3,4})\b/g)) {
    const at = memories.find(memory => memory.time === Number(match[1]));
    if (at) named.add(at.turn);
  }
  return named;
}

/**
 * The records of a person that bear on a question, at most
 * {@link RECORDS_PER_QUESTION}, in the order of their turns.
 *
 * A record scores for the turn the question names, for each word it shares
 * with the question, and for its kind: the turn's event first, then the
 * leader's decision and the person's own words, then the reports; a record
 * that bears on the question by its turn or a word comes before every
 * record that scores by its kind alone. With no word in
 * common and no turn named, the person's latest records stand in, their own
 * words first, so a question such as "How are you?" still rests on
 * something. The choice is by rule, so the same question about the same
 * person is given the same records.
 *
 * @param memories The person's records, from `extractColonistMemories`.
 * @param question The visitor's message.
 * @param limit The most records to give.
 */
export function recordsForQuestion(
  memories: readonly ColonistMemoryEntry[],
  question: string,
  limit = RECORDS_PER_QUESTION,
): ColonistMemoryEntry[] {
  const asked = wordsOf(question);
  const turns = turnsNamed(question, memories);
  const scored = memories.map((memory, index) => {
    const named = turns.has(memory.turn);
    let shared = 0;
    for (const word of wordsOf(memory.text)) if (asked.has(word)) shared += 1;
    // Of a turn's records the event itself comes first, then the leader's
    // decision and the person's own words, then the departments' reports.
    const score = (named ? 6 : 0) + shared * 2 + (KIND_WEIGHT[memory.type] ?? 0);
    return { memory, index, score, bears: named || shared > 0 };
  });
  // A record bears on the question by its turn or by a word, whatever its
  // kind: one report that shares one word is given, not passed over for
  // the latest turns, nor for a turn's event that shares no word with the
  // question and scores by its kind alone.
  const bearing = scored.some(entry => entry.bears);
  const ranked = [...scored].sort((a, b) => (bearing
    ? Number(b.bears) - Number(a.bears) || b.score - a.score || b.memory.turn - a.memory.turn || a.index - b.index
    // Nothing bears on the question: the latest turns, the person's own words first.
    : Number(b.memory.type === 'reaction') - Number(a.memory.type === 'reaction') || b.memory.turn - a.memory.turn || a.index - b.index));
  return ranked.slice(0, Math.max(0, limit)).sort((a, b) => a.index - b.index).map(entry => entry.memory);
}

/**
 * The message the model is sent: the records it may rest its answer on,
 * each under its id, then the visitor's question, then how to name the
 * records it used. With no record to give, the question goes as it was
 * typed.
 *
 * @param question The visitor's message.
 * @param records The records chosen for it.
 */
export function questionWithRecords(question: string, records: readonly ColonistMemoryEntry[]): string {
  if (records.length === 0) return question;
  return [
    'Records of yours that may bear on what you are asked next:',
    ...records.map(record => `[${record.id}] ${record.text}`),
    '',
    `You are asked: ${question}`,
    '',
    'Answer in your own voice, as before. Then, on a last line of its own, write "Drew on:" and the bracketed ids of the records above that your answer rests on, separated by commas, as in "Drew on: [t2-crisis-1], [t2-decision-1]". If it rests on none of them, write "Drew on: none". Write no id that is not listed above.',
  ].join('\n');
}

/** A line that holds ids of records and what joins them, and no other word. */
const IDS_ALONE = /^(?:\s|[[\](),;.*`]|t\d+-[a-z]+-\d+|none\b|and\b)*$/i;

/**
 * Whether a line of a reply is the one that names its records: it begins
 * "Drew on:" and goes on with an id, with "none", or with nothing. A
 * sentence of the answer that begins with the same two words ("Drew on: my
 * years on the water loop") names no record and is left in the answer.
 *
 * @param line One line of the model's reply.
 */
export function namesRecords(line: string): boolean {
  const head = line.match(/^\s*(?:\*\*)?drew on\s*:(?:\*\*)?/i);
  if (!head) return false;
  const rest = line.slice(head[0].length);
  return /\bt\d+-[a-z]+-\d+\b/i.test(rest) || /^\W*(?:none\b|$)/i.test(rest);
}

/**
 * Reads the model's reply: the answer without the line that names its
 * records ("Drew on: ..."), and the ids on that line that are among the
 * records the model was given. An id it was not given is dropped, so no
 * record the server did not hand over is ever listed. A reply with no such
 * line names none. Words the model wrote after that line stay in the
 * answer, and no id is read from them.
 *
 * @param reply The model's reply.
 * @param given The records the model was given for this answer.
 */
export function readNamedRecords(reply: string, given: readonly ColonistMemoryEntry[]): { answer: string; named: string[] } {
  const lines = reply.replace(/\s+$/, '').split('\n');
  let at = -1;
  for (let index = lines.length - 1; index >= 0; index--) {
    if (namesRecords(lines[index])) {
      at = index;
      break;
    }
  }
  if (at === -1) return { answer: reply.trim(), named: [] };
  // A long list of ids can run on to the next lines. Anything else the
  // model wrote after the line is part of its answer, and stays.
  let end = at + 1;
  while (end < lines.length && lines[end].trim() !== '' && IDS_ALONE.test(lines[end])) end += 1;
  const givenIds = new Set(given.map(record => record.id));
  const named: string[] = [];
  for (const match of lines.slice(at, end).join(' ').matchAll(/t\d+-[a-z]+-\d+/gi)) {
    const id = match[0].toLowerCase();
    if (givenIds.has(id) && !named.includes(id)) named.push(id);
  }
  return { answer: [...lines.slice(0, at), ...lines.slice(end)].join('\n').trim(), named };
}

/**
 * How much of a reply still being written may go to the page: all of it
 * up to the line that names the records ("Drew on: ..."), with the blank
 * lines before that line. The line is the route's to read, never the
 * visitor's. The newest line, still being written, is held back from its
 * first letter while it is, or could yet become, that line. A line already
 * whole is that line where {@link namesRecords} says so, whatever the model
 * writes after it (a newline, the rest of a long list of ids, more words):
 * the answer's last event carries what of it is answer.
 *
 * @param soFar The reply as far as the model has written it.
 * @returns The count of leading characters of `soFar` that are answer.
 */
export function answerLengthSoFar(soFar: string): number {
  const lines = soFar.split('\n');
  const newest = lines.length - 1;
  let from = -1;
  for (let index = newest - 1; index >= 0; index--) {
    if (namesRecords(lines[index])) {
      from = index;
      break;
    }
  }
  if (from === -1) {
    const line = lines[newest].replace(/^\s*\*{0,2}\s*/, '').toLowerCase();
    const marker = 'drew on';
    const couldName = line.length <= marker.length
      ? marker.startsWith(line)
      : line.startsWith(marker) && /^\s*(?::|$)/.test(line.slice(marker.length));
    if (!couldName) return soFar.length;
    from = newest;
  }
  return lines.slice(0, from).join('\n').replace(/\s+$/, '').length;
}

/**
 * The records an answer carries back: every record the model was given,
 * in the order of their turns, each with its turn's title and marked named
 * or not.
 *
 * @param given The records the model was given.
 * @param named The ids {@link readNamedRecords} kept.
 * @param titles Each turn's event title, by turn.
 */
export function sourcesOf(
  given: readonly ColonistMemoryEntry[],
  named: readonly string[],
  titles: ReadonlyMap<number, string>,
): ChatSource[] {
  return given.map(record => ({
    id: record.id,
    turn: record.turn,
    year: record.time,
    kind: record.type,
    title: titles.get(record.turn) ?? '',
    words: record.words,
    named: named.includes(record.id),
  }));
}
