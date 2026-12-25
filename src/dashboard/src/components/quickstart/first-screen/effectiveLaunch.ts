/**
 * The run the Run tab's first screen launches, worked out once from what
 * the server answers and what the visitor saved, so the words on the screen
 * and the body Start posts come from the same figures.
 *
 * Who pays for the run decides its figures: a run on the host's keys (the
 * hosted demo with no key saved) is cut to the host's caps, and a run on
 * the visitor's own key or on a self-hosted server takes the provider, cost
 * profile, models and web search Settings holds. Either takes the figures the
 * visitor set for the scenario on Run (runFigures.ts), and the scenario's own
 * for the rest.
 *
 * @module paracosm/dashboard/quickstart/first-screen/effectiveLaunch
 */
import type { ScenarioClientPayload } from '../../../hooks/useScenario.js';
import { leaderUnit } from '../../../hooks/useScenarioLabels.helpers.js';
import { actorForLaunch } from '../../../run-payload.js';
import {
  choiceModelRoute,
  isLastLaunchFor,
  readLastLaunchConfig,
  readModelChoice,
  readTabKeyOverrides,
  writeLastLaunchConfig,
  type KeyOverrides,
  type ModelChoice,
} from '../../../hooks/useLastLaunchConfig.js';
import { isTieredProvider, MODEL_TIERS, tierModels } from '../../settings/modelTiers.js';
import { DEFAULT_PROFILE, handPicked, onHostKeys, runProvider, searchHeldBy, type ServerKeys } from '../../settings/runChoices.js';
import { hasSessionProviderKey, sessionProviderKeys, type SavedProviderKeys } from '../../settings/sessionProviderKeys.js';
import type { RecipeInput } from '../view-as-code.js';
import { readRunFigures, type ChosenFigures } from './runFigures.js';
import { placedLeaders, readRunLeaders, writtenLeaders, type ChosenLeaders } from './runLeaders.js';
import { keyPeopleOf } from './startingColony.js';
import { isPositiveCount as isCount, type ServerFacts } from './useServerFacts.js';
import { NBSP, countOf, minutesFigure } from './words.js';

/** Who pays for the run: the host's keys, the visitor's own key, or the server it runs on. */
export type Payer = 'host' | 'own' | 'server';

/** What the visitor saved in this browser: their provider keys, their last launch and what Settings holds. */
export interface LaunchSettings {
  overrides: KeyOverrides;
  lastLaunch: Record<string, unknown> | null;
  /** What Settings holds, the last launch's own where nothing was chosen (readModelChoice): a run's choices are read here, never from `lastLaunch`. */
  choice: ModelChoice;
  /** The figures set on Run, by the scenario they were set for; absent where none was. */
  figures?: Record<string, ChosenFigures>;
  /** The leaders set on Run, by the scenario they were set for; absent where none was. */
  leaders?: Record<string, ChosenLeaders>;
}

/** The parts of the scenario the run's figures come from. */
export type LaunchScenario = Pick<ScenarioClientPayload, 'id' | 'setup' | 'departments'>;

/** The most turns a run takes on the visitor's key or a self-hosted server (MAX_SIMULATION_TURNS). */
const MAX_TURNS = 100;
/** The events a turn may hold when a scenario names no cap (the engine's own default). */
const DEFAULT_EVENTS = 2;
/** The most events a turn ever holds (the director's own limit). */
const MAX_EVENTS = 3;

/** The browser's storage, or null where reading it throws (a private window that blocks it). */
export function safeLocalStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The visitor's saved keys, their last launch and what Settings holds. On a
 * model on this machine no OpenAI or Anthropic key goes with the run, so
 * none is read. Storage that throws, or holds JSON that does not parse,
 * reads as nothing saved.
 */
export function readLaunchSettings(storage: Storage | null): LaunchSettings {
  const choice = readModelChoice(storage);
  const overrides = readTabKeyOverrides();
  if (choiceModelRoute(choice).provider) {
    delete overrides.openai;
    delete overrides.anthropic;
  }
  const figures = readRunFigures(storage);
  const leaders = readRunLeaders(storage);
  return {
    overrides,
    lastLaunch: storage ? readLastLaunchConfig(storage) : null,
    choice,
    ...(Object.keys(figures).length > 0 ? { figures } : {}),
    ...(Object.keys(leaders).length > 0 ? { leaders } : {}),
  };
}

