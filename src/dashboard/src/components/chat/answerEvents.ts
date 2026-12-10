/**
 * The events an answer drew on, as the Chat tab reads them from a `/chat`
 * answer: the records the model was given for the question (`sources`),
 * each marked named or not, and the words the screen says about them.
 *
 * Design: docs/design/chat-redesign-2026-12-06, FEATURES.md feature 7.
 */
import { firstName, type ChatPerson } from './chatRun';

/** One record the model was given for an answer. */
export interface AnswerSource {
  /** The record's id among the person's records: `t2-crisis-1`. */
  id: string;
  turn: number;
  year: number;
  /** `reaction` for the person's own words; any other kind is the colony's record. */
  kind: string;
  title: string;
  words: string;
  /** Whether the model named the record as one its answer rests on. */
  named: boolean;
}

/** One turn an answer drew on, with the records of that turn the model named. */
export interface AnswerEvent {
  turn: number;
  year: number;
  title: string;
  records: AnswerSource[];
}

/** Reads `sources` out of a `/chat` answer; null where the answer carries none, as from an older server. */
export function readSources(value: unknown): AnswerSource[] | null {
  if (!Array.isArray(value)) return null;
  const sources: AnswerSource[] = [];
  for (const entry of value as Array<Partial<AnswerSource> | null>) {
    if (typeof entry?.id !== 'string' || typeof entry.turn !== 'number') continue;
    sources.push({
      id: entry.id,
      turn: entry.turn,
      year: typeof entry.year === 'number' ? entry.year : 0,
      kind: typeof entry.kind === 'string' ? entry.kind : '',
      title: typeof entry.title === 'string' ? entry.title : '',
      words: typeof entry.words === 'string' ? entry.words : '',
      named: entry.named === true,
    });
  }
  return sources;
}

/** Records grouped into the turns they belong to, in turn order. */
export function eventsOf(records: readonly AnswerSource[]): AnswerEvent[] {
  const byTurn = new Map<number, AnswerEvent>();
  for (const record of records) {
    const held = byTurn.get(record.turn);
    if (held) held.records.push(record);
    else byTurn.set(record.turn, { turn: record.turn, year: record.year, title: record.title, records: [record] });
  }
  return [...byTurn.values()].sort((a, b) => a.turn - b.turn);
}

/**
 * The person's own words an answer drew on at one of its turns, each as the
 * record the answer named holds them: a turn can hold two reactions of one
 * person, and the one named is the one shown. A record that came without
 * its words takes the person's quote at that turn (`quoteAtTurn`).
 */
export function ownWordsAt(event: AnswerEvent, quoteAtTurn = ''): string[] {
  return event.records
    .filter(record => record.kind === 'reaction')
    .map(record => record.words || quoteAtTurn)
    .filter(Boolean);
}

/** The first key under an answer: "Drew on 2 events", "Drew on 1 event", or, where the model named none, "Drew on no event of this run". */
export function drewOn(events: number): string {
  if (events === 0) return 'Drew on no event of this run';
  return events === 1 ? 'Drew on 1 event' : `Drew on ${events} events`;
}

/** The key that opens the records of an answer that named none: "5 records it was given". */
export function recordsGiven(count: number): string {
  return count === 1 ? '1 record it was given' : `${count} records it was given`;
}

/** The fold over the records the model was given and did not name: "3 more it was given". */
export function moreGiven(count: number): string {
  return `${count} more it was given`;
}

/** The line the opened events end on: how many records the model was given, how many it named, and how to check them. */
export function givenLine(person: ChatPerson, given: number, named: number): string {
  const records = `${given} of ${firstName(person.name)}'s records`;
  return named === 0
    ? `The model was given ${records} for this question and named none of them.`
    : `The model was given ${records} for this question and named ${named} of them. Open a turn on Watch to check the answer against it.`;
}

/**
 * The quiet line under an answer's keys: the model the server names, how
 * long the answer took, the tokens it used and, where the answer was
 * written on the visitor's own key, what it cost.
 */
export function answeredBy(model: string | undefined, seconds: number | undefined, tokens: number | undefined, cost?: number): string {
  const parts = [
    model ? `Answered by ${model}` : 'Answered',
    seconds !== undefined ? `in ${seconds.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s` : '',
  ].filter(Boolean).join(' ');
  const figures = [
    parts,
    tokens ? `${tokens.toLocaleString('en-US')} tokens` : '',
    cost ? `${cost < 0.001 ? 'under $0.001' : `$${cost.toFixed(3)}`} on your key` : '',
  ].filter(Boolean).join(', ');
  return `${figures}.`;
}

/** What stands under an answer that arrived without the records it drew on. */
export const EVENTS_UNREAD = "This answer's events could not be read.";

/** The label over what an answer drew from the colony's own record of a turn, as against the person's words at it. */
export const FROM_COLONY_RECORD = "From the colony's record of this turn";
/** The label over a department's report an answer named: the turn's own line does not show it. */
export const DEPARTMENT_REPORT = "A department's report that turn";

/**
 * The departments' reports among the records an answer named, by turn. A
 * turn's line says what the leader decided and how the turn ended; a report
 * the model named stands under it in its own words, so what is shown is
 * what was named.
 */
export function reportsNamed(sources: readonly AnswerSource[]): Map<number, string[]> {
  const byTurn = new Map<number, string[]>();
  for (const source of sources) {
    if (!source.named || source.kind !== 'department' || !source.words) continue;
    byTurn.set(source.turn, [...(byTurn.get(source.turn) ?? []), source.words]);
  }
  return byTurn;
}

/** The first line of a copied answer: it says the answer is a simulated person's, and whose. */
export function copyHead(person: ChatPerson, leader: string, scenario: string): string {
  return `A simulated person's answer, from Paracosm: ${person.name} under ${leader}${scenario ? `, ${scenario}` : ''}.`;
}

/**
 * An answer as Copy answer puts it on the clipboard: the line that says it
 * is a simulated person's answer, the question, the answer, and the events
 * it drew on with their turns. An answer whose events did not arrive says
 * that, never that it drew on none.
 *
 * @param events The events the answer drew on; null where they could not be read.
 */
export function copyText(
  head: string,
  question: string,
  answer: string,
  events: readonly AnswerEvent[] | null,
): string {
  const drew = events === null
    ? [EVENTS_UNREAD]
    : events.length === 0
      ? [drewOn(0) + '.']
      : [`${drewOn(events.length)}:`, ...events.map(event => `- Turn ${event.turn}, ${event.year}: ${event.title}`)];
  return [head, '', `Question: ${question}`, '', answer, '', ...drew].join('\n');
}
