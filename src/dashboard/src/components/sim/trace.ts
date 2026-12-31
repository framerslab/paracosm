/**
 * The trace Watch shows beside the colonies: every source a department cited,
 * every tool it forged and every decision a leader made, as lines in the order
 * the run recorded them.
 *
 * Read from the run's own events (`specialist_done`, `forge_attempt` and
 * `decision_made`), so a live run, a saved one and one loaded from a file read
 * the same. An event's id opens with its place in the run's stream, which
 * orders the lines of every leader together.
 *
 * @module paracosm/dashboard/sim/trace
 */
import type { GameState, ProcessedEvent } from '../../hooks/useGameState';
import { traceGlyph, traceOfEvent } from '../forge/forgeTrace';
import { OUTCOME_WORDS } from '../forge/forgeWords';
import { isAiWrittenPassage } from '../shared/authorship';
import { webAddress } from '../shared/webAddress';

/** What the trace says while no line has come. */
export const TRACE_WAITS = 'Sources, forged tools and decisions show here as the departments report.';

/** What a line of the trace is: a source a department's report cited, a tool it forged, or a leader's decision. */
export type TraceKind = 'source' | 'tool' | 'decision';

interface TraceLineBase {
  /**
   * The line's own name, the same each time the run is read, so an address can
   * name it: its kind, its leader's place from 1, its turn and what it is.
   */
  id: string;
  /** Its place in the run's stream: newer lines have higher ones. */
  order: number;
  turn: number;
  /** The leader's place among those on screen, from 0, its place in launch order, and its name. */
  place: number;
  slot: number;
  leader: string;
}

/** A source a leader's departments cited in a turn: once a turn for each leader, whoever cited it. */
export interface SourceLine extends TraceLineBase {
  kind: 'source';
  text: string;
  /** Its address, or '' for a source the run named without one. */
  url: string;
  /** The departments that cited it, in the order their reports came. */
  departments: string[];
  /** Other claims the same address was cited for in the turn. */
  also: string[];
}

/** One forge of a tool, with what the judge made of it. */
export interface ToolLine extends TraceLineBase {
  kind: 'tool';
  name: string;
  description: string;
  department: string;
  approved: boolean;
  confidence: number | null;
  /** How a forge ended that got no verdict: a check refused it, something broke, or the judge gave none. Null on every other, and on a run that does not say. */
  ended: 'refused' | 'failed' | 'notJudged' | null;
  /** Why it did not pass, as the run recorded it. */
  reason: string;
  inputFields: string[];
  outputFields: string[];
  /** The id of the forge_attempt event it was read from, which names its attempt in the tool's record; '' for a run recorded before those. */
  eventId: string;
}

/** A leader's decision for one of the turn's events. */
export interface DecisionLine extends TraceLineBase {
  kind: 'decision';
  decision: string;
  /** The decision is a model's own words. */
  authored: boolean;
  /** Why the leader took it, as the run recorded it; '' for none. */
  rationale: string;
  rationaleAuthored: boolean;
  /** The engine's class for what came of it, such as "risky_success"; '' until the run says. */
  outcome: string;
}

/** One line of the trace, narrowed on `kind`: a cited source, a forged tool or a decision. */
export type TraceLine = SourceLine | ToolLine | DecisionLine;

const textOf = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
const fieldsOf = (value: unknown): string[] => Array.isArray(value) ? value.map(textOf).filter(Boolean) : [];
const orderOf = (event: ProcessedEvent): number => Number.parseInt(event.id, 10) || 0;

/** The words of a claim, without the full stop some reports end it with, for telling two apart. */
const claimKey = (text: string): string => text.replace(/[.\s]+$/, '').toLowerCase();

interface ForgeRecord { name: string; department: string; eventIndex: number; order: number; turn: number; data: Record<string, unknown>; eventId: string }

/** A leader's forges: its forge_attempt events, and for a run recorded before those, each report's new tools. */
function forgesOf(events: readonly ProcessedEvent[]): ForgeRecord[] {
  const forges: ForgeRecord[] = [];
  const streamed = new Set<string>();
  const keyOf = (turn: number, department: string, name: string) => `${turn}|${department}|${name}`;
  for (const event of events) {
    const name = textOf(event.data.name);
    if (event.type !== 'forge_attempt' || typeof event.turn !== 'number' || !name) continue;
    const department = textOf(event.data.department);
    streamed.add(keyOf(event.turn, department, name));
    forges.push({ name, department, eventIndex: Number(event.data.eventIndex ?? 0), order: orderOf(event), turn: event.turn, data: event.data, eventId: event.id });
  }
  for (const event of events) {
    if (event.type !== 'specialist_done' || typeof event.turn !== 'number' || !Array.isArray(event.data.forgedTools)) continue;
    for (const tool of event.data.forgedTools as Array<Record<string, unknown> | null>) {
      const name = textOf(tool?.name);
      const department = textOf(tool?.department) || textOf(event.data.department);
      if (!tool || !name || name === 'unnamed' || tool.isNew !== true || streamed.has(keyOf(event.turn, department, name))) continue;
      streamed.add(keyOf(event.turn, department, name));
      // Forged while the report was written: just before the report's own place in the stream.
      forges.push({ name, department, eventIndex: Number(event.data.eventIndex ?? 0), order: orderOf(event) - 0.5, turn: event.turn, data: tool, eventId: '' });
    }
  }
  return forges;
}