/** The leaders the visitor set for a scenario on Run. */
export const chosenLeaders = (scenarioId: string, { leaders }: LaunchSettings): ChosenLeaders =>
  (leaders && Object.hasOwn(leaders, scenarioId) ? leaders[scenarioId] : {});

/**
 * The figures the visitor set for a scenario on Run. Where they set none, the
 * turns of their last launch from Settings on it, on a run off the host's
 * keys: Run took those before it had fields of its own. A run Start launched
 * (its body names `quickstart`) sets nothing here.
 */
export function chosenFigures(scenarioId: string, settings: LaunchSettings, who: Payer): ChosenFigures {
  const { figures, lastLaunch } = settings;
  if (figures && Object.hasOwn(figures, scenarioId)) return figures[scenarioId];
  if (who === 'host' || !lastLaunch || !isLastLaunchFor(lastLaunch, scenarioId) || lastLaunch.quickstart !== undefined) return {};
  return isCount(lastLaunch.turns) ? { turns: lastLaunch.turns } : {};
}

/**
 * Who pays: the visitor when they saved a provider key the server reads as
 * one (the launch posts it), else the host on the hosted demo, else the
 * server the dashboard runs on.
 */
export function payer(facts: Pick<ServerFacts, 'adminConfig'>, overrides: SavedProviderKeys): Payer {
  if (hasSessionProviderKey(overrides)) return 'own';
  if (facts.adminConfig.hostedDemo === true) return 'host';
  return 'server';
}

/* A Digital Twin's launch: who pays is read from what its request posts, and held with the run's key. */

/**
 * A Digital Twin's launch as the page holds it: the key its run opens under
 * and who pays for it, both fixed when the request is posted. A key saved
 * or forgotten in Settings afterwards changes neither.
 */
export interface TwinLaunch {
  readonly runKey: string;
  /** `unknown` when the request brought no key and the server has not said whether it is the hosted demo. */
  readonly payer: Payer | 'unknown';
}

/**
 * The launch of the twin a request starts. Its payer is read from the
 * provider keys that request posts (`posted`: the body's `apiKey` and
 * `anthropicKey`), by the rule Start uses: the visitor when the request
 * carries a key the server reads as one, else the host on the hosted demo,
 * else the server the dashboard runs on.
 */
export function twinLaunch(
  facts: Pick<ServerFacts, 'adminConfig'>,
  runKey: string,
  posted: { apiKey?: string; anthropicKey?: string },
): TwinLaunch {
  const who = payer(facts, { openai: posted.apiKey, anthropic: posted.anthropicKey });
  const known = who === 'own' || facts.adminConfig.status === 'ready';
  const launch: TwinLaunch = { runKey, payer: known ? who : 'unknown' };
  return Object.freeze(launch);
}

/**
 * Whether a twin's dollar, token and call figures may show: only for a run
 * launched on the visitor's own key, and only under the run key the server
 * has named for it (`acknowledged`: the key of the stream's run, or the key
 * in the request's answer). A launch the page does not hold, a run on the
 * host's or the server's keys, and a missing or different key all show none,
 * as a pair's run does (`showPairUsage` in App.tsx).
 */
export function twinUsageShown(launch: TwinLaunch | null, acknowledged: string | null | undefined): boolean {
  return launch !== null && launch.payer === 'own' && typeof acknowledged === 'string' && acknowledged === launch.runKey;
}

/** The smallest reported turn limit for a hosted run on the host's keys. */
export function hostTurnCap(facts: ServerFacts): number | undefined {
  const caps = [facts.adminConfig.demoCaps?.maxTurns, facts.rateLimit.answer?.turns].filter(isCount);
  return caps.length ? Math.min(...caps) : undefined;
}

/**
 * The run's turns: the ones the visitor set for this scenario, else the
 * scenario's own. On the host's keys, the smaller of that and the host's cap.
 * Otherwise a set figure over the server's bound is not a run's, and the
 * scenario's own is cut to that bound.
 */
