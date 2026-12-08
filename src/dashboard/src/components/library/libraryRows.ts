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
import type { ExampleRun, RunGroupRow, RunOutcome } from '../../../../server/services/run-groups.js';

/** One leader as a row names them. */
export interface RowLeader {
  name: string;
  /** True when a model wrote the leader's name: it keeps the product's AI-written mark. */
  aiName: boolean;
}

/** One row of the Library's table. */
export interface LibraryRow {
  /** The run's key in the list: its run key, or `example:` and the saved session's id. */
  key: string;
  kind: 'own' | 'example';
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
    openId: run.runIds[0] ?? run.runKey,
    sessionId: run.sessionId,
    durationMs: run.durationMs,
  };
}

/** An example run as a row. */
export function exampleRow(example: ExampleRun, names: ReadonlyMap<string, string>): LibraryRow {
  return {
    key: exampleKey(example.id),
    kind: 'example',
    scenario: example.scenarioName ?? scenarioName(example.scenarioId ?? 'run', names),
    leaders: example.leaders.slice(0, 2).map(name => ({ name, aiName: false })),
    leaderCount: example.leaders.length,
    turns: example.turns,
    createdAt: example.createdAt,
    costUSD: example.costUSD,
    outcome: example.outcome,
    trajectory: example.trajectory,
    openId: example.id,
    sessionId: example.id,
    durationMs: example.durationMs,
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

/** The Cost cell: dollars and cents, "under $0.01" below a cent, "Not recorded" where the record holds none. */
export function costWords(costUSD: number | undefined): string {
  if (costUSD === undefined || !Number.isFinite(costUSD)) return 'Not recorded';
  if (costUSD > 0 && costUSD < 0.005) return 'under $0.01';
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(costUSD);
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

/** A row's name: "Mars Genesis, Aria Chen and Dietrich Voss, 6 turns, 8 December 2026, $0.34, Verdict: Dietrich Voss". */
export function rowName(row: LibraryRow): string {
  return [
    row.kind === 'example' ? 'Example run' : '',
    row.scenario,
    leadersSpoken(row),
    turnsWords(row.turns).words,
    dateWords(row.createdAt).full,
    costWords(row.costUSD),
    outcomeWords(row.outcome),
  ].filter(Boolean).join(', ');
}

/** The name of a run's trajectory line: "Trajectory, 8 points, from 0.42 to 0.61". */
export function trajectoryName(points: readonly number[]): string {
  const fmt = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return `Trajectory, ${points.length} points, from ${fmt(points[0]!)} to ${fmt(points[points.length - 1]!)}`;
}
