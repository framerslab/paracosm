import { artifactOnStream } from '../server/services/run-record.js';
import { DEFAULT_KEY_PERSONNEL, type NormalizedSimulationConfig } from './sim-config.js';
import { marsScenario } from '../engine/scenarios/index.js';
import { apiKeyForProvider } from '../engine/provider/credentials.js';
import { generateValidatedObject, type ValidatedObjectOptions } from '../llm/generateValidatedObject.js';
import type { ZodType } from 'zod';
import type { ActorConfig } from '../runtime/orchestrator/index.js';
import { VerdictSchema, CohortVerdictSchema } from '../runtime/validators/verdict.js';
import type { ScenarioPackage } from '../engine/types.js';
import {
  cardRows,
  differingStateRows,
  formatScoreTable,
  formatStateTable,
  scenarioScoreRows,
  verdictWords,
  type ScoreRow,
  type VerdictWords,
} from './verdict-scores.js';
import { resolveVerdictModel } from '../runtime/economics/economics-profile.js';
import { traceShareOf } from '../runtime/orchestrator/forge-trace.js';
import { verdictCost, type CallUsage } from '../runtime/economics/cost-tracker.js';
import { MODEL_PRICING } from '../runtime/economics/pricing.js';
import { providerFacts } from '../engine/provider/providers.js';

/**
 * Largest cohort that gets a full LLM-ranked verdict. Past this size
 * the prompt + response token budget explodes and the dashboard
 * auto-switches to the constellation view anyway, so the per-actor
 * ranking stops being load-bearing. For N > MAX_COHORT_VERDICT_N the
 * batch runner skips the verdict call entirely and the dashboard
 * surfaces the group-median deltas via the constellation surface.
 */
const MAX_COHORT_VERDICT_N = 50;

/** What a summary line says when the artifact holds nothing to fill it. */
const NOT_RECORDED = 'not recorded in this run';

/**
 * The tools a finished run forged. A forge attempt the reviewers rejected
 * stays in the artifact's toolbox flagged `approved: false`, and it is no
 * tool of the run's.
 */
function forgedToolsOf(result: any): any[] {
  return (result.forgedTools ?? []).filter((tool: any) => tool.approved !== false);
}

/**
 * How many tools a finished run forged, or undefined when its artifact
 * does not record them. `buildRunArtifact` drops an empty `forgedTools`
 * list, so a turn-loop run that forged nothing answers from the count
 * the orchestrator keeps under `paracosmInternal`.
 */
export function runToolCount(result: any): number | undefined {
  return result.forgedTools
    ? forgedToolsOf(result).length
    : result.scenarioExtensions?.paracosmInternal?.totalToolsForged;
}

/**
 * A tool's name or department as one bounded field of the prompt. A
 * department's model writes both, and neither may open a line of its own
 * in the text the judge reads.
 */
function promptField(value: unknown): string {
  return String(value).replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, 120);
}

/**
 * One toolbox entry for the prompt. A live run's entries carry
 * `firstForgedDepartment` and `reuseCount`; an artifact written to the
 * public `ForgedToolSummarySchema` carries `department` alone.
 */
function formatTool(tool: any): string {
  const department = tool.firstForgedDepartment ?? tool.department;
  const details = [
    ...(department ? [promptField(department)] : []),
    ...(tool.reuseCount === undefined ? [] : [`reused ${tool.reuseCount}x`]),
  ];
  const name = promptField(tool.name);
  return details.length > 0 ? `${name}(${details.join(', ')})` : name;
}

/**
 * Per-actor summary used by both the pair verdict and the cohort
 * verdict prompt builders. Pulled out of the original inline
 * `formatLeader` closure so the cohort runner can reuse it without
 * duplicating the cause-of-death rollup + tool-ledger math.
 *
 * Reads the RunArtifact as `buildRunArtifact` writes it: `forgedTools`,
 * `citations`, `cost.totalUSD`, and the kernel's event log, which only
 * `scenarioExtensions.paracosmInternal.finalState` holds. A line the
 * artifact cannot fill says so, so the judge never reads an absent
 * field as a zero.
 *
 * @param label leading label for this actor in the prompt ("LEADER A",
 *              "#3 Captain Reyes", etc.)
 * @param leader actor config (carries HEXACO + archetype + unit)
 * @param result completed RunArtifact for this actor
 * @param words the scenario's nouns
 *
 * The final scores are not in this block: the verdict prompts carry
 * them side by side for every actor (see `verdict-scores.ts`).
 */
function formatActorSummary(
  label: string,
  leader: ActorConfig,
  result: any,
  words: VerdictWords,
): string {
  const fp = result.fingerprint ?? {};
  const internal = result.scenarioExtensions?.paracosmInternal;

  const eventLog = internal?.finalState?.eventLog;
  let mortality = NOT_RECORDED;
  if (eventLog) {
    const deathEvents = eventLog.filter((e: any) => e.type === 'death');
    const causeCounts: Record<string, number> = {};
    for (const d of deathEvents) {
      const raw = (d.cause as string | undefined) ?? 'unknown';
      const key = raw.startsWith('accident:') ? 'accident' : raw;
      causeCounts[key] = (causeCounts[key] ?? 0) + 1;
    }
    const causeSummary = Object.keys(causeCounts).length > 0
      ? Object.entries(causeCounts).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(', ')
      : 'no deaths';
    mortality = `${deathEvents.length} ${words.population} died (${causeSummary})`;
  }

  const toolCount = runToolCount(result);
  const tools = toolCount === undefined
    ? `tools forged ${NOT_RECORDED}`
    : `${toolCount} unique tools forged${fp.innovation ? ` (${fp.innovation})` : ''}`;
  const citationCount = result.citations?.length ?? internal?.totalCitations;
  const citations = `citations ${citationCount ?? NOT_RECORDED}`;
  const forged = forgedToolsOf(result);
  // Only reuse counts can rank the tools: without them the line lists the
  // first five and says it holds no ranking.
  const ranked = forged.some((tool: any) => tool.reuseCount !== undefined);
  const listed = (ranked ? [...forged].sort((a: any, b: any) => (b.reuseCount ?? 0) - (a.reuseCount ?? 0)) : forged)
    .slice(0, 5)
    .map(formatTool)
    .join('; ');
  const toolLine = listed
    ? `  ${ranked ? 'Top tools' : `Tools (reuse ${NOT_RECORDED})`}: ${listed}`
    : toolCount === 0 ? '  No tools forged' : `  Top tools: ${NOT_RECORDED}`;

  const cost = result.cost;
  const costLine = cost?.totalUSD === undefined
    ? NOT_RECORDED
    : `$${cost.totalUSD.toFixed(4)}${cost.llmCalls === undefined ? '' : ` over ${cost.llmCalls} LLM calls`}`;

  return [
    `${label}: ${leader.name} "${leader.archetype}"${leader.unit ? ` (${leader.unit})` : ''}`,
    // Optional-chain every HEXACO axis so actors using the ai-agent
    // (or any other) trait model — where `leader.hexaco` is undefined
    // because the profile lives under `traitProfile` instead — don't
    // crash the verdict prompt builder with a TypeError. Falls back
    // to 0.50 (the schema default) so the prompt still carries a
    // structurally complete HEXACO line for the LLM to reason from.
    `  HEXACO: O${(leader.hexaco?.openness ?? 0.5).toFixed(2)} C${(leader.hexaco?.conscientiousness ?? 0.5).toFixed(2)} E${(leader.hexaco?.extraversion ?? 0.5).toFixed(2)} A${(leader.hexaco?.agreeableness ?? 0.5).toFixed(2)} Em${(leader.hexaco?.emotionality ?? 0.5).toFixed(2)} HH${(leader.hexaco?.honestyHumility ?? 0.5).toFixed(2)}`,
    `  Mortality: ${mortality}`,
    `  Innovation: ${tools}, ${citations}`,
    toolLine,
    `  Fingerprint: ${fp.summary || NOT_RECORDED}`,
    `  Cost: ${costLine}`,
  ].join('\n');
}

