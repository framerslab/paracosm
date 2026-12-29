/**
 * What the Event Log says: each event in words a person reads ("Risky
 * choice, it worked." for `risky_success`), and the log's own counts.
 *
 * A line that a model wrote (a turn's title, a report, a decision) stands as
 * the model wrote it and is told apart (`authored`), so the page marks it.
 * Every other line is Paracosm's own, read from the event's data. DOM-free,
 * so it runs under node:test.
 *
 * @module paracosm/dashboard/log/eventLogWords
 */
import type { SimEvent } from '../../hooks/useSSE';
import { traceGlyph, traceOfEvent } from '../forge/forgeTrace';
import { isAiWrittenPassage } from '../shared/authorship';
import { outcomeSaid } from '../shared/outcomeWords';
import { departmentName } from '../sim/trace';

/** What happened, as a row says it. */
export interface EventWords {
  /** Paracosm's words before a model's own: "Engineering: " before a report. '' for none. */
  lead: string;
  text: string;
  /** Whether `text` is a model's own words. */
  authored: boolean;
}

/** The title a turn opens with until its event is written. */
const PENDING_TITLE = 'Director generating...';

type Data = Record<string, unknown>;

/** A value as one line of words; '' for anything but words. */
const line = (value: unknown): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const figure = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const number = (value: number): string => value.toLocaleString('en-US');
const counted = (value: number, one: string, many: string): string => `${number(value)} ${value === 1 ? one : many}`;
/** An id such as `client_disconnected` in plain words. */
const plain = (id: string): string => id.replace(/[_-]+/g, ' ').trim();

const own = (text: string): EventWords => ({ lead: '', text, authored: false });
const listed = (data: Data, field: string): boolean => Array.isArray(data.aiWrittenFields) && data.aiWrittenFields.includes(field);

/** The people and the morale a turn ended with: "population 30, morale 98%"; '' where the event holds neither. */
function figuresOf(population: unknown, morale: unknown): string {
  const people = figure(population);
  const mood = figure(morale);
  return [
    people === null ? '' : `population ${number(people)}`,
    mood === null ? '' : `morale ${Math.round(mood * 100)}%`,
  ].filter(Boolean).join(', ');
}

function statusWords(data: Data): EventWords {
  const names = listOf(data.actors).map(actor => line((actor as Data | null)?.name));
  switch (data.phase) {
    case 'starting': {
      const turns = figure(data.maxTurns);
      return own(turns === null ? 'The run is starting.' : `The run is starting: ${counted(turns, 'turn', 'turns')}.`);
    }
    case 'parallel':
      if (names.length > 2) return own(`${number(names.length)} leaders start.`);
      return own(names.length === 0 ? 'The leaders start.' : `${names.filter(Boolean).join(' and ')} ${names.length === 1 ? 'starts' : 'start'}.`);
    case 'fork-running': {
      const leader = line((data.leader as Data | null)?.name);
      const turn = figure(data.atTurn);
      return own(`A fork${turn === null ? '' : ` from turn ${turn}`}${leader ? `, led by ${leader}` : ''}.`);
    }
    case 'turn-opening': {
      const opening = data.opening as Data | null;
      const leader = line(data.leader) || 'A leader';
      const title = line(opening?.title);
      if (!opening) return own(`${leader}’s first turn was taken back.`);
      if (!title) return own(`${leader} opens the first turn.`);
      return { lead: `${leader} opens the first turn: `, text: title, authored: listed(opening, 'title') };
    }
    default: {
      const phase = plain(line(data.phase));
      return own(phase ? `Status: ${phase}.` : 'Status.');
    }
  }
}

function saveWords(data: Data): EventWords {
  const reason = plain(line(data.reason));
  switch (data.status) {
    case 'saved': return own('The run was saved.');
    case 'titled': return own(line(data.title) ? `The saved run is titled "${line(data.title)}".` : 'The saved run was titled.');
    case 'skipped': return own(`The run was not saved${reason ? `: ${reason}` : ''}.`);
    default: return own(`The run could not be saved${line(data.error) ? `: ${line(data.error)}` : ''}.`);
  }
}

