/**
 * The Library's rows: one run a row, whether it is a visitor's own run
 * (a run history row, `GET /api/v1/runs?group=run`) or an example run
 * (a saved replay every visitor may open, `GET /sessions/examples`), and
 * the words each cell and each row's name are written in.
 *
 * Days, times, money and counts follow the browser's own locale.
 *
 * @module paracosm/dashboard/library/libraryRows
 */
import type { ExampleRun, RunGroupRow, RunOutcome, RunSortKey, RunSortOrder } from '../../../../server/services/run-groups.js';
import type { StoredSessionMeta } from '../../hooks/useSessions';
import type { LocalHistoryEntry } from '../../hooks/useLocalHistory.helpers';
import { NO_CHANGE, twinArtifactOf, twinNamesOf, twinWords, type TwinNames } from '../digital-twin/keptTwin.js';

/** One leader as a row names them. */
export interface RowLeader {
  name: string;
  /** True when a model wrote the leader's name: it keeps the product's AI-written mark. */
  aiName: boolean;
}

/**
 * Where a row's run is read from: a run record of the visitor's (`own`), a
 * saved replay every visitor may open (`example`), a saved replay of the
 * visitor's that no run record holds (`saved`), or a run this browser
 * keeps and the server does not (`browser`).
 */
export type RowKind = 'own' | 'example' | 'saved' | 'browser';

/** One row of the Library's table. */
export interface LibraryRow {
  /**
   * The run's key in the list and the address: its run key, or `example:`
   * and the saved session's id, `saved:` and the session's id, or
   * `browser:` and the browser entry's id.
   */
  key: string;
  kind: RowKind;
  scenario: string;
  leaders: RowLeader[];
  leaderCount: number;
  turns?: number;
  /** When the run was made (ms since 1970). */
  createdAt: number;
  costUSD?: number;
  outcome: RunOutcome;
  trajectory: number[];
  /** The leader record the run's detail opens on (an own run), or the saved session's id (an example). */
  openId: string;
  /** The saved replay Watch and Reports open, when the server holds one. */
  sessionId?: string;
  durationMs?: number;
  /** An own run's leader records, in the order they finished. */
  runIds?: string[];
  /** The key `/setup` minted for the launch, shared with the saved replay and the browser's copy. */
  launchKey?: string;
  /** A browser-kept run's entry in this browser's ring. */
  entryId?: number;
  /** The run's saved title, when it has one: a row leads with it, so two runs of one scenario read apart. */
  title?: string;
  /** The scenario's id, when the row's store names it (the scenario filter matches by it). */
  scenarioId?: string;
  /**
   * Every leader's name and archetype the browser knows, for the search of
   * a row the browser filters (a saved replay, a run kept in this browser):
   * the row itself names two leaders only.
   */
  searchLeaders?: string[];
  /** Whose colony the result line draws: the winner's for a run of the visitor's, else the first leader's. */
  lineLeader?: string;
  /**
   * What the result line draws, as a metric's id: "population" for every run
   * the engine makes; undefined where it is not known (a forecast recorded
   * before its record kept it).
   */
  trajectoryMetric?: string;
  /**
   * A digital twin's run: its subject and its change, by name (each empty
   * where the run names neither). Its row and its panel say it is a digital
   * twin, and offer what a twin has: Watch, its link, a delete. Absent for a
   * Simulation's run.
   */
  twin?: TwinNames;
  /**
   * A twin whose subject ran both with a change and with none, both runs in
   * this list: which of the two the other one is.
   */
  beside?: 'with' | 'without';
}

/** What a digital twin's row and panel say it is. */
export const DIGITAL_TWIN = 'Digital twin';

/** What the row of each of a twin's two runs says of the other, where a Simulation's run says how it came out. */
const BESIDE: Record<NonNullable<LibraryRow['beside']>, string> = {
  with: 'Beside its run with the change',
  without: 'Beside its run with no change',
};