/**
 * SSE broadcast contract. The optional `actorId` lets per-actor
 * subscribers (`/events?actor=<id>`) filter to one leader's stream
 * without parsing every payload server-side. Callers emitting global
 * events (status, active_scenario, complete, sim_aborted, verdict)
 * omit it; per-actor callers (sim, sim_error, result) pass the
 * leader's name so the filter can match.
 */
export type BroadcastFn = (event: string, data: unknown, actorId?: string) => void;

/**
 * A leader as the run's opening frames name it: who they are, their HEXACO
 * scores, the orders they run on and, for a leader on another trait model,
 * that model's profile. Watch's leader card reads the orders and the scores
 * from here, so a run shows them from its first frame.
 */
function rosterEntry(leader: ActorConfig) {
  return {
    name: leader.name,
    archetype: leader.archetype,
    unit: leader.unit,
    hexaco: leader.hexaco,
    aiAuthorship: leader.aiAuthorship,
    ...(typeof leader.instructions === 'string' && leader.instructions.trim() ? { instructions: leader.instructions } : {}),
    ...(leader.traitProfile ? { traitProfile: { modelId: leader.traitProfile.modelId, traits: { ...leader.traitProfile.traits } } } : {}),
  };
}

/**
 * Derive a stable kebab-case tag for a leader from archetype, name, and
 * (last-resort) index. Hardened against missing/non-string fields so a
 * sparse LLM-generated actor never crashes the runner with a bare
 * `archetype.toLowerCase()` TypeError. Used for SSE leader tags, runId
 * prefixes, and per-leader artifact filenames.
 */
export function leaderTag(
  leader: { archetype?: unknown; name?: unknown },
  index: number,
): string {
  const archetype = typeof leader.archetype === 'string' ? leader.archetype : '';
  const name = typeof leader.name === 'string' ? leader.name : '';
  const fromArchetype = archetype.toLowerCase().replace(/^the\s+/, '').replace(/\s+/g, '-');
  if (fromArchetype) return fromArchetype;
  const fromName = name.toLowerCase().replace(/\s+/g, '-');
  if (fromName) return fromName;
  return `leader-${index}`;
}

/** Options the server hands each runner along with the run's config. */
export interface RunnerOptions {
  /**
   * The directory each leader's output file is written to. Omitted, the
   * orchestrator writes to `PARACOSM_OUTPUT_DIR` from `process.env`,
   * else `<cwd>/output`. The server passes its runs directory.
   */
  outputDir?: string;
  /**
   * The environment each leader's web search reads a search key from when
   * the run's config names none; see the orchestrator's `searchEnv`.
   * Omitted, `process.env`.
   */
  searchEnv?: NodeJS.ProcessEnv;
}

