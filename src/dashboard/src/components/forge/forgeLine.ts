/**
 * The forge's line: the five stations every forge passes (Request, Code,
 * Tests, Judge, Added), read for one attempt of one actor's tool.
 *
 * Each forge's `forge_attempt` frame holds its trace (forgeTrace.ts), whose
 * stage says where the forge ended: the stations before it are filled, it
 * holds the outcome's glyph, and the ones after it were not reached. An
 * approved forge fills all five.
 *
 * A run saved before traces says only whether the judge approved a forge,
 * and a tool a department reported with no frame of its own takes its
 * report's outcome. Such a record does not say where a forge that did not
 * pass stopped, so its line fills Request alone and reads the three stations
 * after it as unknown.
 *
 * An earlier attempt's spur and the next attempt's branch leave the line at
 * the station where the earlier of the two ended, or after Request where no
 * trace says.
 */
import type { ForgeAttemptRecord, RecordOutcome, ToolEntry } from '../../hooks/useToolRegistry';
import { getActorColorVar } from '../../hooks/useGameState';
import { lastStation, traceGlyph, type ForgeTraceView } from './forgeTrace';

export type StationId = 'request' | 'code' | 'tests' | 'judge' | 'added';

/** The stations in the order a forge passes them. */
export const STATIONS: readonly StationId[] = ['request', 'code', 'tests', 'judge', 'added'];

/**
 * - reached: the record holds this station's result; drawn filled in the line's colour.
 * - stopped: the forge stopped here; drawn as the outcome's glyph.
 * - notReached: the forge never got here; drawn hollow on a dashed line.
 * - unknown: the record does not say; drawn dashed.
 */
export type StationState = 'reached' | 'stopped' | 'notReached' | 'unknown';

export type GlyphKind = 'passed' | 'rejected' | 'notJudged' | 'refused' | 'failed' | 'didNotPass';

/** Another attempt of the same tool, drawn where it leaves the shown attempt's line. */
export interface AttemptMark {
  attempt: number;
  station: StationId;
  /** Its outcome's glyph, whose word stands beside it. */
  glyph: GlyphKind;
}

export interface LineModel {
  stations: Record<StationId, StationState>;
  stop: { station: StationId; glyph: GlyphKind } | null;
  /** The station open when the trace opens: the one that decided the outcome. */
  deciding: StationId;
  /** The attempts before the shown one, in order. */
  spurs: AttemptMark[];
  /** The attempt after the shown one, if any. */
  branch: AttemptMark | null;
}

/** The glyph of an outcome on a record that holds no trace. */
export function glyphFor(outcome: RecordOutcome): GlyphKind {
  return outcome === 'passed' ? 'passed' : 'didNotPass';
}

/** An attempt's glyph: its trace's outcome, which tells a rejection, a refusal and a failure apart, else the record's. */
export function attemptGlyph(attempt: Pick<ForgeAttemptRecord, 'approved' | 'trace'>): GlyphKind {
  return attempt.trace ? traceGlyph(attempt.trace) : glyphFor(attempt.approved ? 'passed' : 'did_not_pass');
}

/** A tool's glyph: its latest attempt's, or its report's outcome where the run holds no attempt. */
export function toolGlyph(entry: Pick<ToolEntry, 'attempts' | 'outcome'>): GlyphKind {
  const latest = entry.attempts[entry.attempts.length - 1];
  return latest ? attemptGlyph(latest) : glyphFor(entry.outcome);
}

/** Where a forge with a trace ended: its stage's station, or for an error thrown on the way the last one it shows. */
export const stoppedAt = (trace: ForgeTraceView): StationId => trace.station ?? lastStation(trace);

/** Where one attempt gives way to another: where it ended, Added for one that passed, and after Request where no trace says. */
const forkOf = (attempt: ForgeAttemptRecord): StationId => (attempt.trace ? stoppedAt(attempt.trace) : 'request');

function recordLine(outcome: RecordOutcome): Pick<LineModel, 'stations' | 'stop' | 'deciding'> {
  if (outcome === 'passed') {
    return {
      stations: { request: 'reached', code: 'reached', tests: 'reached', judge: 'reached', added: 'reached' },
      stop: null,
      deciding: 'judge',
    };
  }
  return {
    stations: { request: 'reached', code: 'unknown', tests: 'unknown', judge: 'unknown', added: 'notReached' },
    stop: null,
    deciding: 'request',
  };
}

/** The line of a forge with its trace: filled up to where it stopped, the outcome's glyph there, the rest not reached. */
function traceLine(trace: ForgeTraceView): Pick<LineModel, 'stations' | 'stop' | 'deciding'> {
  if (trace.outcome === 'approved') return recordLine('passed');
  const station = stoppedAt(trace);
  const place = STATIONS.indexOf(station);
  const stateAt = (i: number): StationState => (i < place ? 'reached' : i === place ? 'stopped' : 'notReached');
  return {
    stations: { request: stateAt(0), code: stateAt(1), tests: stateAt(2), judge: stateAt(3), added: stateAt(4) },
    stop: { station, glyph: traceGlyph(trace) },
    deciding: station,
  };
}

/**
 * The attempt a number names, 1-based: the nearest one the tool holds, the
 * latest for a number that is not finite, and 0 for a tool with no forge frame.
 */
export function attemptNumber(entry: ToolEntry, attempt: number): number {
  const count = entry.attempts.length;
  if (count === 0) return 0;
  return Number.isFinite(attempt) ? Math.min(Math.max(Math.trunc(attempt), 1), count) : count;
}

/**
 * The line of one attempt of a tool, 1-based. A tool with no forge frame (a
 * report-only run) reads its report's outcome. An attempt the tool does not
 * hold is read as the nearest one it does, and a number that is not finite
 * as the latest, so a stale address never throws.
 */
export function forgeLineModel(entry: ToolEntry, attempt: number): LineModel {
  const attempts = entry.attempts;
  if (attempts.length === 0) {
    return { ...recordLine(entry.outcome), spurs: [], branch: null };
  }
  const shownAt = attemptNumber(entry, attempt);
  const shown = attempts[shownAt - 1];
  const next = attempts[shownAt];
  const line = shown.trace ? traceLine(shown.trace) : recordLine(shown.approved ? 'passed' : 'did_not_pass');
  return {
    ...line,
    spurs: attempts.slice(0, shownAt - 1).map((a) => ({ attempt: a.attempt, station: forkOf(a), glyph: attemptGlyph(a) })),
    // The next attempt followed this one from where this one ended; after Request where no trace says.
    branch: next ? { attempt: next.attempt, station: forkOf(shown), glyph: attemptGlyph(next) } : null,
  };
}

/**
 * The colour of a tool's line. On a run of two actors it is the actor's run
 * colour, the colour the run view gives that side. From three actors the run
 * colours include the problem and pass colours, so the line takes the quiet
 * tone and the actor's colour stays on its tile's band and its rows' side marks.
 */
export function lineColour(actorIndex: number, actorCount: number): string {
  return actorCount <= 2 ? getActorColorVar(actorIndex) : 'var(--forge-quiet)';
}

/**
 * How many times a tool was used after it was forged, as its actor's reports
 * list it: the rows of its history after the first that are not forges of it.
 */
export function usesOf(entry: ToolEntry): number {
  return entry.history.slice(1).filter((row) => !row.isReforge).length;
}