/** The same in the open run's panel, with where the two show. */
export const BESIDE_NOTE: Record<NonNullable<LibraryRow['beside']>, string> = {
  with: 'This run is beside the one with the change, which is kept too. Watch shows the two together.',
  without: 'The same subject ran with no change as well, and that run is kept too. Watch shows the two together.',
};

/**
 * What a twin adds to its row: its names, and its subject and its change as
 * the row's title. The line a row draws is population by turn, which says
 * nothing of a run about one subject, so a twin's row draws none.
 */
function twinRow(twin: TwinNames): Pick<LibraryRow, 'twin' | 'title' | 'trajectory'> {
  return { twin, title: twinWords(twin) || undefined, trajectory: [] };
}

/** The address key of an example run: `example:` and its saved session's id. */
export function exampleKey(id: string): string {
  return `example:${id}`;
}

/** A scenario's name from its id: the catalog's when known, else the id's words. */
export function scenarioName(id: string, names: ReadonlyMap<string, string>): string {
  const known = names.get(id);
  if (known) return known;
  return id.split(/[-_]+/).filter(Boolean).map(word => word[0]!.toUpperCase() + word.slice(1)).join(' ') || id;
}

/** A visitor's run as a row. */
export function ownRow(run: RunGroupRow, names: ReadonlyMap<string, string>): LibraryRow {
  return {
    key: run.runKey,
    kind: 'own',
    scenarioId: run.scenarioId,
    scenario: scenarioName(run.scenarioId, names),
    leaders: run.leaders.map(leader => ({
      name: leader.name ?? 'Unnamed leader',
      aiName: leader.aiAuthorship?.fields.includes('name') === true,
    })),
    leaderCount: run.leaderCount,
    turns: run.turns,
    createdAt: Date.parse(run.createdAt),
    costUSD: run.costUSD,
    outcome: run.outcome,
    trajectory: run.trajectory,
    // The metric the record keeps; a turn loop's record from before it was kept drew population, which every turn loop records.
    trajectoryMetric: run.trajectoryMetric ?? (run.mode === 'batch-trajectory' || run.mode === 'batch-point' ? undefined : 'population'),
    // The leader whose record the server read the line from, as it names them; an older answer names none, and no name is guessed.
    lineLeader: run.trajectoryLeader,
    openId: run.runIds[0] ?? run.runKey,
    sessionId: run.sessionId,
    durationMs: run.durationMs,
    runIds: run.runIds,
    launchKey: run.launchKey,
  };
}

/** The address key of a saved replay no record holds. */
export function savedKey(id: string): string {
  return `saved:${id}`;
}

/** The address key of a run this browser keeps. */
export function browserKey(id: number): string {
  return `browser:${id}`;
}

/** The leaders a saved session names: its roster from three up, else its pair. */
function sessionLeaders(meta: StoredSessionMeta): string[] {
  if (meta.leaders && meta.leaders.length > 0) return meta.leaders;
  return [meta.leaderA, meta.leaderB].filter((name): name is string => typeof name === 'string' && name.length > 0);
}

/** A saved replay of the visitor's that no run record holds, as a row. */
export function savedRow(meta: StoredSessionMeta, names: ReadonlyMap<string, string>): LibraryRow {
  const leaders = sessionLeaders(meta);
  return {
    key: savedKey(meta.id),
    kind: 'saved',
    ...(meta.scenarioId ? { scenarioId: meta.scenarioId } : {}),
    scenario: meta.scenarioName ?? scenarioName(meta.scenarioId ?? 'run', names),
    leaders: leaders.slice(0, 2).map(name => ({ name, aiName: false })),
    leaderCount: leaders.length,
    searchLeaders: leaders,
    turns: meta.turnCount,
    createdAt: meta.createdAt,
    costUSD: meta.totalCostUSD,
    outcome: meta.outcome ?? { kind: 'none' },
    trajectory: meta.trajectory ?? [],
    trajectoryMetric: 'population',
    lineLeader: leaders[0],
    openId: meta.id,
    sessionId: meta.id,
    durationMs: meta.durationMs,
    ...(meta.launchKey ? { launchKey: meta.launchKey } : {}),
    title: meta.title,
    ...(meta.kind === 'digital-twin' ? twinRow(meta.twin ?? { subject: '', intervention: '' }) : {}),
    // The server names the other run while the visitor's list holds both.
    ...(meta.kind !== 'digital-twin' ? {} : meta.baselineOf !== undefined ? { beside: 'with' as const } : meta.baseline !== undefined ? { beside: 'without' as const } : {}),
  };
}