export async function runPairSimulations(
  simConfig: NormalizedSimulationConfig,
  broadcast: BroadcastFn,
  /**
   * Optional cancellation signal. When the server's disconnect watchdog
   * trips (all SSE clients gone + grace period expired), it aborts this
   * signal. Both leaders' runSimulation calls check it at turn
   * boundaries and short-circuit cleanly, emitting a `sim_aborted`
   * event and returning partial results. The event buffer is preserved
   * so a returning user sees everything up to the cancel point.
   */
  signal?: AbortSignal,
  /**
   * Scenario to run. Defaults to Mars Genesis when omitted so CLI
   * callers that don't thread a scenario still work. The server path
   * passes the currently-active scenario (set by /compile or
   * /scenario/switch) so custom-compiled scenarios (e.g. "Brain Sim")
   * actually get their own hooks + labels run instead of silently
   * falling back to Mars while the page title shows the custom name.
   */
  scenario: ScenarioPackage = marsScenario,
  /**
   * Optional callback fired after each leader's artifact completes.
   * server-app uses this to insert a RunRecord per artifact into
   * the SQLite run-history store. Failures inside the callback are
   * caught and logged so a failing handler does not break the run.
   */
  onArtifact?: (artifact: import('../engine/schema/index.js').RunArtifact, leader: import('../runtime/orchestrator/index.js').ActorConfig) => void | Promise<void>,
  runnerOptions: RunnerOptions = {},
  /** Optional engine implementation; defaults to the runtime orchestrator. */
  runSimulationImpl?: typeof import('../runtime/orchestrator/index.js').runSimulation,
): Promise<void> {
  const { actors, turns, seed, startTime, liveSearch, customEvents } = simConfig;
  broadcast('status', { phase: 'starting', maxTurns: turns, customEvents });

  const runSimulation = runSimulationImpl ?? (await import('../runtime/orchestrator/index.js')).runSimulation;
  // Per-actor SSE channels: pull leader from each event so subscribers
  // on /events?actor=<leaderName> can filter the stream server-side.
  // Orchestrator emits events with `{ type, leader: leader.name, data }`
  // (see runtime/orchestrator.ts:514), so the leader field is always
  // present on per-actor events.
  const onEvent = (event: unknown) => {
    const leader = (event as { leader?: string } | null)?.leader;
    broadcast('sim', event, leader);
  };
  broadcast('status', {
    phase: 'parallel',
    actors: actors.map(rosterEntry),
  });

  console.log(`  Running: ${actors[0].name} vs ${actors[1].name} | ${turns} turns | seed ${seed}\n`);

  const results = await Promise.allSettled(actors.map((leader, index) => {
    const tag = leaderTag(leader, index);
    return runSimulation(leader, simConfig.keyPersonnel ?? DEFAULT_KEY_PERSONNEL, {
      maxTurns: turns,
      seed,
      startTime,
      timePerTurn: simConfig.timePerTurn,
      liveSearch,
      activeDepartments: simConfig.activeDepartments,
      onEvent,
      onTurnOpening: opening => broadcast('status', { phase: 'turn-opening', leader: leader.name, opening }, leader.name),
      customEvents,
      provider: simConfig.provider,
      models: simConfig.models,
      economics: simConfig.economics,
      initialPopulation: simConfig.initialPopulation,
      startingResources: simConfig.startingResources,
      startingPolitics: simConfig.startingPolitics,
      execution: simConfig.execution,
      scenario,
      signal,
      captureSnapshots: simConfig.captureSnapshots ?? false,
      apiKey: simConfig.apiKey,
      anthropicKey: simConfig.anthropicKey,
      stayOnProvider: simConfig.stayOnProvider,
      ...(simConfig.baseUrl ? { baseUrl: simConfig.baseUrl } : {}),
      serperKey: simConfig.serperKey,
      firecrawlKey: simConfig.firecrawlKey,
      tavilyKey: simConfig.tavilyKey,
      cohereKey: simConfig.cohereKey,
      outputDir: runnerOptions.outputDir,
      searchEnv: runnerOptions.searchEnv,
    }).then(async result => {
      broadcast('result', {
        leader: tag,
        summary: {
          population: result.finalState?.metrics?.population,
          morale: result.finalState?.metrics?.morale,
          toolsForged: runToolCount(result) ?? 0,
          citations: result.citations?.length ?? 0,
        },
        fingerprint: result.fingerprint ?? null,
        // Spec 2B bridge: emit the full artifact on result when
        // snapshot capture was on so the dashboard can fork from it
        // without reconstructing from the event stream. Skipped when
        // captureSnapshots is off to keep the SSE payload lean on
        // hosted-demo runs that don't need fork capability.
        artifact: simConfig.captureSnapshots ? artifactOnStream(result) : undefined,
      });
      if (onArtifact) {
        try { await onArtifact(result, leader); } catch (err) {
          console.warn('[pair-runner] onArtifact handler failed:', err);
        }
      }
      return { tag, leader, result };
    }, error => {
      broadcast('sim_error', { leader: tag, error: String(error) }, tag);
      throw error;
    });
  }));

  // Generate final verdict comparing both leaders
  const settled = results.filter(r => r.status === 'fulfilled').map(r => (r as PromiseFulfilledResult<any>).value);

  // Skip verdict generation when EITHER leader was cancelled externally
  // (user navigated away → server pulled the plug) or hit a terminal
  // provider error. Running the verdict LLM call on partial data would
  // burn an extra flagship call for a comparison that doesn't mean
  // anything on incomplete runs. The dashboard shows the "Unfinished"
  // badge in place of the verdict card.
  const anyAborted = settled.some(v => (v.result as any)?.aborted === true || (v.result as any)?.providerError);
  if (anyAborted) {
    broadcast('complete', { timestamp: new Date().toISOString(), aborted: true });
    return;
  }

  if (settled.length === 2) {
    try {
      const [a, b] = settled;
      const verdictModel = resolveVerdictModel(simConfig.provider || 'openai', simConfig.economics);
      if (!verdictModel) {
        broadcast('complete', {
          timestamp: new Date().toISOString(),
          verdictSkipped: true,
          economicsProfile: simConfig.economics.id,
        });
        return;
      }
      await judgePair({ credentials: simConfig, verdictModel, turns, scenario, broadcast, signal, a, b });
    } catch (outerErr) {
      console.log('  Verdict outer failure:', outerErr);
    }
  }

  // A stop while the verdict was written ends the pair as a stopped one.
  broadcast('complete', { timestamp: new Date().toISOString(), ...(signal?.aborted ? { aborted: true } : {}) });
}

/**
 * Single-leader fork dispatch (Spec 2B). When `/setup` receives a
 * config with `forkFrom` set, the server branches here instead of
 * `runPairSimulations`. The fork inherits the parent's kernel state
 * + PRNG from the embedded per-turn snapshot, swaps in the supplied
 * override leader, and runs from `atTurn + 1` to `config.turns`.
 *
 * No verdict generation at the end: verdicts compare two leaders
 * against each other, but forks compare against their parent in the
 * dashboard Branches tab, not against a second live branch.
 *
 * Consumes `simConfig.forkFrom.parentArtifact` verbatim from the
 * client. Server-side validation (scenario match, embedded
 * snapshots, single-leader guard) happened in the `/setup` handler
 * before this function is reached.
 */