/** A department's report without the log line's own start, `engineering report: `, which newer runs write before it. */
function reportOf(data: Data): string {
  const whole = line(data.reportSummary);
  if (whole) return whole;
  const summary = line(data.summary);
  const start = `${line(data.department)} report: `;
  return summary.startsWith(start) ? summary.slice(start.length) : summary;
}

/** How a forge ended, as far as its event says: a run saved before traces tells a passed tool from the rest alone. */
function forgeEnd(data: Data): string {
  if (data.approved === true) return ' The judge approved it.';
  if (data.approved !== false) return '';
  const trace = traceOfEvent(data);
  switch (trace ? traceGlyph(trace) : null) {
    case 'rejected': return ' The judge rejected it.';
    case 'notJudged': return ' The judge gave no verdict.';
    case 'refused': return ' It was refused.';
    case 'failed': return ' It failed.';
    default: return ' It did not pass.';
  }
}

/** What one event of a run says in the log. */
export function eventWords(event: SimEvent): EventWords {
  const data: Data = event.data ?? {};
  const department = line(data.department);
  const who = department ? departmentName(department) : '';
  const title = line(data.title);
  // A file can hold a kind this page does not know, or the run's first frame.
  switch (event.type as string) {
    case 'status': return statusWords(data);
    case 'sim_saved': return saveWords(data);
    case 'active_scenario': return own(`The scenario: ${line(data.name) || line(data.id) || 'not named'}.`);
    case 'promotion': {
      const named = `${line(data.role) || 'A department head'} named.`;
      return own(who ? `${who}: ${named}` : named);
    }
    case 'turn_start':
      if (title === PENDING_TITLE) return own('The director is writing the turn’s event.');
      return title ? { lead: '', text: title, authored: listed(data, 'title') } : own('The turn starts.');
    case 'event_start':
      return title ? { lead: '', text: title, authored: listed(data, 'title') } : own('An event starts.');
    case 'specialist_start':
      return own(who ? `${who}: report started.` : 'A report was started.');
    case 'specialist_done': {
      const report = reportOf(data);
      const lead = who ? `${who}: ` : '';
      return report
        ? { lead, text: report, authored: isAiWrittenPassage(data, 'summary', report) }
        : own(`${lead}report done.`);
    }
    case 'forge_attempt': {
      const forged = `${who ? `${who} forged` : 'Forged'} ${line(data.name) || 'a tool'}.`;
      return own(forged + forgeEnd(data));
    }
    case 'decision_pending': return own(event.leader ? `${event.leader} is deciding.` : 'A decision is due.');
    case 'decision_made': {
      const decision = line(data.decision);
      return decision
        ? { lead: '', text: decision, authored: isAiWrittenPassage(data, 'decision', decision) }
        : own('A decision was made.');
    }
    case 'outcome': return own(outcomeSaid(line(data.outcome)) || 'The outcome is in.');
    case 'personality_drift': {
      const people = data.agents && typeof data.agents === 'object' ? Object.keys(data.agents).length : 0;
      return own(`Trait scores of ${people > 0 ? `${counted(people, 'person', 'people')} and the leader` : 'the leader'}.`);
    }
    case 'agent_reactions': {
      const reacted = figure(data.totalReactions) ?? listOf(data.reactions).length;
      return own(reacted === 0 ? 'Nobody reacted.' : `${counted(reacted, 'person', 'people')} reacted.`);
    }
    case 'bulletin': {
      const posts = listOf(data.posts).length;
      return own(posts === 0 ? 'No posts on the bulletin.' : `${counted(posts, 'post', 'posts')} on the bulletin.`);
    }
    case 'turn_done': {
      if (line(data.error)) return own(`The turn ended with an error: ${line(data.error)}`);
      const metrics = data.metrics as Data | undefined;
      const figures = figuresOf(metrics?.population, metrics?.morale);
      return own(figures ? `The turn is over: ${figures}.` : 'The turn is over.');
    }
    case 'systems_snapshot': {
      const figures = figuresOf(data.population, data.morale);
      return own(figures ? `Snapshot: ${figures}.` : 'Snapshot.');
    }
    case 'provider_error': return own(`The model provider returned an error${line(data.message) ? `: ${line(data.message)}` : '.'}`);
    case 'validation_fallback': {
      const schema = line(data.schemaName) || 'A reply';
      return own(data.salvaged === true
        ? `${schema}: kept without the parts that did not fit its form.`
        : `${schema}: the reply did not fit its form, so an empty one stands in.`);
    }
    case 'sim_aborted': {
      const reason = plain(line(data.reason));
      return own(`The run stopped${reason ? `: ${reason}` : ''}.`);
    }
    default: {
      const said = title || line(data.summary) || line(data.name);
      return said ? { lead: '', text: said, authored: Boolean(title) && listed(data, 'title') } : own(`${plain(String(event.type))}.`);
    }
  }
}