/**
 * The turn a kept run failed at: the turns done before its first provider
 * error, plus one. The runner writes placeholder turns after the error,
 * which a count of every turn would take for turns run.
 */
function failedTurn(entry: LocalHistoryEntry): number | null {
  let done = 0;
  for (const event of entry.events) {
    if (event.type === 'provider_error') return done + 1;
    if (event.type !== 'turn_done') continue;
    const turn = typeof event.data?.turn === 'number' ? event.data.turn : event.turn;
    if (typeof turn === 'number' && Number.isFinite(turn)) done = Math.max(done, turn);
  }
  return null;
}

/** How a kept run's verdict named its winner, if it has one. */
function outcomeOfEntry(entry: LocalHistoryEntry, leaderCount: number): RunOutcome {
  const verdict = entry.verdict as { winner?: unknown; winnerName?: unknown; rankings?: unknown } | null | undefined;
  // A fork of one leader ends with no verdict of its own: the one it keeps
  // is its parent's, for Reports and a saved file, never the fork's outcome.
  const forkOfOne = leaderCount === 1 && (entry.results ?? []).some(result => (result as { forkedFrom?: unknown }).forkedFrom != null);
  if (verdict && !forkOfOne) {
    if (verdict.winner === 'tie') return { kind: 'tie' };
    if (typeof verdict.winnerName === 'string' && verdict.winnerName) return { kind: 'verdict', name: verdict.winnerName };
    const first = Array.isArray(verdict.rankings) ? verdict.rankings[0] as { actorName?: unknown } | undefined : undefined;
    const name = typeof verdict.winner === 'string' && verdict.winner && leaderCount >= 3 ? verdict.winner
      : typeof first?.actorName === 'string' ? first.actorName : undefined;
    if (name) return { kind: 'ranked', name };
  }
  const turns = entry.summary.turnCount;
  const failed = failedTurn(entry);
  if (failed !== null) return { kind: 'failed', turn: failed };
  if (entry.events.some(event => event.type === 'sim_aborted')) return { kind: 'stopped', turn: turns };
  return { kind: 'none' };
}

/** The first leader's population a turn, up to eight points, from a kept run's events. */
function trajectoryOfEntry(entry: LocalHistoryEntry): number[] {
  const first = entry.summary.actorNames[0];
  const byTurn = new Map<number, number>();
  for (const event of entry.events) {
    if (event.type !== 'turn_done' || event.leader !== first) continue;
    const turn = typeof event.data?.turn === 'number' ? event.data.turn : event.turn;
    const population = (event.data?.metrics as { population?: unknown } | undefined)?.population;
    if (typeof turn === 'number' && typeof population === 'number' && Number.isFinite(population)) byTurn.set(turn, population);
  }
  const values = [...byTurn.entries()].sort((a, b) => a[0] - b[0]).map(([, value]) => value);
  if (values.length <= 8) return values;
  return Array.from({ length: 8 }, (_, i) => values[Math.floor((i / 7) * (values.length - 1))]!);
}

/** The leaders' archetypes a kept run's roster frame names. */
function archetypesOfEntry(entry: LocalHistoryEntry): string[] {
  const out: string[] = [];
  for (const event of entry.events) {
    const data = event.data as { phase?: unknown; actors?: unknown } | undefined;
    if (event.type !== 'status' || data?.phase !== 'parallel' || !Array.isArray(data.actors)) continue;
    for (const actor of data.actors as Array<{ archetype?: unknown } | null>) {
      if (typeof actor?.archetype === 'string' && actor.archetype) out.push(actor.archetype);
    }
    break;
  }
  return out;
}