export async function runForkSimulation(
  simConfig: NormalizedSimulationConfig,
  broadcast: BroadcastFn,
  signal?: AbortSignal,
  scenario: ScenarioPackage = marsScenario,
  /** Optional callback fired after the forked artifact completes. */
  onArtifact?: (artifact: import('../engine/schema/index.js').RunArtifact, leader: import('../runtime/orchestrator/index.js').ActorConfig) => void | Promise<void>,
  runnerOptions: RunnerOptions = {},
  /** Optional engine implementation; defaults to the runtime orchestrator. */
  runSimulationImpl?: typeof import('../runtime/orchestrator/index.js').runSimulation,
): Promise<void> {
  if (!simConfig.forkFrom) {
    throw new Error('runForkSimulation called without simConfig.forkFrom set');
  }
  if (simConfig.actors.length !== 1) {
    throw new Error(`runForkSimulation requires exactly 1 leader, got ${simConfig.actors.length}`);
  }
  const leader = simConfig.actors[0];
  const { turns, seed, startTime, liveSearch, customEvents } = simConfig;
  broadcast('status', { phase: 'starting', maxTurns: turns, customEvents, fork: true });

  const { WorldModel } = await import('../runtime/world-model/index.js');
  const wm = WorldModel.fromScenario(scenario);
  const forkedWm = await wm.forkFromArtifact(
    simConfig.forkFrom.parentArtifact,
    simConfig.forkFrom.atTurn,
  );

  broadcast('status', {
    phase: 'fork-running',
    leader: rosterEntry(leader),
    parentRunId: simConfig.forkFrom.parentArtifact.metadata.runId,
    atTurn: simConfig.forkFrom.atTurn,
  });

  console.log(
    `  Fork: ${leader.name} resuming from turn ${simConfig.forkFrom.atTurn} of ` +
    `parent ${simConfig.forkFrom.parentArtifact.metadata.runId}\n`,
  );

  // Per-actor SSE filter: orchestrator events carry { leader } so
  // /events?actor=<leaderName> subscribers receive only this fork's
  // stream.
  const onEvent = (event: unknown) => {
    const lname = (event as { leader?: string } | null)?.leader;
    broadcast('sim', event, lname);
  };

  // An external stop or a terminal provider error ends the fork before its
  // last turn. The engine returns such a run's artifact instead of throwing.
  let cutShort = false;
  try {
    const result = await forkedWm.simulate({
      actor: leader,
      keyPersonnel: simConfig.keyPersonnel ?? DEFAULT_KEY_PERSONNEL,
      maxTurns: turns,
      seed,
      startTime,
      timePerTurn: simConfig.timePerTurn,
      liveSearch,
      activeDepartments: simConfig.activeDepartments,
      onEvent,
      customEvents,
      provider: simConfig.provider,
      models: simConfig.models,
      economics: simConfig.economics,
      initialPopulation: simConfig.initialPopulation,
      startingResources: simConfig.startingResources,
      startingPolitics: simConfig.startingPolitics,
      execution: simConfig.execution,
      signal,
      captureSnapshots: true,
      apiKey: simConfig.apiKey,
      anthropicKey: simConfig.anthropicKey,
      stayOnProvider: simConfig.stayOnProvider,
      ...(simConfig.baseUrl ? { baseUrl: simConfig.baseUrl } : {}),
      serperKey: simConfig.serperKey,
      firecrawlKey: simConfig.firecrawlKey,
      tavilyKey: simConfig.tavilyKey,
      cohereKey: simConfig.cohereKey,
      outputDir: runnerOptions.outputDir,
      searchEnv: runnerOptions.searchEnv,
    }, runSimulationImpl);
    cutShort = (result as any)?.aborted === true || Boolean((result as any)?.providerError);
    broadcast('result', {
      leader: leaderTag(leader, 0),
      summary: {
        population: result.finalState?.metrics?.population,
        morale: result.finalState?.metrics?.morale,
        toolsForged: runToolCount(result) ?? 0,
        citations: result.citations?.length ?? 0,
      },
      fingerprint: result.fingerprint ?? null,
      forkedFrom: result.metadata.forkedFrom,
      // Fork runs always have captureSnapshots forced on (see
      // simulate call above); emit the full artifact so the dashboard
      // can keep forking recursively without the event-stream
      // reconstruction the spec originally assumed.
      artifact: artifactOnStream(result),
    });
    if (onArtifact) {
      try { await onArtifact(result, leader); } catch (err) {
        console.warn('[fork-runner] onArtifact handler failed:', err);
      }
    }
  } catch (err) {
    // Align fork-runner's sim_error payload + routing with the other
    // two paths (lines 167 + 526) — leaderTag is the kebab-cased
    // identifier the dashboard's useGameState reads as evt.leader.
    const errTag = leaderTag(leader, 0);
    broadcast('sim_error', { leader: errTag, error: String(err) }, errTag);
    throw err;
  }

  // A cut fork ends as a cut pair does, so the page shows it as interrupted.
  broadcast('complete', { timestamp: new Date().toISOString(), fork: true, ...(cutShort ? { aborted: true } : {}) });
}

/**
 * Generalized N-leader batch runner (Tier 5 Quickstart). Three or more
 * leaders run against the same scenario + seed in parallel, each
 * emitting per-leader SSE events identical to the pair path. No
 * verdict generation: verdicts compare exactly two leaders and would
 * be ambiguous across N >= 3. The dashboard's Quickstart tab surfaces
 * group-median deltas instead.
 *
 * Per-leader tags are derived from archetype (lowercased, kebab-cased).
 * Duplicate archetype strings get trailing indices for disambiguation.
 */
