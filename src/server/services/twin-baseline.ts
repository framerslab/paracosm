/**
 * A digital twin's baseline: the run of its subject with no change, alike in
 * everything else, so the two can be set side by side.
 *
 * `POST /api/quickstart/simulate-intervention` takes a subject alone for it,
 * with the saved run it is a baseline for (`baselineOf`). This module reads
 * what that first run played on from its saved session, and says where a
 * request differs from it: another subject, world, decider, count of turns,
 * seed, payer or models. The first run's own frames say all of it: its
 * opening (who paid, the address of a model on this machine), its roster (the
 * turns and the decider) and its result (the subject, the world, the seed and
 * the decider's orders). The route asks before anything is charged.
 *
 * @module paracosm/server/services/twin-baseline
 */
import { fillInstructions } from '../../engine/presets/fill-instructions.js';
import type { ActorInput } from '../../engine/types.js';
import type { RunProvenance } from '../../engine/schema/index.js';
import type { LocalModelRouting } from '../../cli/sim-config.js';
import { canonicalJson } from '../../runtime/io/canonical-json.js';
import type { RunPayer } from '../live-runs.js';
import type { StoredSession } from '../stores/session.js';
import { readRunProvenance } from './run-record.js';

/** Who pays for a digital twin's run and the models it plays on, as its opening frame records them. */
export interface TwinRunRouting {
  payer: RunPayer;
  provenance: RunProvenance;
  /** For a run on a model on this machine alone. */
  modelRouting?: LocalModelRouting;
}

/** What a saved digital twin's run played on, each part undefined where its session does not record it. */
export interface TwinFirstRun {
  /** False for a run that tested no change: a baseline has no baseline. */
  tested: boolean;
  subject: Record<string, unknown>;
  world?: { id: string; name: string; sourceDigest?: string };
  turns?: number;
  seed?: number;
  decider?: { name: string; archetype: string; unit: string; hexaco: Record<string, unknown>; instructions?: string };
  payer?: RunPayer;
  models?: Record<string, string>;
  modelRouting?: unknown;
}

/** A baseline as its request asks for it. */
export interface BaselineRequest {
  subject: Record<string, unknown>;
  leader: ActorInput;
  turns: number;
  seed: number;
  routing: TwinRunRouting;
}

/** What a baseline must share with the run it is one for. */
export type BaselinePart = 'change' | 'subject' | 'world' | 'decider' | 'turns' | 'seed' | 'payer' | 'provider';

/** Where a baseline's request differs from its first run, and the sentence that says so. */
export interface BaselineMismatch {
  differs: BaselinePart;
  error: string;
}

const ALIKE = 'A run with no change has to match the first run in everything else.';

/** The answer for an id that names no saved digital twin of the caller's: one the store does not hold, or another visitor's. */
export const NO_FIRST_RUN = { error: 'This server holds no saved digital twin of yours under that id.', code: 'baseline_not_found' } as const;

/** The baseline a first run has already: one that is saved, by its session's id, or one under way, by its run's key where that is known. */
export type BaselineThere = { savedId: string } | { runKey?: string };

