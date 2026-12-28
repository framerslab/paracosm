/**
 * A digital twin's run, turn by turn: the turns that have arrived, and what
 * each one holds: what happened, what the departments read, what was decided
 * and why, and its lines of the log. They come from the run's events; a turn
 * the page holds no event of is read from the run's record, which names its
 * decision and its figures alone. DOM-free, so it runs under node:test.
 *
 * @module paracosm/dashboard/digital-twin/twinTurns
 */
import type { RunArtifact } from '../../../../engine/schema/index.js';
import type { GameState, ProcessedEvent } from '../../hooks/useGameState.js';
import { hasChoice, pairTurnAt, type PairDecision } from '../sim/pair-turn.js';
import { isAiWrittenPassage } from '../shared/authorship.js';
import { isNoChange, twinNamesOf, type TwinNames } from './keptTwin.js';
import { changeSpanLine, type TwinRunFacts } from './twin-run.js';
import { figureTurns, wasSkipped } from './twinFigures.js';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const words = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** A line of the run, and whether a model wrote it. */
export interface TwinPassage {
  text: string;
  authored: boolean;
}

/** One department's read of what happened; no report while it is on its way. */
export interface TwinRead {
  department: string;
  report?: TwinPassage;
  /** How many sources the department read for it. */
  sources: number;
}

/** What the decider chose, and why. */
export interface TwinDecision {
  choice: TwinPassage;
  reason?: TwinPassage;
  reasoning?: TwinPassage;
  policies: TwinPassage[];
  /** The engine's class of what came of it, such as `conservative_success`; '' until it is in. */
  outcome: string;
}

/** One thing that happened in a turn, with what followed from it. */
export interface TwinHappening {
  title?: TwinPassage;
  description?: TwinPassage;
  reads: TwinRead[];
  decision?: TwinDecision;
  /** A reply came that holds no decision. */
  lost: boolean;
}

/** One turn of a twin's run. */
export interface TwinTurn {
  turn: number;
  /** The time it stands at, in its world's unit. */
  time?: number;
  happenings: TwinHappening[];
  /** The turn is over: what has not come of it will not come. */
  closed: boolean;
  /** What the engine said went wrong in it. */
  error?: string;
  /** Its events, for the log. */
  events: ProcessedEvent[];
}

/** The time each turn of the record stands at, in order; undefined for one that names none. */
function recordedTimes(artifact: RunArtifact | null): Array<number | undefined> {
  const { timepoints, points } = (artifact?.trajectory ?? {}) as { timepoints?: unknown; points?: unknown };
  const list = listOf(timepoints).length > 0 ? listOf(timepoints) : listOf(points);
  return list.map((point) => (isRecord(point) && typeof point.time === 'number' && Number.isFinite(point.time) ? point.time : undefined));
}

/** The turns that have arrived, in order: those the page holds an event of, and those the run's record holds. A turn the engine skipped is none of them. */
export function arrivedTurns(state: GameState, artifact: RunArtifact | null): number[] {
  const turns = new Set<number>();
  const leader = state.actorIds[0];
  const side = leader === undefined ? undefined : state.actors[leader];
  if (side?.opening) turns.add(1);
  for (const event of side?.events ?? []) if (event.turn !== undefined && event.turn > 0 && !wasSkipped(event)) turns.add(event.turn);
  if (artifact) {
    recordedTimes(artifact).forEach((_, index) => turns.add(index + 1));
    if (turns.size === 0) for (const turn of figureTurns(state, artifact)) turns.add(turn);
  }
  return [...turns].sort((a, b) => a - b);
}

/** A passage of a record, with who wrote it; undefined where it holds none. */
function passage(source: Record<string, unknown> | undefined, field: string, value: unknown = source?.[field]): TwinPassage | undefined {
  const text = words(value);
  return text ? { text, authored: isAiWrittenPassage(source, field, text) } : undefined;
}

/** A field that only a record's own list marks as a model's: a title or a description the scenario wrote is no model's. */
function listed(source: Record<string, unknown>, field: string, value: unknown = source[field]): TwinPassage | undefined {
  const text = words(value);
  return text ? { text, authored: listOf(source.aiWrittenFields).includes(field) } : undefined;
}