export async function runBatchSimulations(
  simConfig: NormalizedSimulationConfig,
  broadcast: BroadcastFn,
  signal?: AbortSignal,
  scenario: ScenarioPackage = marsScenario,
  /** Optional callback fired after each leader's artifact completes. */
  onArtifact?: (artifact: import('../engine/schema/index.js').RunArtifact, leader: import('../runtime/orchestrator/index.js').ActorConfig) => void | Promise<void>,
  /** Test seam: runs one actor in place of the orchestrator's runSimulation, so a test calls no model. */
  runSimulationImpl?: typeof import('../runtime/orchestrator/index.js').runSimulation,
  runnerOptions: RunnerOptions = {},
): Promise<void> {
  const { actors, turns, seed, startTime, liveSearch, customEvents } = simConfig;
  broadcast('status', { phase: 'starting', maxTurns: turns, customEvents, batch: true, actorCount: actors.length });

  const runSimulation = runSimulationImpl ?? (await import('../runtime/orchestrator/index.js')).runSimulation;
  // Per-actor SSE filter: same pattern as runPairSimulations / fork.
  const onEvent = (event: unknown) => {
    const lname = (event as { leader?: string } | null)?.leader;
    broadcast('sim', event, lname);
  };
  broadcast('status', {
    phase: 'parallel',
    batch: true,
    actors: actors.map(rosterEntry),
  });

  console.log(`  Running batch: ${actors.map(l => l.name).join(' vs ')} | ${turns} turns | seed ${seed}
`);

  const usedTags = new Map<string, number>();
  const actorsWithTags = actors.map((leader, index) => {
    const base = leaderTag(leader, index);
    const count = usedTags.get(base) ?? 0;
    usedTags.set(base, count + 1);
    const tag = count === 0 ? base : `${base}-${count + 1}`;
    return { leader, index, tag };
  });

  // Concurrency cap. The batch runner used to fan out every actor
  // through Promise.allSettled, which fired 300 simultaneous LLM
  // streams when /setup was called with 300 actors — provider rate
  // limits would 429-storm the run before the first turn finished.
  // The economics profile carries `batch.maxConcurrency` (default 8
  // for the standard profile, lower in cost-cap mode) so we now
  // process actors through a small worker pool instead. Result + sim
  // events still broadcast as each actor completes, so the dashboard
  // sees live progress regardless of pool size.
  const maxConcurrency = Math.max(1, simConfig.economics?.batch?.maxConcurrency ?? 8);
  const runOne = ({ leader, index, tag }: typeof actorsWithTags[number]) =>
    runSimulation(leader, simConfig.keyPersonnel ?? DEFAULT_KEY_PERSONNEL, {
      maxTurns: turns,
      seed,
      startTime,
      timePerTurn: simConfig.timePerTurn,
      liveSearch,
      activeDepartments: simConfig.activeDepartments,
      onEvent,
      customEvents,
      provider: simConfig.provider,
      models: simConfig.models,
      economics: simConfig.economics,
      initialPopulation: simConfig.initialPopulation,
      startingResources: simConfig.startingResources,
      startingPolitics: simConfig.startingPolitics,
      execution: simConfig.execution,
      scenario,
      signal,
      captureSnapshots: simConfig.captureSnapshots ?? false,
      _forgeTraceBytes: traceShareOf(actors.length),
      apiKey: simConfig.apiKey,
      anthropicKey: simConfig.anthropicKey,
      stayOnProvider: simConfig.stayOnProvider,
      ...(simConfig.baseUrl ? { baseUrl: simConfig.baseUrl } : {}),
      serperKey: simConfig.serperKey,
      firecrawlKey: simConfig.firecrawlKey,
      tavilyKey: simConfig.tavilyKey,
      cohereKey: simConfig.cohereKey,
      outputDir: runnerOptions.outputDir,
      searchEnv: runnerOptions.searchEnv,
    }).then(async result => {
      broadcast('result', {
        leader: tag,
        actorIndex: index,
        summary: {
          population: result.finalState?.metrics?.population,
          morale: result.finalState?.metrics?.morale,
          toolsForged: runToolCount(result) ?? 0,
          citations: result.citations?.length ?? 0,
        },
        fingerprint: result.fingerprint ?? null,
        artifact: simConfig.captureSnapshots ? artifactOnStream(result) : undefined,
      });
      if (onArtifact) {
        try { await onArtifact(result, leader); } catch (err) {
          console.warn('[batch-runner] onArtifact handler failed:', err);
        }
      }
      return result;
    }, error => {
      broadcast('sim_error', { leader: tag, actorIndex: index, error: String(error) }, tag);
      throw error;
    });

  // Simple worker-pool implementation: keep `maxConcurrency` runs
  // in flight at once. Avoids pulling in `p-limit` for one usage.
  // Each runSimulation observes the signal, and the pool takes no
  // further actor once it has fired: a cleared 300-actor batch ends
  // with the actors already running instead of starting the rest.
  // Errors are captured per-actor in the settled-style result array
  // so a single 429 doesn't poison the whole batch.
  const settled: PromiseSettledResult<unknown>[] = new Array(actorsWithTags.length);
  let nextIndex = 0;
  async function worker(): Promise<void> {
    while (true) {
      if (signal?.aborted) return;
      const slot = nextIndex++;
      if (slot >= actorsWithTags.length) return;
      try {
        settled[slot] = { status: 'fulfilled', value: await runOne(actorsWithTags[slot]) };
      } catch (reason) {
        settled[slot] = { status: 'rejected', reason };
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(maxConcurrency, actorsWithTags.length) }, () => worker()),
  );

  // Mirror runPairSimulations: surface aborted/provider-error at the
  // terminal event so the dashboard can badge the session as
  // interrupted. We consider the batch aborted when its signal fired
  // (the pool started no actor after that, so the batch is cut whatever
  // the actors already running returned), or when every leader failed
  // or reported abortion; a single success still counts as a successful
  // batch run otherwise. An aborted batch gets no verdict.
  const fulfilled = settled.filter(s => s.status === 'fulfilled')
    .map(s => (s as PromiseFulfilledResult<unknown>).value as { aborted?: boolean; providerError?: unknown });
  const allAborted = signal?.aborted === true
    || fulfilled.length === 0
    || fulfilled.every(v => v?.aborted === true || !!v?.providerError);

  // Cohort verdict: rank every actor that finished cleanly. Previously
  // the dashboard saw no winner banner for N>=3 runs because verdicts
  // were pair-only; now a single LLM call produces an absolute winner
  // plus a full ranked list, scoped to MAX_COHORT_VERDICT_N actors so
  // the prompt budget stays bounded. Skipped on abort + when the
  // economics profile turns verdicts off ('skip' mode).
  if (!allAborted) {
    const verdictModel = resolveVerdictModel(simConfig.provider || 'openai', simConfig.economics);
    const cleanRuns: Array<{ leader: import('../runtime/orchestrator/index.js').ActorConfig; index: number; result: any }> = [];
    for (let i = 0; i < settled.length; i++) {
      const slot = settled[i];
      if (slot?.status !== 'fulfilled') continue;
      const result = slot.value as any;
      if (result?.aborted === true || result?.providerError) continue;
      cleanRuns.push({ leader: actorsWithTags[i].leader, index: actorsWithTags[i].index, result });
    }

    if (verdictModel && cleanRuns.length >= 2 && cleanRuns.length <= MAX_COHORT_VERDICT_N) {
      await judgeCohort({ credentials: simConfig, verdictModel, turns, scenario, broadcast, signal, runs: cleanRuns });
    } else if (verdictModel && cleanRuns.length > MAX_COHORT_VERDICT_N) {
      console.log(`  [batch] Cohort verdict skipped: ${cleanRuns.length} actors exceeds MAX_COHORT_VERDICT_N=${MAX_COHORT_VERDICT_N}`);
      broadcast('verdict_skipped', {
        mode: 'cohort',
        reason: 'cohort_too_large',
        actorCount: cleanRuns.length,
        max: MAX_COHORT_VERDICT_N,
      });
    } else if (!verdictModel && cleanRuns.length >= 2) {
      // economics.verdict.mode === 'skip' branch — explicit user choice
      // (the cheap-tier profile turns verdicts off to save spend) but
      // the UI still benefits from a positive signal that "yes the run
      // ended, no verdict on purpose" rather than a missing-banner.
      broadcast('verdict_skipped', {
        mode: 'cohort',
        reason: 'economics_skip',
        actorCount: cleanRuns.length,
      });
    }
  }

  // A stop while the ranking was written ends the batch as a stopped one.
  broadcast('complete', {
    timestamp: new Date().toISOString(),
    batch: true,
    ...(allAborted || signal?.aborted ? { aborted: true } : {}),
  });
}

/** One finished run handed to a verdict call. */
export interface JudgedRun {
  leader: ActorConfig;
  /** Launch-order index (cohort runs). */
  index: number;
  /** The completed RunArtifact. */
  result: any;
}