/** The decision each of a leader's events led to: its own event, or the outcome a run recorded it on. */
function decisionsOf(state: GameState, leader: string): Array<{ event: ProcessedEvent; decision: string; source: Record<string, unknown>; outcome: string }> {
  const actor = state.actors[leader];
  const outcomes = new Map<string, string>();
  const found = new Map<string, { event: ProcessedEvent; decision: string; source: Record<string, unknown> }>();
  const keyOf = (event: ProcessedEvent) => `${event.turn}|${Number(event.data.eventIndex ?? 0)}`;
  for (const event of actor?.decisionEvents?.values() ?? []) {
    const decision = textOf(event.data.decision);
    if (typeof event.turn === 'number' && decision) found.set(keyOf(event), { event, decision, source: event.data });
  }
  for (const event of actor?.events ?? []) {
    if (event.type !== 'outcome') continue;
    outcomes.set(keyOf(event), textOf(event.data.outcome));
    const decision = textOf(event.data._decision);
    if (typeof event.turn === 'number' && decision && !found.has(keyOf(event))) found.set(keyOf(event), { event, decision, source: event.data });
  }
  return [...found].map(([key, one]) => ({ ...one, outcome: outcomes.get(key) ?? '' }));
}

/** How a forge with no verdict ended, from its event; null where the judge gave one, or the event does not say. */
function endedOf(data: Record<string, unknown>): ToolLine['ended'] {
  const trace = data.approved === false ? traceOfEvent(data) : null;
  const glyph = trace ? traceGlyph(trace) : null;
  return glyph === 'refused' || glyph === 'failed' || glyph === 'notJudged' ? glyph : null;
}

/**
 * Every line of a run, oldest first: turn by turn, and within a turn in the
 * order the run recorded them. Two leaders run side by side, so one can be a
 * turn ahead of the other in the stream itself.
 *
 * @param slots Each listed leader's place in launch order, for a run of which
 *   `state` lists some leaders alone; their own order when omitted.
 */
export function traceLines(state: GameState, slots?: readonly number[]): TraceLine[] {
  const lines: TraceLine[] = [];
  state.actorIds.forEach((leader, place) => {
    const events = state.actors[leader]?.events ?? [];
    const slot = slots?.[place] ?? place;
    const base = (kind: TraceKind, turn: number) => `${kind}:${slot + 1}:${turn}`;

    const attempts = new Map<string, number>();
    for (const { name, department, eventIndex, order, turn, data, eventId } of forgesOf(events).sort((a, b) => a.order - b.order)) {
      const same = `${turn}|${eventIndex}|${department}|${name}`;
      const attempt = (attempts.get(same) ?? 0) + 1;
      attempts.set(same, attempt);
      lines.push({
        kind: 'tool', id: `${base('tool', turn)}:${eventIndex}:${department}:${name}${attempt > 1 ? `:${attempt}` : ''}`,
        order, turn, place, slot, leader, name, department,
        description: textOf(data.description),
        approved: data.approved !== false,
        confidence: typeof data.confidence === 'number' && Number.isFinite(data.confidence) ? data.confidence : null,
        ended: endedOf(data),
        reason: textOf(data.errorReason),
        inputFields: fieldsOf(data.inputFields), outputFields: fieldsOf(data.outputFields), eventId,
      });
    }

    const cited = new Map<string, SourceLine>();
    const citedIn = new Map<number, number>();
    for (const event of events) {
      if (event.type !== 'specialist_done' || typeof event.turn !== 'number' || !Array.isArray(event.data.citationList)) continue;
      const department = textOf(event.data.department);
      (event.data.citationList as Array<{ text?: unknown; url?: unknown } | null>).forEach((citation, index) => {
        // An address that is no web address is kept as words: the line names it and links nowhere.
        const url = webAddress(citation?.url);
        const text = textOf(citation?.text) || url;
        // A brief the run was built from is cited as "Seed document" with no address: it is no source to open.
        if (!text || !url && text === 'Seed document') return;
        const key = `${event.turn}|${url || claimKey(text)}`;
        const known = cited.get(key);
        if (known) {
          if (department && !known.departments.includes(department)) known.departments.push(department);
          if (claimKey(text) !== claimKey(known.text) && !known.also.some(claim => claimKey(claim) === claimKey(text))) known.also.push(text);
          return;
        }
        const turn = event.turn!;
        const nth = (citedIn.get(turn) ?? 0) + 1;
        citedIn.set(turn, nth);
        const line: SourceLine = {
          kind: 'source', id: `${base('source', turn)}:${nth}`,
          // A report's sources stand together, in the order it cited them, after the report's own place.
          order: orderOf(event) + (index + 1) / 1000, turn, place, slot, leader,
          text, url, departments: department ? [department] : [], also: [],
        };
        cited.set(key, line);
        lines.push(line);
      });
    }

    for (const { event, decision, source, outcome } of decisionsOf(state, leader)) {
      const rationale = textOf(source.rationale) || textOf(source._rationale);
      lines.push({
        kind: 'decision', id: `${base('decision', event.turn!)}:${Number(event.data.eventIndex ?? 0)}`,
        order: orderOf(event), turn: event.turn!, place, slot, leader, decision,
        authored: isAiWrittenPassage(source, 'decision', decision),
        rationale, rationaleAuthored: isAiWrittenPassage(source, 'rationale', rationale), outcome,
      });
    }
  });
  return lines.sort((a, b) => a.turn - b.turn || a.order - b.order || a.place - b.place);
}