/** Why a second baseline of one first run is not run: the two would be the same run, counted twice. */
export function baselineThere(there: BaselineThere): { error: string; code: 'baseline_exists'; savedId: string } | { error: string; code: 'baseline_running'; runKey?: string } {
  return 'savedId' in there
    ? { error: 'This twin’s run with no change is saved already.', code: 'baseline_exists', savedId: there.savedId }
    : { error: 'This twin’s run with no change is under way already.', code: 'baseline_running', ...(there.runKey === undefined ? {} : { runKey: there.runKey }) };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const whole = (value: unknown): number | undefined => (typeof value === 'number' && Number.isInteger(value) ? value : undefined);
const PAYERS: readonly RunPayer[] = ['host', 'own', 'server'];

/** The data of a stored frame named `event`, or null for any other frame and for one that cannot be read. */
function dataOf(sse: string, event: string): Record<string, unknown> | null {
  if (!sse.startsWith(`event: ${event}\n`)) return null;
  const line = sse.split('\n').find(part => part.startsWith('data: '));
  if (!line) return null;
  try {
    const data: unknown = JSON.parse(line.slice('data: '.length));
    return isRecord(data) ? data : null;
  } catch {
    return null;
  }
}

/** What a saved digital twin's run played on, or null for a session that holds no twin's result. */
export function readTwinFirstRun(session: Pick<StoredSession, 'meta' | 'events'>): TwinFirstRun | null {
  let opening: Record<string, unknown> | null = null;
  let roster: Record<string, unknown> | null = null;
  let artifact: Record<string, unknown> | null = null;
  for (const { sse } of session.events) {
    opening ??= dataOf(sse, 'active_scenario');
    if (roster === null) {
      const status = dataOf(sse, 'status');
      if (status?.phase === 'parallel') roster = status;
    }
    const made: unknown = dataOf(sse, 'result')?.artifact;
    if (isRecord(made) && isRecord(made.subject)) artifact = made;
  }
  if (artifact === null || !isRecord(artifact.subject)) return null;
  const metadata = isRecord(artifact.metadata) ? artifact.metadata : {};
  const played = isRecord(metadata.scenario) ? metadata.scenario : null;
  const cast: unknown = roster?.actors;
  const [first]: unknown[] = Array.isArray(cast) ? cast : [];
  const actor = isRecord(first) ? first : null;
  const extensions = isRecord(artifact.scenarioExtensions) ? artifact.scenarioExtensions : {};
  const internal = isRecord(extensions.paracosmInternal) ? extensions.paracosmInternal : {};
  // The roster names the decider; its orders are with the result.
  const led = isRecord(internal.leader) ? internal.leader : {};
  const provenance = session.meta.provenance ?? readRunProvenance(artifact.provenance);
  const payer = PAYERS.find(known => known === opening?.payer);
  return {
    tested: isRecord(artifact.intervention),
    subject: artifact.subject,
    ...(played && typeof played.id === 'string'
      ? { world: { id: played.id, name: text(played.name) || played.id, ...(typeof played.sourceDigest === 'string' ? { sourceDigest: played.sourceDigest } : {}) } }
      : {}),
    turns: whole(roster?.maxTurns),
    seed: whole(metadata.seed),
    ...(actor
      ? {
        decider: {
          name: text(actor.name), archetype: text(actor.archetype), unit: text(actor.unit),
          hexaco: isRecord(actor.hexaco) ? actor.hexaco : {},
          ...(typeof led.instructions === 'string' ? { instructions: led.instructions } : {}),
        },
      }
      : {}),
    ...(payer ? { payer } : {}),
    ...(provenance ? { models: { ...provenance.models } } : {}),
    ...(opening?.modelRouting === undefined ? {} : { modelRouting: opening.modelRouting }),
  };
}

/** Whether a request's decider is the first run's: the same name, title, unit, six scores and orders. */
function sameDecider(first: NonNullable<TwinFirstRun['decider']>, leader: ActorInput): boolean {
  return first.name === leader.name && first.archetype === leader.archetype && first.unit === leader.unit
    && canonicalJson(first.hexaco) === canonicalJson(leader.hexaco)
    // The engine writes the orders of a leader given none, and records the ones it ran on.
    && (first.instructions === undefined || first.instructions === fillInstructions(leader).instructions);
}

const PAID_BY: Record<RunPayer, string> = {
  host: 'The first run was a free run on this demo’s keys, and this one would not be.',
  own: 'The first run was on your own API key, and this one would not be.',
  server: 'The first run was on this server’s keys, and this one would not be.',
};

/**
 * Where a baseline's request differs from the run it is a baseline for, its
 * world aside ({@link worldMismatch}), or null where the two are alike.
 */
export function baselineMismatch(first: TwinFirstRun, request: BaselineRequest): BaselineMismatch | null {
  if (!first.tested) {
    return { differs: 'change', error: 'That saved run has no change, so it is a baseline already. Name the run that tested a change.' };
  }
  if (canonicalJson(first.subject) !== canonicalJson(request.subject)) {
    return { differs: 'subject', error: `${ALIKE} This request’s subject is not the first run’s.` };
  }
  if (!first.decider || !sameDecider(first.decider, request.leader)) {
    return { differs: 'decider', error: `${ALIKE} ${first.decider?.name ? `The first run was decided by ${first.decider.name}, as that leader stood then.` : 'The first run does not say who decided it.'}` };
  }
  if (first.turns !== request.turns) {
    return { differs: 'turns', error: `${ALIKE} ${first.turns === undefined ? 'The first run does not say how many turns it took.' : `The first run took ${first.turns} ${first.turns === 1 ? 'turn' : 'turns'}, and this one would take ${request.turns}.`}` };
  }
  if (first.seed !== request.seed) {
    return { differs: 'seed', error: `${ALIKE} ${first.seed === undefined ? 'The first run does not say which seed it ran on.' : `The first run’s seed was ${first.seed}, and this one’s is ${request.seed}.`}` };
  }
  if (first.payer !== request.routing.payer) {
    return { differs: 'payer', error: `${ALIKE} ${first.payer === undefined ? 'The first run does not say who paid for it.' : PAID_BY[first.payer]}` };
  }
  if (!first.models || canonicalJson(first.models) !== canonicalJson(request.routing.provenance.models)
    || canonicalJson(first.modelRouting ?? null) !== canonicalJson(request.routing.modelRouting ?? null)) {
    return { differs: 'provider', error: `${ALIKE} The first run played on other models than this one would.` };
  }
  return null;
}

/**
 * Where the world a baseline would play in is not the first run's: another
 * scenario, or the same one changed since (by the digest of its source, where
 * both are known). Null for the same world.
 */
export function worldMismatch(first: TwinFirstRun, world: { id: string; sourceDigest?: string }): BaselineMismatch | null {
  if (first.world?.id !== world.id) {
    return { differs: 'world', error: `${ALIKE} ${first.world ? `The first run played in ${first.world.name}.` : 'The first run does not say which world it played in.'}` };
  }
  if (first.world.sourceDigest !== undefined && world.sourceDigest !== undefined && first.world.sourceDigest !== world.sourceDigest) {
    return { differs: 'world', error: `${ALIKE} ${first.world.name} has changed since the first run.` };
  }
  return null;
}