/** What a verdict call needs besides the runs it judges. */
export interface VerdictCallOptions {
  /** Provider, keys and whether the call stays on the provider; the run's normalized config satisfies it. */
  credentials: Pick<NormalizedSimulationConfig, 'provider' | 'apiKey' | 'anthropicKey' | 'stayOnProvider' | 'baseUrl'>;
  verdictModel: string;
  turns: number;
  /** The scenario the runs played; its labels and scores frame the verdict. */
  scenario: ScenarioPackage;
  broadcast: BroadcastFn;
  /** The run's stop signal: it ends a verdict a model on this machine is still writing. */
  signal?: AbortSignal;
  /**
   * Replaces the provider call (tests). Production callers omit it and
   * generateValidatedObject uses AgentOS.
   */
  generateObjectImpl?: ValidatedObjectOptions<ZodType>['_generateObjectImpl'];
}

/**
 * What the verdict's call cost, as the field its frame carries: `_cost`, or
 * nothing when the provider reported no usage. It is the run's, on top of
 * what its leaders' frames carry (verdictCost). A call that fell back to
 * another model is priced at the model that answered, where it has a price.
 */
function verdictSpend(
  { credentials, verdictModel }: VerdictCallOptions,
  answeredBy: string | undefined,
  usage: CallUsage | undefined,
): { _cost?: ReturnType<typeof verdictCost> } {
  const model = answeredBy !== undefined && Object.hasOwn(MODEL_PRICING, answeredBy) ? answeredBy : verdictModel;
  const cost = verdictCost(usage, model, { free: providerFacts(credentials.provider || 'openai').free === true });
  return cost ? { _cost: cost } : {};
}

const TOOL_TRADEOFF = 'Tool forging is a cost / capability tradeoff: every forged tool spent a judge LLM call and ate analyst attention; failed forges hurt morale and produced no reusable capability; successful tools let later decisions reason about concrete numbers. A leader who built few tools and reused them many times has a disciplined, cost-efficient signature. A leader who forged many novel tools has an exploratory signature with broader capability surface. Both are valid strategies and your scoring should reflect that trade, not punish either extreme.';

/** How the card shows a score row: everything but the values. */
function scoreRowDisplay(r: ScoreRow, words: VerdictWords) {
  return {
    id: r.id,
    label: r.label,
    format: r.format,
    ...(r.better ? { better: r.better } : {}),
    ...(r.unit ? { unit: r.unit } : {}),
    ...(r.format === 'currency' && words.currency ? { currency: words.currency } : {}),
  };
}

/** The opening and the score blocks both verdict prompts share. */
function verdictContext(scenario: ScenarioPackage, runs: JudgedRun[], tags: string[]) {
  const words = verdictWords(scenario);
  const states = runs.map(r => r.result?.finalState);
  const rows = scenarioScoreRows(scenario, states);
  const stateRows = differingStateRows(scenario, states);
  const intro = `You are judging runs of ${words.name}, a simulation of ${words.aSettlement}.${words.tagline ? ` ${words.tagline}` : ''}`;
  const scores = `${words.name.toUpperCase()} SCORES (each run's final value, ${tags.join(' | ')})\n${formatScoreTable(rows, tags, words)}`;
  const otherState = stateRows.length > 0
    ? `\n\nOTHER STATE THAT DIFFERS (${tags.join(' | ')})\n${formatStateTable(stateRows, tags)}`
    : '';
  const mortality = `Mortality is a cause-specific signal, not a number. The "Mortality" line names how many of each ${words.settlement}'s ${words.population} died and of what. Different causes point at different decisions; reference the specific causes when they shape the story.`;
  return { words, rows, intro, scoreBlock: scores + otherState, mortality };
}

/** The most decisions of one leader the deciding-turn block lists. */
const MAX_TURN_LINES = 60;

/**
 * A run's decisions by turn, as its artifact records them
 * (`scenarioExtensions.paracosmInternal.commanderDecisions`), oldest first.
 * Only turns from 1 to the run's turns count.
 */
function recordedDecisionTurns(result: any, turns: number): Array<{ turn: number; title: string; choice: string }> {
  const recorded = result?.scenarioExtensions?.paracosmInternal?.commanderDecisions;
  if (!Array.isArray(recorded)) return [];
  return recorded.flatMap((entry: any) => {
    const turn = entry?.turn;
    if (!Number.isInteger(turn) || turn < 1 || turn > turns) return [];
    const said = typeof entry.decision?.decision === 'string' ? entry.decision.decision
      : typeof entry.decision === 'string' ? entry.decision : '';
    const choice = said.trim().replace(/\s+/g, ' ');
    return choice ? [{ turn, title: typeof entry.eventTitle === 'string' ? entry.eventTitle : '', choice: choice.slice(0, 160) }] : [];
  }).slice(0, MAX_TURN_LINES);
}