/** A run this browser keeps and the server does not, as a row. */
export function browserRow(entry: LocalHistoryEntry, names: ReadonlyMap<string, string>): LibraryRow {
  const leaders = entry.summary.actorNames ?? [];
  const facts = entry.runFacts as { scenarioName?: unknown; scenarioId?: unknown } | undefined;
  const scenario = typeof facts?.scenarioName === 'string' && facts.scenarioName
    ? facts.scenarioName
    : scenarioName(typeof facts?.scenarioId === 'string' ? facts.scenarioId : entry.scenarioShortName, names);
  const twin = twinArtifactOf(entry.results);
  return {
    key: browserKey(entry.id),
    kind: 'browser',
    ...(typeof facts?.scenarioId === 'string' && facts.scenarioId ? { scenarioId: facts.scenarioId } : {}),
    scenario,
    leaders: leaders.slice(0, 2).map(name => ({ name, aiName: false })),
    leaderCount: leaders.length,
    searchLeaders: [...leaders, ...archetypesOfEntry(entry)],
    turns: entry.summary.turnCount,
    createdAt: Date.parse(entry.createdAt),
    costUSD: entry.summary.totalCostUSD,
    outcome: outcomeOfEntry(entry, leaders.length),
    trajectory: trajectoryOfEntry(entry),
    trajectoryMetric: 'population',
    lineLeader: leaders[0],
    openId: String(entry.id),
    entryId: entry.id,
    launchKey: entry.runKey,
    ...(twin ? twinRow(twinNamesOf(twin) ?? { subject: '', intervention: '' }) : {}),
  };
}

/**
 * Whether a row holds the search's words: its scenario, one of its
 * leaders' names or archetypes, as far as the browser knows them, or a
 * digital twin's subject or change.
 */
export function rowMatches(row: LibraryRow, q: string | undefined): boolean {
  if (!q) return true;
  const words = q.toLowerCase();
  const leaders = row.searchLeaders ?? row.leaders.map(leader => leader.name);
  const named = row.twin ? [...leaders, row.twin.subject, row.twin.intervention ?? NO_CHANGE] : leaders;
  return row.scenario.toLowerCase().includes(words) || named.some(name => name.toLowerCase().includes(words));
}

/**
 * Whether a row is one of a scenario's runs: by the scenario's id when the
 * row names it (a name the row stored, as a saved replay does, can differ
 * from the name its id reads as), else, for an older row that names only
 * its scenario's name, by that name.
 */
export function rowInScenario(row: LibraryRow, scenarioId: string | undefined, names: ReadonlyMap<string, string>): boolean {
  if (!scenarioId) return true;
  if (row.scenarioId) return row.scenarioId === scenarioId;
  return row.scenario.toLowerCase() === scenarioName(scenarioId, names).toLowerCase();
}

/** An example run as a row. */
export function exampleRow(example: ExampleRun, names: ReadonlyMap<string, string>): LibraryRow {
  return {
    key: exampleKey(example.id),
    kind: 'example',
    ...(example.scenarioId ? { scenarioId: example.scenarioId } : {}),
    scenario: example.scenarioName ?? scenarioName(example.scenarioId ?? 'run', names),
    leaders: example.leaders.slice(0, 2).map(name => ({ name, aiName: false })),
    // The row names two leaders; a search reads every one.
    searchLeaders: [...example.leaders],
    leaderCount: example.leaders.length,
    turns: example.turns,
    createdAt: example.createdAt,
    costUSD: example.costUSD,
    outcome: example.outcome,
    trajectory: example.trajectory,
    trajectoryMetric: 'population',
    lineLeader: example.leaders[0],
    openId: example.id,
    sessionId: example.id,
    durationMs: example.durationMs,
    ...(example.title ? { title: example.title } : {}),
  };
}

