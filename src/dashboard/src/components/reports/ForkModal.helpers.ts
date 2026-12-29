/**
 * Pure helpers for the ForkModal (Tier 2 Spec 2B). Unit-tested in
 * isolation; the modal component is a thin wrapper that wires user
 * input to these functions and to the fork-POST to `/setup`.
 *
 * @module reports/ForkModal.helpers
 */
import type { ScenarioPackage, ActorInput } from '../../../../engine/types.js';
import { actorForLaunch } from '../../run-payload.js';

function normalizeHexacoProfile(hexaco: Record<string, number>): NonNullable<ActorInput['hexaco']> {
  const readTrait = (trait: keyof NonNullable<ActorInput['hexaco']>) => {
    const value = hexaco[trait];
    return Number.isFinite(value) ? value : 0.5;
  };
  return {
    openness: readTrait('openness'),
    conscientiousness: readTrait('conscientiousness'),
    extraversion: readTrait('extraversion'),
    agreeableness: readTrait('agreeableness'),
    emotionality: readTrait('emotionality'),
    honestyHumility: readTrait('honestyHumility'),
  };
}

/**
 * Build the leader list shown in the fork modal's picker: the run's own
 * leaders first, then the scenario's preset leaders, then any more leaders
 * the caller passes in. Each name stands once, its first entry kept. A scenario compiled from a what-if has no presets, so its run's
 * leaders are the only ones it can be forked with.
 *
 * Preset leaders lack a `unit` field in the scenario JSON; we fill
 * it with "Forked Branch" so the forked run has a stable display
 * label. Callers can edit or replace the unit before POST if the
 * modal exposes that field.
 *
 * @param scenario Currently-active scenario.
 * @param sessionCustoms Extra leaders the user built this session.
 * @param runLeaders The leaders of the run being forked.
 * @returns Array of {@link ActorInput}. Empty when scenario has
 *   no presets and no customs were supplied.
 */
export function resolveLeaderPresets(
  scenario: ScenarioPackage,
  sessionCustoms: ActorInput[] = [],
  runLeaders: ActorInput[] = [],
): ActorInput[] {
  const presetLeaders = (scenario.presets?.[0]?.leaders ?? []).map(leader => ({
    ...leader,
    unit: 'Forked Branch',
    hexaco: normalizeHexacoProfile(leader.hexaco),
    ...(leader.aiAuthorship ? { aiAuthorship: { ...leader.aiAuthorship, fields: leader.aiAuthorship.fields.filter(field => field !== 'unit') } } : {}),
  }));
  // A run's leader the presets also hold is the preset's own record, with its written orders and
  // authorship. A run's leader on another trait model is offered with its own trait profile. A run's
  // leader with neither a HEXACO nor a trait profile is not offered: its traits would be made up.
  const presetByName = new Map(presetLeaders.map(leader => [leader.name, leader]));
  const own = runLeaders.flatMap((leader): ActorInput[] => {
    // The unit is the fork's own, so it is no field the run's author wrote.
    const authored = leader.aiAuthorship ? { aiAuthorship: { ...leader.aiAuthorship, fields: leader.aiAuthorship.fields.filter(field => field !== 'unit') } } : {};
    const preset = presetByName.get(leader.name);
    if (preset) return [preset.aiAuthorship ? preset : { ...preset, ...authored }];
    if (leader.hexaco) return [{ ...leader, ...authored, unit: 'Forked Branch', hexaco: normalizeHexacoProfile(leader.hexaco as unknown as Record<string, number>) }];
    return leader.traitProfile ? [{ ...leader, ...authored, unit: 'Forked Branch' }] : [];
  });
  const seen = new Set<string>();
  return [...own, ...presetLeaders, ...sessionCustoms]
    .filter(leader => {
      if (seen.has(leader.name)) return false;
      seen.add(leader.name);
      return true;
    })
    .map(actorForLaunch);
}

/** A trait's value: a finite number. */
function isTraitValue(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** A recorded trait map, or undefined when it holds no trait or a value that is not one. */
function readTraits(value: unknown): Record<string, number> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const entries = Object.entries(value as Record<string, unknown>);
  return entries.length > 0 && entries.every(([, trait]) => isTraitValue(trait)) ? Object.fromEntries(entries) as Record<string, number> : undefined;
}