/** The judge request for two finished runs, with the words and rows the broadcast reuses. */
function pairVerdictRequest(turns: number, scenario: ScenarioPackage, a: JudgedRun, b: JudgedRun) {
  const { words, rows, intro, scoreBlock, mortality } = verdictContext(scenario, [a, b], ['A', 'B']);
  // The judge names a deciding turn only when both runs record what each
  // leader decided in which turn; otherwise it would guess one.
  const byTurn = [a, b].map(run => recordedDecisionTurns(run.result, turns));
  const namesTurn = Number.isInteger(turns) && turns >= 1 && byTurn.every(list => list.length > 0);
  const turnBlock = namesTurn
    ? `\n\nDECISIONS BY TURN\n${byTurn.map((list, i) => `LEADER ${i === 0 ? 'A' : 'B'} (${[a, b][i].leader.name}):\n${list
      .map(({ turn, title, choice }) => `  Turn ${turn}${title ? ` (${title})` : ''}: ${choice}`).join('\n')}`).join('\n\n')}`
    : '';
  const prompt = `${intro}

Two AI ${words.actors} with opposing HEXACO personality profiles each ran the same ${words.settlement} through ${turns} turns from the same starting conditions and deterministic seed. Your job is to decide which of them ran the ${words.settlement} better on ${words.name}'s own scores, and to explain WHY the runs diverged the way they did, not just WHO won.

${scoreBlock}

${formatActorSummary('LEADER A', a.leader, a.result, words)}

${formatActorSummary('LEADER B', b.leader, b.result, words)}${turnBlock}

HOW TO DECIDE
The scores above are how ${words.name} measures ${words.aSettlement}; decide the winner on them. Where a line says which way is better, use it; where it does not, judge the direction from the score's name and the scenario. A leader who leads on most of the scores wins, even when each lead is small. A tie is only for outcomes that are the same on these scores; runs whose scores differ are never a tie on account of style, toolbox or cost.

TRADEOFFS TO WEIGH
${TOOL_TRADEOFF}

${mortality}

REASONING: populate the "reasoning" field of your JSON response with a numbered list covering:
  (1) Score by score: for each score above, who leads and by how much, and which decisions produced the gap?
  (2) The ${words.population}: how did each ${words.settlement}'s ${words.population} and their morale fare, and what does that say about HEXACO + decision style?
  (3) Innovation signature: tools forged vs reused, breadth vs depth. What does each leader's toolbox say about their cognition?
  (4) Mortality story: which causes dominated each side, if any, and what does THAT say about the leader's priorities?
  (5) The single most impactful divergence: ${words.eventSingular} response, resource decision, tool strategy, or emergent behavior. Name it precisely.
  (6) Weighing the scores and the tradeoffs, who won and why.

In every sentence you write (reasoning, headline, summary, keyDivergence) call the two leaders by name: ${a.leader.name} and ${b.leader.name}. Their readers never see the letters A and B, which are labels for the "winner" and "scores" fields alone.

Then fill out:
  winner: "A" or "B" or "tie"
  winnerName: the winning leader's name, or "Tie" for a tie
  headline: one-line verdict grounded in the key divergence (max 80 chars)
  summary: 2-3 sentences naming the personality + tool-use pattern and the scores that decided it
  keyDivergence: the single most impactful difference between the two runs
  scores: { a: { survival, prosperity, morale, innovation }, b: { survival, prosperity, morale, innovation } }: each 0-10, where survival is how well the ${words.settlement} and its ${words.population} came through, prosperity is the standing on ${words.name}'s scores above, morale is the ${words.population}' morale and innovation is the tool signature${namesTurn
    ? `\n  decidingTurn: the turn (a whole number from 1 to ${turns}) in which the key divergence happened, read from DECISIONS BY TURN; leave it out when no single turn decided it`
    : ''}`;
  return { prompt, words, rows, namesTurn };
}

/**
 * Pair verdict: builds the judge request for two finished runs from the
 * scenario's own scores and words, calls the verdict model and
 * broadcasts `verdict`, with what the call cost (`_cost`), or
 * `verdict_skipped` with the reason when the request or the model call
 * fails. Never throws, so the run still reaches its `complete` event.
 */
export async function judgePair(opts: VerdictCallOptions & { a: JudgedRun; b: JudgedRun }): Promise<void> {
  const { credentials, verdictModel, turns, scenario, broadcast, a, b, generateObjectImpl } = opts;
  const colA = a.result.finalState?.metrics;
  const colB = b.result.finalState?.metrics;
  try {
    const { prompt, words, rows, namesTurn } = pairVerdictRequest(turns, scenario, a, b);
    const { object: verdict, fromFallback, model, usage } = await generateValidatedObject({
      provider: credentials.provider || 'openai',
      model: verdictModel,
      apiKey: apiKeyForProvider(credentials.provider || 'openai', credentials),
      ...(credentials.baseUrl ? { baseUrl: credentials.baseUrl } : {}),
      limits: { signal: opts.signal },
      stayOnProvider: credentials.stayOnProvider,
      _generateObjectImpl: generateObjectImpl,
      schema: VerdictSchema,
      schemaName: 'Verdict',
      prompt,
    });
    if (fromFallback) {
      console.log('  Verdict schema fallback; skipping broadcast');
      // Pair verdict fell back the same way the cohort version
      // does — emit the same explanatory event so the UI surfaces
      // a "no verdict" banner instead of going silent.
      broadcast('verdict_skipped', {
        mode: 'pair',
        reason: 'generation_failed',
        detail: 'Schema validation fallback exhausted',
      });
    } else {
      // A turn the run never played, a fraction, or a turn the judge was
      // not asked for is left out; the winner and the scores stand.
      const { decidingTurn: proposed, ...judged } = verdict;
      const decidingTurn = namesTurn && typeof proposed === 'number' && Number.isInteger(proposed) && proposed >= 1 && proposed <= turns
        ? proposed : undefined;
      // The winner is named as the run names its leader: the judge picks A, B or a tie, and its own
      // words for the name can drop a title or add a nickname ("Sarah Lindgren \"The Pioneer\"").
      const winnerName = judged.winner === 'A' ? a.leader.name : judged.winner === 'B' ? b.leader.name : 'Tie';
      broadcast('verdict', {
        ...judged,
        winnerName,
        ...(decidingTurn === undefined ? {} : { decidingTurn }),
        verdictModel: model ?? verdictModel,
        ...verdictSpend(opts, model, usage),
        leaderA: { name: a.leader.name, archetype: a.leader.archetype, unit: a.leader.unit },
        leaderB: { name: b.leader.name, archetype: b.leader.archetype, unit: b.leader.unit },
        settlementNoun: words.settlement,
        finalStats: {
          a: { population: colA?.population, morale: colA?.morale, food: colA?.foodMonthsReserve, power: colA?.powerKw, modules: colA?.infrastructureModules, science: colA?.scienceOutput, tools: runToolCount(a.result) },
          b: { population: colB?.population, morale: colB?.morale, food: colB?.foodMonthsReserve, power: colB?.powerKw, modules: colB?.infrastructureModules, science: colB?.scienceOutput, tools: runToolCount(b.result) },
          // The scenario's header scores, in header order, for the
          // verdict card and the report scoreboard.
          metrics: cardRows(rows).map(r => ({
            ...scoreRowDisplay(r, words),
            a: r.values[0],
            b: r.values[1],
          })),
        },
      });
      console.log(`\n  VERDICT: ${verdict.headline}`);
      console.log(`  Winner: ${winnerName} (${verdict.winner})`);
      console.log(`  ${verdict.summary}\n`);
    }
  } catch (verdictErr) {
    // Stopped while the verdict was written: no verdict, and no failure.
    if (opts.signal?.aborted) {
      console.log('  Verdict not written: the run was stopped');
      return;
    }
    console.log('  Verdict generation failed:', verdictErr);
    broadcast('verdict_skipped', {
      mode: 'pair',
      reason: 'generation_failed',
      detail: verdictErr instanceof Error ? verdictErr.message : String(verdictErr),
    });
  }
}