/** The Leaders cell: two leaders by name, three and more by their count. */
export function leadersWords(row: Pick<LibraryRow, 'leaders' | 'leaderCount'>): string {
  if (row.leaderCount >= 3) return `${row.leaderCount.toLocaleString()} leaders`;
  return row.leaders.map(leader => leader.name).join(', ');
}

/** How the run came out, in the words of the product's reports. */
export function outcomeWords(outcome: RunOutcome): string {
  switch (outcome.kind) {
    case 'verdict': return `Verdict: ${outcome.name}`;
    case 'tie': return 'Verdict: tie';
    case 'ranked': return `Ranked first: ${outcome.name}`;
    case 'stopped': return `Stopped at turn ${outcome.turn}`;
    case 'failed': return `Failed at turn ${outcome.turn}`;
    default: return 'No verdict';
  }
}

/** What a row says of how its run came out. No judge compares a digital twin's with another run: it says which run stands beside it, or nothing. */
export function rowOutcome(row: Pick<LibraryRow, 'outcome' | 'twin' | 'beside'>): string {
  if (!row.twin || row.outcome.kind !== 'none') return outcomeWords(row.outcome);
  return row.beside ? BESIDE[row.beside] : '';
}

/** The Cost cell: dollars and cents, "under $0.01" below a cent, "Not recorded" where the record holds none. */
export function costWords(costUSD: number | undefined): string {
  if (costUSD === undefined || !Number.isFinite(costUSD)) return 'Not recorded';
  if (costUSD > 0 && costUSD < 0.005) return 'under $0.01';
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(costUSD);
}

/**
 * The cost where no column header names it (a list row's third line, the
 * open run's facts): as the Cost cell says it, or "Cost not recorded".
 */
export function costFact(costUSD: number | undefined): string {
  return costUSD === undefined || !Number.isFinite(costUSD) ? 'Cost not recorded' : costWords(costUSD);
}

/** The Turns cell's count, and its words in the phone's line ("6 turns"). */
export function turnsWords(turns: number | undefined): { figure: string; words: string } {
  if (turns === undefined) return { figure: '–', words: 'Turns not recorded' };
  return { figure: turns.toLocaleString(), words: `${turns.toLocaleString()} ${turns === 1 ? 'turn' : 'turns'}` };
}

/** The Date cell: the day ("8 Dec"), its year (" 2026") and its time ("09:14"), each in the browser's locale. */
export function dateWords(at: number): { day: string; year: string; time: string; full: string } {
  const date = new Date(at);
  if (!Number.isFinite(at)) return { day: '–', year: '', time: '', full: 'Date not recorded' };
  return {
    day: date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
    year: date.toLocaleDateString(undefined, { year: 'numeric' }),
    time: date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
    full: date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }),
  };
}

/** The leaders as a row's name says them: "Aria Chen and Dietrich Voss", or "12 leaders". */
function leadersSpoken(row: Pick<LibraryRow, 'leaders' | 'leaderCount'>): string {
  if (row.leaderCount >= 3) return `${row.leaderCount.toLocaleString()} leaders`;
  const names = row.leaders.map(leader => leader.name);
  return names.length === 2 ? `${names[0]} and ${names[1]}` : names.join('');
}

/**
 * A row's name: "Mars Genesis, Aria Chen and Dietrich Voss, 6 turns, 8
 * December 2026, $0.34, Verdict: Dietrich Voss", led by the run's title
 * where it has one of its own. A digital twin's is led by its subject and
 * its change, and says it is one: "Maria Chen, Semaglutide, Digital twin, ...".
 */