/** The run's totals for the trace's head. */
export function traceTotals(lines: readonly TraceLine[]): { tools: number; rejected: number; sources: number } {
  const sources = new Set<string>();
  let tools = 0;
  let rejected = 0;
  for (const line of lines) {
    if (line.kind === 'tool') {
      tools += 1;
      if (!line.approved) rejected += 1;
    } else if (line.kind === 'source') sources.add(line.url || claimKey(line.text));
  }
  return { tools, rejected, sources: sources.size };
}

/**
 * The share of a turn's hold its lines come in over: the first stands after a
 * beat, and the last leaves a beat to read it before the next turn.
 */
const FIRST_AT = 0.06;
const LAST_AT = 0.8;

/**
 * When line `index` of `count` comes, in milliseconds from the turn's start,
 * with the turn held `holdMs`: one after another, evenly through the hold.
 */
export function arrivalAt(index: number, count: number, holdMs: number): number {
  return Math.round(holdMs * (count <= 1 ? FIRST_AT : FIRST_AT + (LAST_AT - FIRST_AT) * index / (count - 1)));
}

/** How many of a turn's `count` lines have come `elapsed` milliseconds into a hold of `holdMs`. */
export function arrivedBy(elapsed: number, count: number, holdMs: number): number {
  let arrived = 0;
  while (arrived < count && arrivalAt(arrived, count, holdMs) <= elapsed) arrived += 1;
  return arrived;
}

/** The most lines of a turn the strip shows on a phone, where each line takes the last one's place. */
export const STRIP_LINES = 3;

/**
 * The lines of a turn the strip has still to show, in the order the run
 * recorded them, given the ones it has shown (`shown`). Decisions and forged
 * tools come first, with a place kept for one tool; sources take what is left.
 */
export function stripPicks(lines: readonly TraceLine[], shown: readonly string[] = []): TraceLine[] {
  const room = Math.max(0, STRIP_LINES - shown.length);
  const of = (kind: TraceKind) => lines.filter(line => line.kind === kind && !shown.includes(line.id));
  const keptForTool = of('tool').length > 0 && !lines.some(line => line.kind === 'tool' && shown.includes(line.id)) ? 1 : 0;
  const decisions = of('decision').slice(0, Math.max(0, room - keptForTool));
  const tools = of('tool').slice(0, room - decisions.length);
  const picked = new Set<TraceLine>([...decisions, ...tools, ...of('source').slice(0, room - decisions.length - tools.length)]);
  return lines.filter(line => picked.has(line));
}

/** A department as the page names it: "food-systems" reads "Food systems". */
export function departmentName(id: string): string {
  const words = id.replace(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'No department';
}

/** An address as a line prints it: its host without "www.", and a DOI's own number after it. */
export function sourceHost(url: string): string {
  try {
    const { hostname, pathname } = new URL(url);
    const host = hostname.replace(/^www\./, '');
    return host === 'doi.org' ? `${host}${decodeURIComponent(pathname)}` : host;
  } catch {
    return url;
  }
}

/** What became of a tool, in the words a line and a card share; a forge with no verdict has no score. */
export function verdictWords(tool: Pick<ToolLine, 'approved' | 'confidence' | 'ended'>): string {
  if (tool.ended) return OUTCOME_WORDS[tool.ended];
  return `${tool.approved ? 'Judge approved' : 'Rejected'}${tool.confidence === null ? '' : ` ${tool.confidence.toFixed(2)}`}`;
}

/** A line as a screen reader hears it arrive: once, in words. */
export function spokenLine(line: TraceLine): string {
  switch (line.kind) {
    case 'tool':
      return `Tool, ${line.leader}, ${departmentName(line.department)}: ${line.name}. ${verdictWords(line)}.`;
    case 'source':
      return `Source, ${line.leader}, ${line.departments.map(departmentName).join(' and ') || 'no department'}: ${line.text}`;
    case 'decision':
      return `Decision, ${line.leader}: ${line.decision}`;
  }
}