function decisionOf(side: PairDecision): TwinDecision | undefined {
  const choice = side.choice;
  if (!choice || !hasChoice(choice)) return undefined;
  return {
    choice: { text: words(choice.decision), authored: isAiWrittenPassage(choice, 'decision', choice.decision) },
    reason: passage(choice, 'rationale'),
    reasoning: passage(choice, 'reasoning'),
    policies: listOf(choice.selectedPolicies).flatMap((policy) => passage(choice, 'selectedPolicies', policy) ?? []),
    outcome: words(side.outcome?.outcome),
  };
}

function happeningOf(side: PairDecision): TwinHappening {
  const { crisis } = side;
  const decision = decisionOf(side);
  return {
    ...(crisis ? {
      title: listed(crisis, 'title'),
      description: listed(crisis, 'description') ?? listed(crisis, 'turnSummary'),
    } : {}),
    reads: Array.from(side.reports, ([department, report]) => {
      const summary = words(report?.reportSummary) || words(report?.summary);
      // Newer runs open a report's summary with the log line's own start.
      const start = `${department} report: `;
      const said = summary.startsWith(start) ? summary.slice(start.length) : summary;
      const sources = report?.citations;
      return {
        department,
        ...(report ? { report: { text: said || 'No report came back.', authored: said !== '' && isAiWrittenPassage(report, 'summary', said) } } : {}),
        sources: typeof sources === 'number' && sources > 0 ? sources : 0,
      };
    }),
    ...(decision ? { decision } : {}),
    lost: decision === undefined && Boolean(side.choice ?? side.outcome),
  };
}

/**
 * The decisions the record holds of a turn, in the order of its events. The record says the time each was taken at. Turns
 * that stand at one time have one each where it lists as many, and else none: it says of no decision whose it is.
 */
function recordedHappenings(artifact: RunArtifact | null, turn: number): TwinHappening[] {
  const times = recordedTimes(artifact);
  const time = times[turn - 1];
  if (time === undefined) return [];
  const taken = listOf((artifact as { decisions?: unknown } | null)?.decisions).flatMap((entry): TwinHappening[] => {
    if (!isRecord(entry) || entry.time !== time) return [];
    const choice = passage(entry, 'choice');
    if (!choice) return [];
    return [{
      reads: [],
      decision: {
        choice, reason: passage(entry, 'rationale'), reasoning: passage(entry, 'reasoning'), policies: [], outcome: words(entry.outcome),
      },
      lost: false,
    }];
  });
  const turns = times.flatMap((each, index) => (each === time ? [index + 1] : []));
  if (turns.length === 1) return taken;
  return taken.length === turns.length ? [taken[turns.indexOf(turn)]] : [];
}

/** One turn of the run, as the page holds it. */
export function twinTurnAt(state: GameState, artifact: RunArtifact | null, turn: number): TwinTurn {
  const leader = state.actorIds[0];
  const side = leader === undefined ? undefined : state.actors[leader];
  const events = (side?.events ?? []).filter((event) => event.turn === turn);
  const { crises, time, closed } = pairTurnAt(state, turn);
  const held = new Map(crises.flatMap(({ index, sides }) => (sides[0] ? [[index, happeningOf(sides[0])] as const] : [])));
  const over = events.findLast((event) => event.type === 'turn_done');
  const error = words(over?.data.error);
  // A turn whose events the page lost part of takes the decisions it lacks from the record: each beside what it was of,
  // and none in place of one the page holds. The record lists them in the order of the turn's events and names no event,
  // so it fills them only where it has one for each. An event the page holds nothing of stands by its decision.
  const decided = recordedHappenings(artifact, turn);
  const many = events.map((event) => event.data.totalEvents).find((count) => typeof count === 'number') ?? Math.max(held.size, decided.length);
  const recorded = held.size === 0 || decided.length === many ? decided : [];
  const places = recorded.length > held.size ? new Set([...held.keys(), ...recorded.keys()]) : new Set(held.keys());
  const whole = [...places].sort((a, b) => a - b).map((place) => {
    const one = held.get(place);
    const kept = recorded[place];
    if (!one || one.decision || !kept?.decision) return one ?? kept;
    return { ...one, decision: kept.decision, lost: false };
  });
  const at = time ?? recordedTimes(artifact)[turn - 1];
  return {
    turn,
    ...(at === undefined ? {} : { time: at }),
    happenings: whole,
    closed: closed?.[0] === true || artifact !== null,
    ...(error ? { error } : {}),
    events,
  };
}