export function effectiveTurns(facts: ServerFacts, scenario: LaunchScenario, settings: LaunchSettings, who: Payer): number {
  const { turns: chosen } = chosenFigures(scenario.id, settings, who);
  const own = scenario.setup.defaultTurns;
  if (who === 'host') {
    const cap = hostTurnCap(facts);
    return isCount(cap) ? Math.min(chosen ?? own, cap) : chosen ?? own;
  }
  const max = mostTurns(facts);
  return chosen !== undefined && chosen <= max ? chosen : Math.min(own, max);
}

/** The most turns a run takes off the host's keys. */
export const mostTurns = (facts: ServerFacts): number => facts.adminConfig.run?.maxTurns ?? MAX_TURNS;

/** The people a scenario that names none starts with (normalizeSimulationConfig in src/cli/sim-config.ts). */
const DEFAULT_PEOPLE = 100;

/**
 * The people the colony starts with, as the server works them out when the
 * run is posted (normalizeSimulationConfig, then applyDemoCaps on the host's
 * keys): the figure the visitor set, else the scenario's, raised to its count
 * of departments, since each department needs a person to head it; on the
 * host's keys, the smaller of that and the host's cap. Off them, a figure set
 * under the count of the scenario's key people is that count.
 */
export function effectivePeople(facts: ServerFacts, scenario: LaunchScenario & Partial<Pick<ScenarioClientPayload, 'presets'>>, who: Payer, chosen: ChosenFigures = {}): number {
  const own = scenarioFigures(scenario, chosen).people;
  if (who !== 'host') return chosen.population === undefined ? own : Math.max(own, fewestPeople(scenario, who));
  const cap = facts.adminConfig.demoCaps?.maxPopulation;
  return isCount(cap) ? Math.min(own, cap) : own;
}

/** The fewest people a run can be set to: every key person is in a run off the host's keys, however few people it is given. */
export const fewestPeople = ({ presets }: Partial<Pick<ScenarioClientPayload, 'presets'>>, who: Payer): number =>
  (who === 'host' ? 1 : Math.max(1, keyPeopleOf({ presets: presets ?? [] }, 0, false).length));

/**
 * The departments the run uses: on the host's keys, the smaller of the
 * scenario's count and the host's cap. Undefined for a scenario with none,
 * whose figures line leaves the figure out.
 */
export function effectiveDepartments(facts: ServerFacts, scenario: LaunchScenario, who: Payer): number | undefined {
  const own = scenario.departments.length;
  const cap = facts.adminConfig.demoCaps?.maxActiveDepartments;
  const value = who === 'host' && isCount(cap) ? Math.min(own, cap) : own;
  return value > 0 ? value : undefined;
}

/** The events a turn may hold: the scenario's cap, 2 when it names none, never more than 3. */
export function eventsPerTurn(scenario: LaunchScenario): number {
  const cap = scenario.setup.maxEventsPerTurn;
  return isCount(cap) ? Math.min(cap, MAX_EVENTS) : DEFAULT_EVENTS;
}

/**
 * The scenario's own figures, before any cap the hosted demo sets: the
 * people it starts with, its departments, its turns and its events a turn.
 * The figures line states these, so it agrees with the home page's row and
 * the scenario's brief; a run on the host's keys that is held to fewer is
 * said in one line beside it (demoCapLine). A figure the visitor set on Run
 * stands in place of the scenario's.
 */
export function scenarioFigures(scenario: LaunchScenario, chosen: ChosenFigures = {}): RunFigures {
  const departments = scenario.departments.length;
  return {
    people: chosen.population ?? Math.max(scenario.setup.defaultPopulation ?? DEFAULT_PEOPLE, departments),
    departments: departments > 0 ? departments : undefined,
    turns: chosen.turns ?? scenario.setup.defaultTurns,
    events: eventsPerTurn(scenario),
  };
}

/** The run's figures, as the figures line names them. */
export interface RunFigures {
  people: number;
  departments?: number;
  turns: number;
  events: number;
}

/** Each figure with its unit, in the line's order: people, departments, turns, events a turn. */
export function figureParts(f: RunFigures): string[] {
  return [
    countOf(f.people, 'person', 'people'),
    ...(f.departments === undefined ? [] : [countOf(f.departments, 'department', 'departments')]),
    countOf(f.turns, 'turn', 'turns'),
    `up to ${f.events}${NBSP}${f.events === 1 ? 'event' : 'events'} a turn`,
  ];
}