/**
 * The leaders of the run a fork starts from, as the fork dialog offers them:
 * the parent's own leader first, then each other leader of its run, each read
 * from the leader its own artifact records (`scenarioExtensions.paracosmInternal.leader`)
 * with its written orders, its authorship, its trait profile and the HEXACO
 * traits it started with. Each name stands once, its first entry kept.
 *
 * @param parent The artifact the fork starts from.
 * @param run Every leader's artifact of the parent's run (each leader of a run writes its own).
 * @returns The run's leaders, or an empty array when no artifact records one.
 */
export function parentRunLeaders(parent: { scenarioExtensions?: unknown }, run: Array<{ scenarioExtensions?: unknown }> = []): ActorInput[] {
  const seen = new Set<string>();
  return [parent, ...run].flatMap(artifact => recordedLeader(artifact)).filter(leader => {
    if (seen.has(leader.name)) return false;
    seen.add(leader.name);
    return true;
  });
}

/**
 * The leader one artifact records. A record with no starting HEXACO traits
 * lends the ones it holds, unless it holds a trait profile, whose HEXACO view
 * is a projection. An artifact that records no leader lends none.
 */
function recordedLeader(artifact: { scenarioExtensions?: unknown }): ActorInput[] {
  const extensions = artifact.scenarioExtensions as { paracosmInternal?: { leader?: unknown } } | undefined;
  const record = extensions?.paracosmInternal?.leader as Record<string, unknown> | undefined;
  if (!record || typeof record !== 'object') return [];
  const { name, archetype, unit, instructions, aiAuthorship, traitProfile } = record;
  if (typeof name !== 'string' || !name.trim()) return [];
  const profile = traitProfile as { modelId?: unknown; traits?: unknown } | undefined;
  const profileTraits = readTraits(profile?.traits);
  const recordedProfile = typeof profile?.modelId === 'string' && profileTraits
    ? { modelId: profile.modelId, traits: profileTraits } : undefined;
  const hexaco = readTraits(record.hexacoBaseline) ?? (recordedProfile ? undefined : readTraits(record.hexaco));
  const authorship = aiAuthorship as { model?: unknown; fields?: unknown } | undefined;
  return [{
    name,
    archetype: typeof archetype === 'string' ? archetype : '',
    unit: typeof unit === 'string' ? unit : '',
    ...(hexaco ? { hexaco: hexaco as unknown as NonNullable<ActorInput['hexaco']> } : {}),
    ...(recordedProfile ? { traitProfile: recordedProfile as NonNullable<ActorInput['traitProfile']> } : {}),
    ...(typeof instructions === 'string' && instructions.trim() ? { instructions } : {}),
    ...(typeof authorship?.model === 'string' && Array.isArray(authorship.fields) && authorship.fields.every(field => typeof field === 'string')
      ? { aiAuthorship: { model: authorship.model, fields: authorship.fields as string[] } } : {}),
  }];
}

/** Per-turn cost envelope in USD. Rough numbers anchored to the
 *  paracosm README "Cost envelope" table and updated as models shift;
 *  OpenAI economy is the mean of the four hosted demo runs measured on
 *  30 October and 1 November 2026 (0.59 USD over 6 turns).
 *  Used only for the fork modal's display-estimate; not billing-grade. */
const PER_TURN_COST: Record<'openai' | 'anthropic', Record<'quality' | 'economy', number>> = {
  openai: { quality: 0.3, economy: 0.1 },
  anthropic: { quality: 0.75, economy: 0.6 },
};

/**
 * Estimate the total LLM cost of running a forked branch from
 * `fromTurn` to `maxTurns`. Resolves per-turn cost against the
 * `PER_TURN_COST` table, rounds up to the nearest dime.
 *
 * @returns Display string like "~$0.60" or "~$4.50". Not a
 *   commitment; real cost depends on events, forged tools,
 *   schema-retry incidents, etc.
 */
