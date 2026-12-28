/**
 * A digital twin's baseline: the run of its subject with no change, alike in
 * everything else, so what the change did can be told from what would have
 * come anyway.
 *
 * It is a run of its own, started after the first one has a result and
 * counted, stopped and kept as any twin's. Its request is made from the first
 * run's saved artifact, never from the card's fields, which the visitor may
 * have written over since: the subject, the world, the decider with the orders
 * it ran on, the turns and the seed. The request names that saved run
 * (`baselineOf`), and the server refuses one that is not alike
 * (src/server/services/twin-baseline.ts). `launchTwin` starts it, as it
 * starts any twin.
 *
 * Each of the two saved rows names the other (GET /sessions), which is how a
 * twin's baseline is found, and how the page knows the other run of the one
 * on screen. A visitor's list holds their own runs alone, so somebody who
 * opens one of the two by its link is shown that one and told of no other.
 *
 * @module paracosm/dashboard/digital-twin/twinBaseline
 */
import type { RunArtifact } from '../../../../engine/schema/index.js';
import type { StoredSessionMeta } from '../../hooks/useSessions.js';
import { FAILURE_WORDS } from '../quickstart/first-screen/launchFailure.js';
import { NO_CHANGE_REFUSED, RUN_DID_NOT_START } from '../quickstart/first-screen/words.js';
import { NO_CHANGE, NO_CHANGE_TEXT } from './keptTwin.js';
import type { TwinFailure, TwinRunToStart } from './launchTwin.js';
import { DEFAULT_DECIDER, deciderOf, twinRunRequest } from './twin-run.js';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The leader an artifact records its run was led by, as the run started, or undefined where it records none. */
function recordedLeader(artifact: RunArtifact): Record<string, unknown> | undefined {
  const internal = (artifact.scenarioExtensions as { paracosmInternal?: unknown } | undefined)?.paracosmInternal;
  const leader = isRecord(internal) ? internal.leader : undefined;
  // A leader's scores move as a run goes on; the ones it started on are kept beside them.
  return isRecord(leader) ? { ...leader, hexaco: leader.hexacoBaseline ?? leader.hexaco } : undefined;
}

/**
 * The run of a finished twin's subject with no change, ready to start.
 * `savedId` is the first run's saved session. Null where there is none to
 * run: the artifact is a run with no change already, or it does not record
 * its world, its seed, its turns or its decider as a request could name them.
 */
export function baselineRun(artifact: RunArtifact, savedId: string): TwinRunToStart | null {
  const { subject, intervention, metadata, trajectory } = artifact;
  const turns = trajectory?.timepoints?.length ?? 0;
  const played = metadata?.scenario;
  if (!subject || !intervention || !played?.id || metadata.seed === undefined || turns < 1) return null;
  const recorded = recordedLeader(artifact);
  const decider = recorded ? deciderOf(recorded) : null;
  if (recorded && !decider) return null;
  const world = { id: played.id, name: played.name || played.id };
  return {
    request: { subject, baselineOf: savedId, ...twinRunRequest({ world, decider, turns, seed: metadata.seed }) },
    watch: {
      subject: { id: subject.id, name: subject.name, ...(subject.profile ? { profile: subject.profile } : {}) },
      intervention: {
        id: '', name: NO_CHANGE, description: NO_CHANGE_TEXT,
        run: { world: world.name, worldId: world.id, decider: decider?.name ?? DEFAULT_DECIDER, turns },
      },
    },
  };
}

/** The saved baseline of a saved twin, from the page's list of saved runs, or null while it has none. */
export function savedBaselineOf(rows: readonly StoredSessionMeta[], savedId: string | null): StoredSessionMeta | null {
  const id = savedId === null ? undefined : rows.find(row => row.id === savedId)?.baseline;
  return id === undefined ? null : rows.find(row => row.id === id) ?? null;
}

/** The other run of the pair a saved twin is one of: its baseline, or the run it is a baseline for. Null while the list holds one of the two alone. */
export function otherRunOf(rows: readonly StoredSessionMeta[], savedId: string | null): string | null {
  const row = savedId === null ? undefined : rows.find(each => each.id === savedId);
  const other = row?.baselineOf ?? row?.baseline;
  return other !== undefined && rows.some(each => each.id === other) ? other : null;
}

/** Whether a saved twin is one its visitor may run a baseline of: a row of their own list, with a change. One the team pinned is listed to everybody. */
export function mayHaveBaseline(rows: readonly StoredSessionMeta[], savedId: string | null): boolean {
  const row = savedId === null ? undefined : rows.find(each => each.id === savedId);
  return row !== undefined && row.pinned !== true && row.kind === 'digital-twin' && row.baselineOf === undefined && row.twin?.intervention !== null;
}

/** Why a baseline did not start, for the line under its key: Start's sentences, which say to press Start, in words for this key. */
export function baselineRefusal({ kind, words }: Pick<TwinFailure, 'kind' | 'words'>): string {
  if (kind === 'offline' || kind === 'busy' || kind === 'slots') return words === FAILURE_WORDS[kind] ? NO_CHANGE_REFUSED[kind] : words;
  return words === RUN_DID_NOT_START ? NO_CHANGE_REFUSED.other : words;
}