/**
 * The leader a twin's run was decided by, as its record names it: the run's
 * leader, else the leader its first decision names. Undefined for a record
 * that names neither.
 */
export function deciderName(artifact: { scenarioExtensions?: unknown; decisions?: unknown }): string | undefined {
  const internal = (artifact.scenarioExtensions as { paracosmInternal?: { leader?: { name?: unknown } } } | null | undefined)?.paracosmInternal;
  const named = words(internal?.leader?.name);
  if (named) return named;
  const [first] = listOf(artifact.decisions);
  return isRecord(first) && words(first.actor) ? words(first.actor) : undefined;
}

/**
 * How long the change lasted against the run, from the run's record: the
 * times its turns stood at, the unit they are counted in and the change's
 * duration. A change with no duration says so. Empty for a run with no turn
 * and for a record that names no change.
 */
export function lastsLine(artifact: { trajectory?: unknown; intervention?: unknown }): string {
  const trajectory = artifact.trajectory as { timeUnit?: { singular?: unknown; plural?: unknown }; timepoints?: unknown } | null | undefined;
  const change = artifact.intervention as { duration?: { value?: unknown; unit?: unknown } | null } | null | undefined;
  const times = listOf(trajectory?.timepoints).flatMap((point) => {
    const time = isRecord(point) ? point.time : undefined;
    return typeof time === 'number' && Number.isFinite(time) ? [time] : [];
  });
  if (times.length === 0 || !change) return '';
  const { value, unit } = change.duration ?? {};
  const one = words(trajectory?.timeUnit?.singular).toLowerCase();
  const many = words(trajectory?.timeUnit?.plural).toLowerCase();
  return changeSpanLine({
    times,
    unit: one ? { one, many: many || `${one}s` } : null,
    duration: typeof value === 'number' && typeof unit === 'string' ? { value, unit } : null,
  });
}

/** What the page that started a twin holds of it: its subject and its change as the Digital twin tab had them at the press. */
export interface TwinInputs {
  subject: { id: string; name: string; profile?: Record<string, unknown> };
  /** The change, and in `run` the world, the decider and the turns the card was set to. */
  intervention: { id: string; name: string; description: string; duration?: { value: number; unit: string }; run?: TwinRunFacts };
}

/** What a twin's run is of, for its head: the subject and the change, the world and who decides in it. */
export interface TwinAbout {
  names: TwinNames | null;
  world?: string;
  decider?: string;
  /** The world's scenario, by its id. */
  worldId?: string;
}

/** A twin's names, world and decider: from its record once there is one, else from what the page started it with. */
export function twinAbout(inputs: TwinInputs | null, artifact: RunArtifact | null): TwinAbout {
  const run = inputs?.intervention.run;
  const scenario = artifact?.metadata?.scenario as { id?: unknown; name?: unknown } | undefined;
  const world = words(scenario?.name) || run?.world;
  const decider = (artifact ? deciderName(artifact) : undefined) ?? run?.decider;
  const worldId = words(scenario?.id) || run?.worldId;
  return {
    names: twinNamesOf(artifact)
      ?? (inputs ? { subject: inputs.subject.name, intervention: isNoChange(inputs.intervention) ? null : inputs.intervention.name } : null),
    ...(world ? { world } : {}),
    ...(decider ? { decider } : {}),
    ...(worldId ? { worldId } : {}),
  };
}

/** The world and the decider as a line's parts: "World: T2D + GLP-1 Care", "Decider: Cautious Methodical Evaluator". */
export function aboutParts(about: TwinAbout): string[] {
  return [about.world && `World: ${about.world}`, about.decider && `Decider: ${about.decider}`].filter((part): part is string => Boolean(part));
}