export function estimateForkCost(
  fromTurn: number,
  maxTurns: number,
  costPreset: 'quality' | 'economy',
  provider: string,
): string {
  const turnsRemaining = Math.max(0, maxTurns - fromTurn);
  // Only OpenAI's and Anthropic's runs have measured envelopes; a model on
  // this computer costs nothing, any other provider an amount not measured.
  if (provider === 'ollama') return '$0.00 (local model)';
  const envelope = provider === 'openai' || provider === 'anthropic' ? PER_TURN_COST[provider] : undefined;
  if (!envelope) return 'not measured for this provider';
  const perTurn = envelope[costPreset];
  const total = turnsRemaining * perTurn;
  const rounded = Math.ceil(total * 10) / 10;
  return `~$${rounded.toFixed(2)}`;
}

type CustomEvent = { turn: number; title: string; description: string };

/** Whether a non-empty custom-event line will be used by the fork. */
export type CustomEventLine =
  | { lineNumber: number; status: 'used'; event: CustomEvent }
  | { lineNumber: number; status: 'before-fork' | 'after-fork'; turn: number }
  | { lineNumber: number; status: 'same-turn'; turn: number; firstLineNumber: number }
  | { lineNumber: number; status: 'malformed' };

function parseCustomEventLine(line: string): CustomEvent | undefined {
  const match = /^(\d+)\s*:\s*([^:]+?)\s*:\s*(.+)$/.exec(line);
  if (!match) return undefined;
  const title = match[2].trim();
  if (!title) return undefined;
  return { turn: parseInt(match[1], 10), title, description: match[3].trim() };
}

/**
 * Parse lines in `turn: title: description` form into the event payload for
 * `/setup`. Use {@link inspectCustomEventLines} for line-by-line feedback
 * and the playable turn range.
 */
export function parseCustomEvents(input: string): CustomEvent[] {
  return input.split('\n').flatMap(rawLine => {
    const event = parseCustomEventLine(rawLine.trim());
    return event ? [event] : [];
  });
}

/**
 * Inspect each non-empty line against the turns the fork will play,
 * from the turn after its snapshot through the final turn, inclusive.
 * With `onePerTurn` (a fork on the hosted demo's keys, see
 * {@link forkRunLimits}), a later line for a turn that an earlier usable
 * line already holds is `same-turn`: the run keeps the first.
 */
export function inspectCustomEventLines(
  input: string,
  atTurn: number,
  maxTurns: number,
  { onePerTurn = false }: { onePerTurn?: boolean } = {},
): CustomEventLine[] {
  const lines: CustomEventLine[] = [];
  const firstLineOfTurn = new Map<number, number>();
  for (const [index, rawLine] of input.split('\n').entries()) {
    const line = rawLine.trim();
    if (!line) continue;
    const lineNumber = index + 1;
    const event = parseCustomEventLine(line);
    if (!event) {
      lines.push({ lineNumber, status: 'malformed' });
    } else if (event.turn <= atTurn) {
      lines.push({ lineNumber, status: 'before-fork', turn: event.turn });
    } else if (event.turn > maxTurns) {
      lines.push({ lineNumber, status: 'after-fork', turn: event.turn });
    } else if (onePerTurn && firstLineOfTurn.has(event.turn)) {
      const firstLineNumber = firstLineOfTurn.get(event.turn) ?? lineNumber;
      lines.push({ lineNumber, status: 'same-turn', turn: event.turn, firstLineNumber });
    } else {
      firstLineOfTurn.set(event.turn, lineNumber);
      lines.push({ lineNumber, status: 'used', event });
    }
  }
  return lines;
}

/** The snapshots a saved run holds for replay alone (#235); a fork branches from `kernelSnapshotsPerTurn`. */
const REPLAY_ONLY_SNAPSHOTS = new Set(['kernelSnapshotAtStart', 'kernelSnapshotsAfterProgression']);

/** The run's own record in an artifact without the trace of each forge, which a fork does not read. */
function withoutTraces(internal: unknown): unknown {
  const forges = (internal as { forgeAttempts?: unknown } | null | undefined)?.forgeAttempts;
  if (!Array.isArray(forges)) return internal;
  return {
    ...(internal as Record<string, unknown>),
    forgeAttempts: forges.map((forge: unknown) => {
      if (!forge || typeof forge !== 'object') return forge;
      const { trace, ...kept } = forge as Record<string, unknown>;
      void trace;
      return kept;
    }),
  };
}