/** The ranking request for a cohort's finished runs, with the words and rows the broadcast reuses. */
function cohortVerdictRequest(turns: number, scenario: ScenarioPackage, cleanRuns: JudgedRun[]) {
  const tags = cleanRuns.map(({ index }) => `#${index + 1}`);
  const { words, rows, intro, scoreBlock, mortality } = verdictContext(scenario, cleanRuns, tags);
  const summaries = cleanRuns.map(({ leader, index, result }) =>
    formatActorSummary(`#${index + 1}`, leader, result, words),
  ).join('\n\n');
  const prompt = `${intro}

${cleanRuns.length} AI ${words.actors} with different HEXACO personality profiles each ran the same ${words.settlement} through ${turns} turns from the same starting conditions and deterministic seed. Your job is to rank them from best to worst on ${words.name}'s own scores and explain WHY each placed where it did.

${scoreBlock}

ACTOR SUMMARIES (in launch order):

${summaries}

HOW TO RANK
The scores above are how ${words.name} measures ${words.aSettlement}; rank on them. Where a line says which way is better, use it; where it does not, judge the direction from the score's name and the scenario. An actor who leads another on most of the scores ranks above it, even when each lead is small; style, toolbox and cost break a ranking only between actors whose scores are the same.

TRADEOFFS TO WEIGH
${TOOL_TRADEOFF}

${mortality}

REASONING: populate the "reasoning" field with a numbered breakdown covering:
  (1) Score by score across the cohort: who leads each score, who trails, and by how much?
  (2) The ${words.population}: how did each ${words.settlement}'s ${words.population} and their morale fare?
  (3) Innovation signature: breadth vs depth in the forged toolbox across actors.
  (4) Mortality story: which causes dominated, if any, and what does that say about each actor's priorities?
  (5) The single most impactful divergence across the cohort.
  (6) The full ranking with brief why-this-rank.

Then fill out:
  winner: the name of the top-ranked actor (exact match from one of the names above)
  winnerIndex: the 0-based launch-order index of the winner
  headline: one-line verdict (max 80 chars) grounded in the key cohort divergence
  summary: 2-3 sentences naming the personality + tool-use pattern and the scores that put the winner ahead of the rest of the cohort
  keyDivergence: the single most impactful difference between the winner and the next-best actor
  rankings: every actor as a separate entry, with rank (1 = winner), actorName, actorIndex, scores { survival, prosperity, morale, innovation } each 0-10 (survival: how well the ${words.settlement} and its ${words.population} came through; prosperity: the standing on ${words.name}'s scores above), and a 1-2 sentence rationale specific to that actor`;
  return { prompt, words, rows };
}

/**
 * Cohort verdict (the clean runs of a batch): builds the ranking
 * request from the scenario's own scores and words, calls the verdict
 * model and broadcasts `cohort_verdict`, with what the call cost (`_cost`),
 * or `verdict_skipped` with the reason when the request or the model call
 * fails. Never throws, so the run still reaches its `complete` event.
 */
export async function judgeCohort(opts: VerdictCallOptions & { runs: JudgedRun[] }): Promise<void> {
  const { credentials, verdictModel, turns, scenario, broadcast, runs: cleanRuns, generateObjectImpl } = opts;
  try {
    const { prompt, words, rows } = cohortVerdictRequest(turns, scenario, cleanRuns);
    const { object: cohortVerdict, fromFallback, model, usage } = await generateValidatedObject({
      provider: credentials.provider || 'openai',
      model: verdictModel,
      apiKey: apiKeyForProvider(credentials.provider || 'openai', credentials),
      ...(credentials.baseUrl ? { baseUrl: credentials.baseUrl } : {}),
      limits: { signal: opts.signal },
      stayOnProvider: credentials.stayOnProvider,
      _generateObjectImpl: generateObjectImpl,
      schema: CohortVerdictSchema,
      schemaName: 'CohortVerdict',
      prompt,
    });
    if (fromFallback) {
      console.log('  Cohort verdict schema fallback; skipping broadcast');
      // Schema-validation fallback exhausted on the cohort verdict
      // call. The original code logged this and silently dropped
      // the broadcast, leaving the dashboard with no verdict and
      // no explanation — exactly the user-reported "I see no
      // victor for cohort runs" failure. Cheap-tier models
      // (gpt-6-luna, claude-haiku-5-5) hit the rankings array
      // schema (min 2 entries, each with rank + scores + rationale)
      // more often than they hit the simpler pair Verdict schema,
      // so cohort runs lost the banner where pair runs kept it.
      broadcast('verdict_skipped', {
        mode: 'cohort',
        reason: 'generation_failed',
        detail: 'Schema validation fallback exhausted',
        actorCount: cleanRuns.length,
      });
    } else {
      broadcast('cohort_verdict', {
        ...cohortVerdict,
        verdictModel: model ?? verdictModel,
        ...verdictSpend(opts, model, usage),
        actors: cleanRuns.map(({ leader, index }) => ({
          name: leader.name,
          archetype: leader.archetype,
          unit: leader.unit,
          index,
        })),
        settlementNoun: words.settlement,
        finalStats: cleanRuns.map(({ leader, index, result }, i) => ({
          actorName: leader.name,
          actorIndex: index,
          population: result.finalState?.metrics?.population,
          morale: result.finalState?.metrics?.morale,
          food: result.finalState?.metrics?.foodMonthsReserve,
          power: result.finalState?.metrics?.powerKw,
          modules: result.finalState?.metrics?.infrastructureModules,
          science: result.finalState?.metrics?.scienceOutput,
          tools: runToolCount(result),
          metrics: cardRows(rows).map(r => ({
            ...scoreRowDisplay(r, words),
            value: r.values[i],
          })),
        })),
      });
      console.log(`\n  COHORT VERDICT: ${cohortVerdict.headline}`);
      console.log(`  Winner: ${cohortVerdict.winner} (#${cohortVerdict.winnerIndex + 1})`);
      console.log(`  ${cohortVerdict.summary}\n`);
    }
  } catch (verdictErr) {
    // Stopped while the ranking was written: no verdict, and no failure.
    if (opts.signal?.aborted) {
      console.log('  Cohort verdict not written: the batch was stopped');
      return;
    }
    const detail = verdictErr instanceof Error ? verdictErr.message : String(verdictErr);
    console.log('  Cohort verdict generation failed:', verdictErr);
    // Surface the failure to the dashboard so the user isn't left
    // staring at a finished run with no verdict + no explanation.
    // Without this event, a transient LLM error during the cohort
    // ranking call (rate limit, schema fallback exhausted) just
    // logged server-side and the UI silently dropped the banner.
    broadcast('verdict_skipped', {
      mode: 'cohort',
      reason: 'generation_failed',
      detail,
      actorCount: cleanRuns.length,
    });
  }
}