export function rowName(row: LibraryRow): string {
  return [
    ownTitle(row) ?? '',
    row.kind === 'example' ? 'Example run' : row.kind === 'browser' ? 'Kept in this browser only' : '',
    row.twin ? DIGITAL_TWIN : '',
    row.scenario,
    leadersSpoken(row),
    turnsWords(row.turns).words,
    dateWords(row.createdAt).full,
    costWords(row.costUSD),
    rowOutcome(row),
  ].filter(Boolean).join(', ');
}

/** The run's own title, when it has one that is more than its scenario's name. */
export function ownTitle(row: Pick<LibraryRow, 'title' | 'scenario'>): string | undefined {
  const title = row.title?.trim();
  return title && title !== row.scenario ? title : undefined;
}

/** A run time in words: "4 min 9 s", "1 h 3 min". */
export function runTimeWords(ms: number | undefined): string | null {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return null;
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  return minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds} s`;
}

/** The name of a run's trajectory line: "Trajectory, 8 points, from 0.42 to 0.61". */
export function trajectoryName(points: readonly number[]): string {
  return `Trajectory, ${points.length} points, from ${pointWords(points[0]!)} to ${pointWords(points[points.length - 1]!)}`;
}

/** The word under a run's result line in the list: what it draws. */
export const RESULT_WORD = 'Population';

/**
 * The word under a row's result line, naming what it draws: "Population"
 * for every run the engine makes, a forecast's metric in words ("Food
 * reserve" for `food_reserve`), and "Trajectory" where the record does not
 * say.
 */
export function resultWord(row: Pick<LibraryRow, 'trajectoryMetric'>): string {
  const metric = row.trajectoryMetric;
  if (metric === undefined) return 'Trajectory';
  if (metric === 'population') return RESULT_WORD;
  const words = metric.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().toLowerCase();
  return words ? words[0]!.toUpperCase() + words.slice(1) : metric;
}

/**
 * The name of a row's result line, which says what it measures: "Population
 * of Dietrich Voss’s colony by turn, 6 points, from 30 to 43". The line is
 * each run's population turn by turn (the server's summary picks population
 * first), the winner's for a run of the visitor's and else the first leader's.
 */
export function resultName(row: Pick<LibraryRow, 'trajectory' | 'lineLeader' | 'trajectoryMetric'>): string {
  const points = row.trajectory;
  const whose = row.lineLeader ? ` of ${row.lineLeader}’s colony` : '';
  return `${resultWord(row)}${whose} by turn, ${points.length} points, from ${pointWords(points[0]!)} to ${pointWords(points[points.length - 1]!)}`;
}

/** One point of a trajectory as a figure of two decimals at most. */
export function pointWords(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

/** The key that shows a trajectory's values in words and figures, and the same key once they are shown. */
export const SHOW_VALUES = 'Show the values';
export const HIDE_VALUES = 'Hide the values';

/** Each column's name, as its header and the Sort by list write it. */
export const COLUMN_WORDS: Record<RunSortKey, string> = {
  scenario: 'Scenario', leaders: 'Leaders', turns: 'Turns', date: 'Date', cost: 'Cost', outcome: 'Outcome', runtime: 'Run time',
};

/** An order in words: "Date, newest first", "Cost, lowest first", "Scenario, A to Z". */
export function sortWords(by: RunSortKey, order: RunSortOrder): string {
  const desc = order === 'desc';
  const how = by === 'date' ? (desc ? 'newest first' : 'oldest first')
    : by === 'cost' ? (desc ? 'highest first' : 'lowest first')
      : by === 'runtime' ? (desc ? 'longest first' : 'shortest first')
      : by === 'turns' || by === 'leaders' ? (desc ? 'most first' : 'fewest first')
        : desc ? 'Z to A' : 'A to Z';
  return `${COLUMN_WORDS[by]}, ${how}`;
}

/** The order as the Sort by key shows it: "Newest first" for the date, else "Cost, highest first". */
export function sortKeyWords(by: RunSortKey, order: RunSortOrder): string {
  if (by === 'date') return order === 'desc' ? 'Newest first' : 'Oldest first';
  return sortWords(by, order);
}
