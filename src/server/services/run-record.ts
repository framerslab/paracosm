import type { ActorAuthorship } from '../../engine/types.js';
import { createHash, randomUUID } from 'node:crypto';
import { resolveSimulationRouting } from '../../cli/sim-config.js';
import { ProviderKeyMissingError } from '../../engine/provider/resolver.js';
import { makeRunProvenance, RunProvenanceSchema, type RunArtifact, type RunProvenance } from '../../engine/schema/index.js';
import type { ParacosmServerMode } from '../server-mode.js';

export interface RunRecord {
  runId: string;
  createdAt: string;
  scenarioId: string;
  scenarioVersion: string;
  actorConfigHash: string;
  economicsProfile: string;
  sourceMode: ParacosmServerMode;
  createdBy: 'anonymous' | 'user' | 'service';
  /** Absolute path to the on-disk RunArtifact JSON. Undefined for legacy
   *  runs whose path was not preserved. New runs always populate this. */
  artifactPath?: string;
  /** Total cost in USD captured from artifact.cost.totalUSD at insert time: this leader's own. */
  costUSD?: number;
  /**
   * What the launch's verdict cost in USD, on one record of the launch (its
   * first) and on no other, so a sum over the records counts it once. Absent
   * on the launch's other records, on a run that got no verdict, and on one
   * judged before the figure was kept.
   */
  verdictCostUSD?: number;
  /** Wall-clock duration of the run in milliseconds. */
  durationMs?: number;
  /** Simulation mode captured from artifact.metadata.mode. */
  mode?: 'turn-loop' | 'batch-trajectory' | 'batch-point';
  /** Captured leader display name for the gallery card. */
  actorName?: string;
  aiAuthorship?: ActorAuthorship;
  /** Captured leader archetype for the gallery card. */
  actorArchetype?: string;
  /** UUID shared by all runs from one Quickstart submission. Set when the
   *  /setup handler dispatches to runBatchSimulations or when an explicit
   *  Quickstart `quickstart.bundleId` is passed. Older runs persisted
   *  before this column was added are bundle-less and render as solo
   *  cards in the LIBRARY. */
  bundleId?: string;
  /** Sampled trajectory values (typically 8 points) for the
   *  SmallMultiplesGrid cell sparkline in the Compare view. Computed
   *  from `artifact.trajectory.points` at insert time via
   *  `extractSummaryTrajectory`. Empty for batch-point runs. */
  summaryTrajectory?: number[];
  /**
   * The metric `summaryTrajectory` samples ("population", else "morale",
   * "crew", "health" or the first the artifact records), from
   * `summaryMetric` at insert time. Undefined for a run recorded before it
   * was kept, and where no trajectory was sampled.
   */
  summaryMetric?: string;
  /**
   * Session-store id the run's events were saved under by the
   * broadcast handler's autoSaveOnComplete pass. Populated
   * asynchronously after insert via `linkSessionId` because the
   * sessionStore.saveSession call lives outside this insert handler.
   * Undefined for legacy runs that predate the link wire-up, runs
   * whose save failed or was skipped (below-min-turns), and runs
   * inserted by code paths that bypass the broadcast handler
   * entirely (CLI batch runs, replay-only flows). Surfaces on the
   * Library row's "Copy viz share link" button — enabled when set.
   */
  sessionId?: string;
  /**
   * The key `/setup` minted for the launch (`launchRunKey`), which the
   * saved replay keeps as its `runKey` and the browser's copy keeps too,
   * so the three name one run alike. Absent on records written before it.
   */
  runKey?: string;
  /** The turns this leader completed: one trajectory point a turn. */
  turns?: number;
  /** How this leader's run ended: whole, stopped by its visitor, or failed on a provider error. */
  endState?: 'completed' | 'stopped' | 'failed';
  /**
   * The leader the launch's verdict named, the first of its ranking from
   * three leaders up, or `''` for a pair judged a tie. Written when the
   * verdict comes, on every record of the launch; absent until then and
   * for a run that got none.
   */
  winner?: string;
}

export function createRunRecord(input: Omit<RunRecord, 'runId' | 'createdAt'>): RunRecord {
  return {
    runId: `run_${randomUUID()}`,
    createdAt: new Date().toISOString(),
    ...input,
  };
}

export function hashActorConfig(input: unknown): string {
  return `leaders:${createHash('sha256').update(JSON.stringify(input)).digest('hex').slice(0, 12)}`;
}

/** Returns a public copy of a run record without its server file path. */
export function publicRunRecord(record: RunRecord): Omit<RunRecord, 'artifactPath'> {
  const { artifactPath, ...publicRecord } = record;
  void artifactPath;
  return publicRecord;
}

/** Returns an artifact copy without its output path, preserving the original for recording. */
export function withoutOutputPath(artifact: RunArtifact): RunArtifact {
  const ext = artifact.scenarioExtensions as Record<string, unknown> | undefined;
  if (!ext || typeof ext !== 'object') return { ...artifact };
  const { outputPath, ...rest } = ext;
  void outputPath;
  return { ...artifact, scenarioExtensions: rest as RunArtifact['scenarioExtensions'] };
}

/**
 * An artifact as a run's stream carries it on a `result` frame: without its
 * output path, and without the trace of each forge, which the same stream
 * already sent on that forge's `forge_attempt` event. A run's stream is held
 * in memory, saved as the run's session and kept by the visitor's browser, so
 * each trace is in it once. The artifact file keeps them.
 */