/** The figures line: "30 people · 3 departments · 6 turns · up to 2 events a turn". */
export function figuresLine(f: RunFigures): string {
  return figureParts(f).join(' · ');
}

/** The figures as a screen reader reads them, as one sentence: "30 people, 3 departments, 6 turns, up to 2 events a turn". */
export function figuresSpoken(f: RunFigures): string {
  return figureParts(f).join(', ');
}

/* The launch: one set of figures for the words on the screen and for the body Start posts. */

/** The body POST /setup takes. */
export type SetupBody = Record<string, unknown>;

/** How a launch failed: a browser refusal, the server answer, or no answer at all. */
export interface LaunchFailureInput {
  status?: number;
  body?: Record<string, unknown>;
  networkError?: boolean;
  visitorKeyTransport?: true;
  /** Which request failed: the one that has the leaders written, or the one that posts the run. Unset reads as the run's. */
  request?: 'leaders' | 'setup';
}

/** What the first screen gives the launch, so the screen stays in view and says each stage and failure itself. */
export interface LoadedRunOptions {
  /** The body to post to /setup; the launch adds the leaders it wrote. */
  body?: SetupBody;
  /** Called before the leaders are written, with how many, and before the run is posted. */
  onStage?: (stage: 'writing' | 'starting', count?: number) => void;
  /** Called when a request fails. */
  onFailure?: (failure: LaunchFailureInput) => void;
  /** Called after setup accepts the run, immediately before opening Watch. */
  onAccepted?: () => void;
}

/** The scenario's parts a launch is worked out from. */
export type LaunchScenarioWithLeaders = LaunchScenario & Pick<ScenarioClientPayload, 'presets'>;

/** The run Start launches. */
export interface EffectiveLaunch {
  payer: Payer;
  /** How many leaders the run takes. */
  size: number;
  turns: number;
  people: number;
  departments?: number;
  events: number;
  /** The provider the run goes to, where Settings holds a choice that decides it or its models. */
  provider?: string;
  /** The model each role runs on there, by the role. */
  models?: Record<string, string>;
  /** How many leaders run at a time, when the applicable setting is known. */
  batch?: number;
  /** What POST /setup is sent. */
  body: SetupBody;
}

/** The seed a scenario that names none runs on. */
export const DEFAULT_SEED = 42;
/** The measured seconds a turn of a pair's run on the host's keys takes. */
const SECONDS_A_TURN = 34;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Project the scenario's leaders for Start. The server assigns units by slot. */
export function presetLeadersForLaunch(scenario: Pick<ScenarioClientPayload, 'presets'>, count: number) {
  return writtenLeaders(scenario).slice(0, count).map(({ unit: _unit, ...leader }) => actorForLaunch(leader));
}

/**
 * The launch recipe of a scenario a server holds, as Run's scenario details
 * show it under View as code: a run of `size` leaders on the server at
 * `serverUrl`, with the leaders the scenario writes, each in the unit the
 * dashboard names its place by ("Colony Alpha"). `source` is where the
 * server holds the scenario, as GET /scenarios says it, and `briefRead`
 * whether that list gave this visitor the brief it was compiled from.
 */
export function scenarioRecipe(
  scenario: Pick<ScenarioClientPayload, 'id' | 'labels' | 'presets'>,
  source: string | undefined,
  size: number,
  serverUrl: string,
  briefRead?: boolean,
): RecipeInput {
  return {
    seedText: '',
    actorCount: size,
    scenarioId: scenario.id,
    scenarioSource: source,
    ...(briefRead === undefined ? {} : { briefRead }),
    serverUrl,
    leaders: writtenLeaders(scenario).map((leader, place) => actorForLaunch({ ...leader, unit: leader.unit ?? leaderUnit(scenario, place) })),
  };
}

/** The saved batch size in the request shape used by the runner. */
function launchEconomics(value: unknown): Record<string, unknown> | undefined {
  if (!isRecord(value)) return undefined;
  const { batch, batchConcurrency, ...rest } = value;
  const resolved = isRecord(batch) ? batch.maxConcurrency : undefined;
  const concurrency = isCount(batchConcurrency) ? batchConcurrency : resolved;
  return isCount(concurrency) ? { ...rest, batchConcurrency: concurrency } : rest;
}