/**
 * The parent run as the fork posts it to `/setup`: without the snapshots
 * only replay reads, and without the code, the tests and the judge's words
 * of the tools it forged. The snapshots hold one more kernel snapshot than
 * the turns, each about the size of an end-of-turn one, and the server
 * refuses a request body over its limit (5 MiB unless
 * `MAX_REQUEST_BODY_BYTES` sets another). The run the page holds keeps them.
 */
export function forkParentForPost<T extends { scenarioExtensions?: unknown }>(parent: T): T {
  const ext = parent.scenarioExtensions;
  if (!ext || typeof ext !== 'object') return parent;
  const kept = Object.fromEntries(Object.entries(ext as Record<string, unknown>)
    .filter(([key]) => !REPLAY_ONLY_SNAPSHOTS.has(key))
    .map(([key, value]) => [key, key === 'paracosmInternal' ? withoutTraces(value) : value]));
  return { ...parent, scenarioExtensions: kept };
}

/** The parts of a parent run the fork controls read. */
export interface ForkParent {
  trajectory?: { timepoints?: unknown[] };
  scenarioExtensions?: unknown;
}

function snapshotTurns(parent: ForkParent): number[] {
  const snaps = (parent.scenarioExtensions as { kernelSnapshotsPerTurn?: Array<{ turn?: unknown }> } | undefined)
    ?.kernelSnapshotsPerTurn;
  return Array.isArray(snaps)
    ? snaps.map(s => s?.turn).filter((t): t is number => typeof t === 'number' && Number.isFinite(t))
    : [];
}

/**
 * The parent run's final turn: the absolute turn a fork posts to
 * `/setup` as `turns`. Snapshots carry absolute turn numbers, so the
 * last snapshot's turn decides; the trajectory's timepoint count only
 * when it is larger, then 6. A forked run's trajectory holds only the
 * turns it ran (turns 4 to 6 of a fork at turn 3 give 3 timepoints), so
 * the count alone put its final turn at 3.
 */
export function forkFinalTurn(parent: ForkParent): number {
  const points = parent.trajectory?.timepoints?.length ?? 0;
  const turns = snapshotTurns(parent);
  const last = Math.max(points, ...turns);
  return last > 0 ? last : 6;
}

/** What the server's `/admin-config` says about who pays for a fork and its turn cap. */
export interface ForkServer {
  hostedDemo?: boolean;
  demoCaps?: { maxTurns?: number };
}

/**
 * The last turn a fork plays and whether a turn keeps one custom event.
 * Reports posts a fork with no provider key, so on the hosted demo the host
 * pays and `/setup` applies the demo caps (`applyDemoCaps`): the fork ends
 * at the smaller of the parent's final turn and the turn cap, and each turn
 * keeps its first custom event. Elsewhere the fork plays through the
 * parent's final turn and keeps every event.
 */
export function forkRunLimits(parent: ForkParent, server?: ForkServer): { finalTurn: number; onePerTurn: boolean } {
  const finalTurn = forkFinalTurn(parent);
  if (server?.hostedDemo !== true) return { finalTurn, onePerTurn: false };
  const cap = server.demoCaps?.maxTurns;
  const capped = typeof cap === 'number' && Number.isInteger(cap) && cap > 0 ? Math.min(finalTurn, cap) : finalTurn;
  return { finalTurn: capped, onePerTurn: true };
}

/**
 * Whether the Reports tab offers a fork at `turn`: the parent holds a
 * snapshot for it, and a turn is left to run after it. A fork at the
 * final turn posts `turns` equal to its fork turn, which `/setup`
 * refuses, so the control is not shown there; on the hosted demo the
 * final turn is the one {@link forkRunLimits} gives.
 */
export function canForkAtTurn(parent: ForkParent, turn: number, server?: ForkServer): boolean {
  return snapshotTurns(parent).includes(turn) && turn < forkRunLimits(parent, server).finalTurn;
}