export function artifactOnStream(artifact: RunArtifact): RunArtifact {
  const copy = withoutOutputPath(artifact);
  const ext = copy.scenarioExtensions as { paracosmInternal?: { forgeAttempts?: unknown } } | undefined;
  const forges = ext?.paracosmInternal?.forgeAttempts;
  if (!ext || !Array.isArray(forges)) return copy;
  const forgeAttempts = forges.map((forge: unknown) => {
    if (!forge || typeof forge !== 'object' || !('trace' in forge)) return forge;
    const { trace, ...kept } = forge;
    void trace;
    return kept;
  });
  return {
    ...copy,
    scenarioExtensions: { ...ext, paracosmInternal: { ...ext.paracosmInternal, forgeAttempts } } as RunArtifact['scenarioExtensions'],
  };
}

/** Resolve the same assignments as the runner without exposing its credentials. */
export function resolveRunProvenance(
  options: Parameters<typeof resolveSimulationRouting>[0],
  env: NodeJS.ProcessEnv,
): RunProvenance {
  try {
    return makeRunProvenance({ ...resolveSimulationRouting(options, env, true).models });
  } catch (error) {
    // Keep admitting runs as before. A missing key is reported by the runner.
    if (error instanceof ProviderKeyMissingError) return makeRunProvenance({});
    throw error;
  }
}

/** Read a validated mark from recorded metadata. */
export function readRunProvenance(value: unknown): RunProvenance | undefined {
  return RunProvenanceSchema.safeParse(value).data;
}

/** Derive provenance from a recorded frame or the assignments it retained. */
export function recordedFrameProvenance(data: unknown): RunProvenance | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const frame = data as { provenance?: unknown; artifact?: { provenance?: unknown }; config?: { models?: Record<string, unknown> } };
  const known = readRunProvenance(frame.provenance) ?? readRunProvenance(frame.artifact?.provenance);
  if (known) return known;

  const models: Record<string, string> = {};
  for (const role of ['commander', 'departments', 'judge', 'director', 'agentReactions']) {
    const value = frame.config?.models?.[role];
    if (typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/.test(value)) models[role] = value;
  }
  return Object.keys(models).length > 0 ? makeRunProvenance(models) : undefined;
}

/** The provenance preserved in a stored sequence, when it recorded any. */
export function recordedRunProvenance(frames: Iterable<string>): RunProvenance | undefined {
  for (const frame of frames) {
    const line = frame.split('\n', 2)[1];
    if (!line?.startsWith('data: ')) continue;
    try {
      const provenance = recordedFrameProvenance(JSON.parse(line.slice(6)));
      if (provenance) return provenance;
    } catch { /* Historical frame has no readable payload. */ }
  }
  return undefined;
}

/** Add provenance without changing the SSE event name or frame delimiters. */
export function withRunProvenance(frame: string, provenance: RunProvenance): string {
  return frame.replace(/^data: ([^\r\n]*)/m, (line, raw: string) => {
    try {
      const data: unknown = JSON.parse(raw);
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        return `data: ${JSON.stringify({ ...data, provenance })}`;
      }
    } catch { /* Keep unreadable historical frames as stored. */ }
    return line;
  });
}

/** Projects the artifact in a stored result frame before it is sent to a caller. */
export function publicResultFrame(frame: string): string {
  if (!frame.startsWith('event: result\n')) return frame;
  return frame.split('\n').map(line => {
    if (!line.startsWith('data: ')) return line;
    try {
      const data = JSON.parse(line.slice(6));
      if (!data?.artifact || typeof data.artifact !== 'object') return line;
      return `data: ${JSON.stringify({ ...data, artifact: withoutOutputPath(data.artifact) })}`;
    } catch {
      return line;
    }
  }).join('\n');
}

/**
 * A stored `active_scenario` frame without the brief (`seedText`) the run
 * was compiled from; any other frame as it is.
 */
export function withoutBrief(frame: string): string {
  if (!frame.startsWith('event: active_scenario\n')) return frame;
  return frame.split('\n').map(line => {
    if (!line.startsWith('data: ')) return line;
    try {
      const data = JSON.parse(line.slice(6));
      if (!data || typeof data !== 'object' || !('seedText' in data)) return line;
      return `data: ${JSON.stringify({ ...data, seedText: null })}`;
    } catch {
      return line;
    }
  }).join('\n');
}

/**
 * Run records with the session link (`sessionId`) left out where the
 * session store no longer holds that session, so no record offers a replay
 * link that answers 404. Without `savedSessionIds` the records are as given.
 */
export async function withSavedSessionLinks<T extends { sessionId?: string }>(
  records: readonly T[],
  savedSessionIds: ((ids: readonly string[]) => Promise<ReadonlySet<string>>) | undefined,
): Promise<T[]> {
  if (!savedSessionIds) return [...records];
  const linked = records.map(r => r.sessionId).filter((id): id is string => typeof id === 'string' && id.length > 0);
  if (linked.length === 0) return [...records];
  const saved = await savedSessionIds(linked);
  return records.map(record => {
    if (!record.sessionId || saved.has(record.sessionId)) return record;
    const { sessionId, ...rest } = record;
    void sessionId;
    return rest as unknown as T;
  });
}