function batchForEconomics(facts: ServerFacts, economics: Record<string, unknown> | undefined): number | undefined {
  const explicit = economics?.batchConcurrency;
  if (isCount(explicit)) return explicit;
  if ((economics?.profileId ?? 'balanced') === 'balanced') return facts.adminConfig.batch?.maxConcurrency;
  return undefined;
}

/**
 * The cost profile a run is sent: the one Settings holds, with the last
 * launch's batch size where that launch ran on the same profile. Where
 * Settings holds none, that is the server's default, sent with a batch size
 * alone.
 */
function chosenEconomics({ choice: { profileId }, lastLaunch }: LaunchSettings): Record<string, unknown> | undefined {
  const last = launchEconomics(lastLaunch?.economics);
  const chosen = profileId ? { profileId } : undefined;
  return last && (last.profileId ?? DEFAULT_PROFILE) === (profileId ?? DEFAULT_PROFILE) ? { ...last, ...chosen } : chosen;
}

/** The fields of a run's body that {@link chosenRunFields} sets. */
const CHOSEN_FIELDS = ['provider', 'baseUrl', 'models', 'economics', 'liveSearch'] as const;

/**
 * What a run's body says of the choices Settings holds: the provider it goes
 * to, its cost profile, a model for each role put on one by hand and for no
 * other, so the profile sets the rest, and web search, on only where the run
 * can search. On a model on this machine every role takes the one model
 * named, at the address named. Empty on the host's keys, where the server
 * picks all of it, and for a visitor who chose nothing, whose run takes the
 * server's defaults.
 */
export function chosenRunFields(server: ServerKeys, settings: LaunchSettings): SetupBody {
  const { overrides, choice } = settings;
  if (onHostKeys(overrides, server)) return {};
  const provider = runProvider(choice, overrides, server);
  const { model, baseUrl } = choiceModelRoute({ ...choice, provider });
  const economics = chosenEconomics(settings);
  const picked = isTieredProvider(provider)
    ? handPicked(choice, provider).changed
    : model ? Object.fromEntries(MODEL_TIERS.map(tier => [tier, model])) : {};
  const models = Object.keys(picked).length > 0 ? picked : undefined;
  return {
    ...(choice.provider || economics || models ? { provider } : {}),
    ...(baseUrl ? { baseUrl } : {}),
    ...(economics ? { economics } : {}),
    ...(models ? { models } : {}),
    ...(choice.webSearch === undefined ? {} : { liveSearch: choice.webSearch && searchHeldBy(choice, overrides, server) === null }),
  };
}

/** A saved launch as the next run takes it: its own figures, with what Settings holds now in place of what it was launched on. */
export function relaunchConfig(server: ServerKeys, lastLaunch: Record<string, unknown>, settings: LaunchSettings): SetupBody {
  const figures = { ...lastLaunch };
  for (const field of CHOSEN_FIELDS) delete figures[field];
  return { ...figures, ...chosenRunFields(server, settings) };
}

/**
 * Keeps a run the server took from Start, without its keys, so Run again can
 * start it with its seed raised by one. What an earlier launch says of the
 * provider, the models, the cost profile and web search stays where this one
 * names none, as a free run does: a visitor who never opened Settings since
 * has those choices nowhere else.
 */
export function rememberLaunch(storage: Storage | null, scenarioId: string, body: SetupBody): void {
  if (!storage) return;
  const before = readLastLaunchConfig(storage) ?? {};
  const choices = Object.fromEntries(CHOSEN_FIELDS.flatMap(field => (before[field] === undefined ? [] : [[field, before[field]]])));
  writeLastLaunchConfig(storage, { ...choices, ...body, scenarioId });
}

/** The batch shown in How it works, using the same settings Start posts. */
export function effectiveBatch(facts: ServerFacts, settings: LaunchSettings): number | undefined {
  return batchForEconomics(facts, onHostKeys(settings.overrides, facts.adminConfig) ? undefined : chosenEconomics(settings));
}

/**
 * The run Start launches, worked out once. Its body is what the launch has
 * always posted, with the run's own turns: the visitor's provider keys and
 * search keys, what Settings holds ({@link chosenRunFields}), the leaders
 * the scenario or the visitor wrote when they fill the run (none has Paracosm
 * write them first), its people, seed, start
 * and time a turn as the visitor set them or as the scenario has them,
 * snapshots on, and the scenario's id. A start or a time a turn that neither
 * names is left to the server.
 */