/** The turn an event belongs to, as its row writes it; '' for an event outside the turns. */
export function eventTurn(event: SimEvent): string {
  const turn = event.data?.turn;
  return turn === null || turn === undefined ? '' : String(turn);
}

/**
 * Whether an event's data holds words a model wrote, which marks the open
 * data. A record that lists its model-written fields answers from the list.
 * One saved before runs kept the list answers from what the other views mark:
 * a decision or a report unless the runner wrote it, a forged tool's
 * description, and what people said.
 */
export function holdsModelWords(event: SimEvent): boolean {
  const data: Data = event.data ?? {};
  if (Array.isArray(data.aiWrittenFields)) return data.aiWrittenFields.length > 0;
  switch (event.type) {
    case 'decision_made': return isAiWrittenPassage(data, 'decision', data.decision);
    case 'specialist_done': return isAiWrittenPassage(data, 'summary', data.summary);
    case 'forge_attempt': return line(data.description) !== '';
    case 'agent_reactions': return listOf(data.reactions).some(reaction => line((reaction as Data | null)?.quote) !== '');
    case 'bulletin': return listOf(data.posts).some(post => line((post as Data | null)?.post) !== '');
    default: return false;
  }
}

/** The log's count: "221 events", or "12 of 221 events" while a filter is set. */
export function countWords(shown: number, total: number, filtered: boolean): string {
  const all = counted(total, 'event', 'events');
  return filtered ? `${number(shown)} of ${all}` : all;
}

/** The Kinds key: "All 15 kinds" with none ticked, else how many are: "3 kinds". */
export function kindsWords(total: number, ticked: number): string {
  if (ticked > 0) return counted(ticked, 'kind', 'kinds');
  return total === 1 ? 'All kinds' : `All ${number(total)} kinds`;
}

/** The most new events a second that a screen reader hears one by one. */
export const SPOKEN_EACH = 10;

/** What a screen reader hears of the events a second brought: each one's line, or past ten how many came. */
export function newEventsSaid(events: readonly SimEvent[]): string {
  if (events.length > SPOKEN_EACH) return counted(events.length, 'new event', 'new events');
  return events.map(event => {
    const { lead, text } = eventWords(event);
    const turn = eventTurn(event);
    return `${[turn ? `Turn ${turn}` : '', event.leader].filter(Boolean).join(', ')}${turn || event.leader ? ': ' : ''}${lead}${text}`;
  }).join(' ');
}

/** The Event Log's own words. */
export const LOG_WORDS = {
  name: 'Event log',
  find: 'Find in events',
  findName: 'Find in events by kind, leader, department, title or summary',
  clearFind: 'Clear the search',
  kinds: 'Kinds',
  kindsHint: 'With none ticked, every kind shows.',
  leader: 'Leader',
  allLeaders: 'All leaders',
  turns: 'Turns',
  from: 'From',
  to: 'To',
  clearTurns: 'Clear turn range',
  tool: 'Tool',
  clearTool: 'Clear tool filter',
  filters: 'Filters',
  reset: 'Reset filters',
  close: 'Close',
  latest: 'Go to latest',
  copy: 'Copy',
  copied: 'Copied',
  copyFailed: 'Could not copy. Select the text and copy it.',
  noData: 'This event carries no data.',
  none: 'No events yet. Start a run and each one lists here as it happens.',
  noMatch: 'No event matches.',
  missing: 'This saved run could not be found. Check the replay link, or start a new run.',
  offline: 'You are offline. New events show when you are back online.',
  loading: 'Loading the run’s events…',
} as const;

/** The columns, in their order. */
export const LOG_COLUMNS = { no: 'No.', turn: 'Turn', leader: 'Leader', what: 'What happened', kind: 'Kind' } as const;