export function effectiveLaunch(
  facts: ServerFacts,
  scenario: LaunchScenarioWithLeaders,
  settings: LaunchSettings,
  size: number,
  who: Payer,
): EffectiveLaunch {
  const turns = effectiveTurns(facts, scenario, settings, who);
  const figures = chosenFigures(scenario.id, settings, who);
  const people = effectivePeople(facts, scenario, who, figures);
  const { overrides, choice } = settings;

  const body: SetupBody = { ...sessionProviderKeys(overrides) };
  if (overrides.serper) body.serperKey = overrides.serper;
  if (overrides.firecrawl) body.firecrawlKey = overrides.firecrawl;
  if (overrides.tavily) body.tavilyKey = overrides.tavily;
  if (overrides.cohere) body.cohereKey = overrides.cohere;
  const chosen = chosenRunFields(facts.adminConfig, settings);
  Object.assign(body, chosen);
  const leaders = placedLeaders(scenario, size, chosenLeaders(scenario.id, settings));
  if (leaders) body.actors = leaders.map(({ leader }) => actorForLaunch(leader));
  body.turns = turns;
  body.seed = figures.seed ?? scenario.setup.defaultSeed ?? DEFAULT_SEED;
  body.population = people;
  const startTime = figures.startTime ?? scenario.setup.defaultStartTime;
  const timePerTurn = figures.timePerTurn ?? scenario.setup.defaultTimePerTurn;
  if (startTime !== undefined) body.startTime = startTime;
  if (timePerTurn !== undefined) body.timePerTurn = timePerTurn;
  body.captureSnapshots = true;
  body.quickstart = { scenarioId: scenario.id };

  // The words name a provider and its models only where Settings holds a
  // choice that decides them: the provider the run goes to, a cost profile
  // or a role's model. One saved key decides the provider the server runs
  // on, so a choice of the other one alone names neither.
  const provider = runProvider(choice, overrides, facts.adminConfig);
  const shaped = who !== 'host' && (choice.provider === provider || choice.profileId !== undefined || chosen.models !== undefined);
  const models = !shaped ? undefined
    : isTieredProvider(provider) ? tierModels(provider, choice.profileId ?? DEFAULT_PROFILE, handPicked(choice, provider).changed)
      : chosen.models as Record<string, string> | undefined;
  const batch = effectiveBatch(facts, settings);

  return {
    payer: who,
    size,
    turns,
    people,
    departments: effectiveDepartments(facts, scenario, who),
    events: eventsPerTurn(scenario),
    ...(shaped ? { provider } : {}),
    ...(models ? { models } : {}),
    ...(batch === undefined ? {} : { batch }),
    body,
  };
}

/** About how long a run of this many turns takes on the host's keys, in minutes, to the nearest half. */
export function minutesForTurns(turns: number): number {
  return Math.round((turns * SECONDS_A_TURN) / 60 * 2) / 2;
}

/** Half minutes as a figure: 3.5 gives "3½", 4 gives "4", 0.5 gives "½". */
export const formatMinutes = minutesFigure;

/** A provider's id as its name is written. */
export function providerName(id: string): string {
  const known: Record<string, string> = { openai: 'OpenAI', anthropic: 'Anthropic' };
  return known[id.trim().toLowerCase()] ?? id;
}

/** The saved models as one list of their ids, each once, in the order they were saved. */
export function modelNames(models: Record<string, string>): string {
  return [...new Set(Object.values(models))].join(', ');
}

/**
 * The provider whose key the visitor saved, by name, when the saved keys
 * tell which: the one provider with a key, or with a key for both, the one
 * Settings names.
 */
export function keyProviderName(settings: LaunchSettings): string | undefined {
  const keys = sessionProviderKeys(settings.overrides);
  if (keys.apiKey && !keys.anthropicKey) return providerName('openai');
  if (keys.anthropicKey && !keys.apiKey) return providerName('anthropic');
  const chosen = settings.choice.provider;
  if (keys.apiKey && keys.anthropicKey && (chosen === 'openai' || chosen === 'anthropic')) return providerName(chosen);
  return undefined;
}
