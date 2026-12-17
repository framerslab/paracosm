/**
 * The digest of the saved pair run that the landing page replays on its
 * first screen. The dashboard's build reads the pinned run
 * (`pinned-run.json` beside this file, the events GET /sessions/:id/replay
 * served, cut to what the page shows) and writes this digest beside itself
 * as `landing-replay.json`; the server sends that file at
 * GET /landing-replay.json and the page draws both timelines from it.
 * The page asks no model and no saved-run store for anything.
 *
 * The digest also says what the run started from, read from the run and the
 * scenario files in scenarios/: the brief the run was compiled from when its
 * stream carries one, else the summary its scenario file states. The pinned
 * run is the team's own, so a brief it carries is the team's words, never a
 * visitor's.
 *
 * The digest carries every measure the run tracks, read from each turn's
 * `turn_done.metrics`: per frame and side the value each colony ends the
 * turn with, turn 0's starting values, and each measure's label, unit,
 * format and which way is better, read from the run's scenario file. The
 * page draws its table of measures from these alone, so another stored
 * pair run shows its own measures in its scenario's words.
 *
 * The digest carries what each turn rested on, in the order the run recorded
 * it: each tool a department forged, with what it takes, what it gives and
 * the judge's verdict; the sources each department's report cited, with their
 * addresses; and each leader's decision. Each person carries their mood at
 * the turn, and the people who spoke carry their words.
 *
 * Each leader carries its HEXACO scores and the orders it runs on, which the
 * leader's card on the page shows: the orders the run records, else, for a
 * leader who is one of its scenario file's preset leaders, the preset's.
 *
 * A build whose pinned run is not a pair of 6 to 8 turns fails here and
 * names the run: the page's run line holds turn 0, each turn and the
 * verdict, 8 to 10 frames.
 */
import { peopleOfNote } from '../components/viz/grid/crowd';
import { leaderOrders, ordersText, presetLeadersOf, type OrdersFrom } from '../components/shared/leaderOrders';

/** One event of a saved run's replay stream, as the server sent it. */
export interface SavedRunEvent {
  event: string;
  data: unknown;
}

/** A saved run as the landing page's build reads it. */
export interface SavedRun {
  session: string;
  title?: string;
  scenario?: string;
  eventCount?: number;
  /**
   * The shared roster before either commander makes an assignment, and,
   * for a run started with resources of its own, the measures it started
   * with. Without them turn 0 reads the starting colony the run's opening
   * `active_scenario` event records, then the starts every run takes from
   * its scenario: the scenario file's declared starts, with the roster as
   * the population.
   */
  start?: { agents: unknown[]; metrics?: Record<string, number> };
  events: SavedRunEvent[];
}

/**
 * A person at a frame: [index in `names`, index in `departments`, 1 alive or
 * 0 dead, 1 named on the page or 0, index in `moods`, or -1 where the run
 * records none].
 */
export type ReplayPerson = [number, number, 0 | 1, 0 | 1, number];

/** A tool a department forged during a turn, with the judge's verdict. */
export interface ReplayTool {
  name: string;
  department: string;
  passed: boolean;
  /** The judge's confidence, 0 to 1. */
  score: number;
  /** What the tool does, in its department's words; '' where the run records none. */
  about: string;
  /** The names of what the tool takes and what it gives back. */
  inputs: string[];
  outputs: string[];
  /** Why the judge rejected the tool; '' for a tool that passed. */
  reason: string;
}

/** A source a department's report cited. */
export interface ReplaySource {
  text: string;
  /** Its address, http or https; '' where the run records none a page can open. */
  url: string;
}

/**
 * One thing a turn recorded, for the side (0 or 1) it happened on: a forged
 * tool (its index in the side's `tools`), a department's report with the
 * sources it cited (indexes in `LandingReplay.sources`), or the leader's
 * decision (the side's `decision`).
 */
export type ReplayTraceItem =
  | { side: 0 | 1; kind: 'tool'; tool: number }
  | { side: 0 | 1; kind: 'report'; department: number; sources: number[] }
  | { side: 0 | 1; kind: 'decision' };

/** What one leader's timeline held at the end of a turn. */
export interface ReplaySide {
  /** The turn's event as the scenario or the event director wrote it. */
  event: string;
  /** Whether the event director wrote the event from what had happened so far. */
  emergent: boolean;
  decision: string;
  /** The outcome class: risky_success, risky_failure, conservative_success or conservative_failure. */
  outcome: string;
  tools: ReplayTool[];
  population: number;
  births: number;
  deaths: number;
  /** Morale, 0 to 1. */
  morale: number;
  people: ReplayPerson[];
  /** What people said of the turn's event: [index in `names`, their words]. */
  words: Array<[number, string]>;
  /**
   * The value of each measure in `LandingReplay.measures`, in that order,
   * as the turn's `turn_done.metrics` holds it; null where the turn holds
   * none. A `percent` measure is a fraction.
   */
  metrics: Array<number | null>;
}

/** A measure the run tracks: a key of its turns' `turn_done.metrics`, in its scenario's words. */
export interface ReplayMeasure {
  /** The key in each turn's `turn_done.metrics`. */
  id: string;
  /** The scenario's label: its `metrics` entry's, else its world field's, else the key. */
  label: string;
  /** The world field's unit where it adds to the label (`kW`, `months`), the scenario's currency on a `currency` measure, else ''. */
  unit: string;
  /** How a value is written; a `percent` value is a fraction (0.85 reads 85%). */
  format: 'number' | 'percent' | 'currency' | 'duration';
  /** Which way is better: the scenario's `better`, higher where it says nothing. */
  better: 'higher' | 'lower';
}

/** One turn of the run, both timelines side by side. */
export interface ReplayFrame {
  turn: number;
  year: number;
  /** The run's spend at the end of this turn, both timelines together. */
  cost: { usd: number; tokens: number };
  sides: [ReplaySide, ReplaySide];
  /** The turn's tools, reports and decisions on both sides, in the order the run recorded them. */
  trace: ReplayTraceItem[];
}

/** A leader of the pair. */
export interface ReplayLeader {
  name: string;
  archetype: string;
  hexaco: Record<string, number>;
  /**
   * The leader's profile on another trait model (`ai-agent`, say), as the
   * run's roster or the leader's artifact records it: the card shows that
   * model's axes. Left out for a HEXACO leader.
   */
  traitProfile?: { modelId: string; traits: Record<string, number> };
  /**
   * The orders the leader runs on, in full, which the leader's card on the
   * page shows: those the run records (its opening roster's, else the
   * leader's artifact's), else, for one of the scenario's preset leaders,
   * the preset's (components/shared/leaderOrders.ts); '' when neither holds any.
   */
  instructions: string;
  /** Where `instructions` come from: the run's record, the scenario's preset leader, or nowhere. The card says which. */
  instructionsFrom: OrdersFrom;
}

/**
 * What a run started from: the brief it was compiled from (`brief`), or,
 * for a run of a scenario as its file stands, the summary that file states
 * (`premise`).
 */
export interface ReplayInput {
  kind: 'brief' | 'premise';
  text: string;
}

/** The digest the landing page loads. */
export interface LandingReplay {
  session: string;
  title: string;
  scenario: string;
  seed: number;
  turns: number;
  /** How many events the saved run holds. */
  events: number;
  /** When the run started: the earliest start its leaders' artifacts record; '' where they record none. */
  startedAt: string;
  /** When the run finished, as the stream's complete event stamped it. */
  completedAt: string;
  cost: { usd: number; llmCalls: number; tokens: number };
  /** What the run started from, as the run and its scenario file state it. */
  input: ReplayInput;
  departments: string[];
  names: string[];
  /** The moods people hold over the run, as the run names them. */
  moods: string[];
  /** Every source the run's reports cite, once each. */
  sources: ReplaySource[];
  leaders: [ReplayLeader, ReplayLeader];
  /** Every measure the run's turns track, in the scenario's order: its header measures, its other measures, then its world's. */
  measures: ReplayMeasure[];
  /** Turn 0: the people both colonies start with, all alive, and the value of each measure in `measures` they start with. */
  start: { year: number; people: ReplayPerson[]; metrics: number[] };
  frames: ReplayFrame[];
  verdict: {
    /** The verdict's display name, kept for existing replay readers. */
    winner: string;
    /** The winner field from the run's verdict. */
    winnerCode: 'A' | 'B' | 'tie';
    headline: string;
    /** Each leader's people at the end, in the leaders' order. */
    population: [number, number];
    /** The first turn whose event or outcome differs between the two timelines. */
    splitTurn: number;
    /** The first turn whose event, as the scenario or the event director wrote it, differs between the two timelines. */
    eventSplitTurn: number | null;
  };
}

/** The fewest and the most turns the page's run line is laid out for. */
export const REPLAY_MIN_TURNS = 6;
export const REPLAY_MAX_TURNS = 8;
/** How many people turn 0 names on the page. */
export const REPLAY_NAMED = 5;

type Fields = Record<string, unknown>;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function figure(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** The texts of a list, its other values left out. */
function texts(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item !== '') : [];
}

/** An address a page can link: http or https, else ''. */
function webAddress(value: unknown): string {
  try {
    const { protocol } = new URL(text(value));
    return protocol === 'https:' || protocol === 'http:' ? text(value) : '';
  } catch {
    return '';
  }
}

/** A value kept to four decimals, which keeps the digest small and every shown figure exact. */
function kept(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

interface SimEvent {
  type: string;
  leader: string;
  data: Fields;
}

/** The `sim` events of the stream, each with its type, its leader and its fields. */
function simEvents(run: SavedRun): SimEvent[] {
  const events: SimEvent[] = [];
  for (const event of run.events) {
    if (event.event !== 'sim' || !isFields(event.data)) continue;
    const { type, leader, data } = event.data;
    if (typeof type === 'string' && typeof leader === 'string' && isFields(data)) events.push({ type, leader, data });
  }
  return events;
}

/** The data of the stream's first event of a kind, if it has one. */
function streamEvent(run: SavedRun, kind: string): Fields | null {
  const found = run.events.find(event => event.event === kind && isFields(event.data));
  return found && isFields(found.data) ? found.data : null;
}

interface Agent {
  id: string;
  name: string;
  department: string;
  alive: boolean;
  marsborn: boolean;
  featured: boolean;
  mood: string;
  /** The last thing the person remembers, as the snapshot keeps it. */
  remembers: string;
}

function agentsOf(snapshot: Fields): Agent[] {
  const agents = Array.isArray(snapshot.agents) ? snapshot.agents : [];
  return agents.filter(isFields).map(agent => ({
    id: text(agent.agentId),
    name: text(agent.name),
    department: text(agent.department),
    alive: agent.alive === true,
    marsborn: agent.marsborn === true,
    featured: agent.featured === true,
    mood: text(agent.mood),
    remembers: Array.isArray(agent.shortTermMemory) ? text(agent.shortTermMemory.at(-1)) : '',
  })).filter(agent => agent.id !== '');
}

/**
 * What a run started from: the brief its `active_scenario` frame carries
 * when the run was compiled from one, else the summary (`labels.summary`)
 * of the scenario file with the frame's scenario id, or with the run's
 * scenario name when the frame names no id. A replay that withholds the
 * brief sends it as null, and the scenario's own words stand.
 */
function inputOf(scenario: Fields | null, file: Fields | null): ReplayInput | null {
  const brief = scenario ? text(scenario.seedText).trim() : '';
  if (brief !== '') return { kind: 'brief', text: brief };
  const summary = file && isFields(file.labels) ? text(file.labels.summary).trim() : '';
  return summary !== '' ? { kind: 'premise', text: summary } : null;
}

/**
 * The leader a result's artifact records (`scenarioExtensions.paracosmInternal.leader`,
 * with its orders and trait profile), found by the name the artifact keeps
 * for its leader; null where no result records one.
 */
function artifactLeader(run: SavedRun, name: string): Fields | null {
  for (const event of run.events) {
    if (event.event !== 'result' || !isFields(event.data) || !isFields(event.data.artifact)) continue;
    const extensions = event.data.artifact.scenarioExtensions;
    const internal = isFields(extensions) ? extensions.paracosmInternal : null;
    const leader = isFields(internal) ? internal.leader : null;
    if (isFields(leader) && leader.name === name) return leader;
  }
  return null;
}

/** A recorded profile on a trait model other than HEXACO, as `{ traitProfile }`, from the first source that holds one; else nothing. */
function profileOf(...sources: unknown[]): Pick<ReplayLeader, 'traitProfile'> {
  for (const source of sources) {
    if (!isFields(source) || typeof source.modelId !== 'string' || source.modelId === 'hexaco' || !isFields(source.traits)) continue;
    const traits = Object.entries(source.traits).filter((entry): entry is [string, number] => isNumber(entry[1]));
    if (traits.length > 0) return { traitProfile: { modelId: source.modelId, traits: Object.fromEntries(traits) } };
  }
  return {};
}

/**
 * The scenario file a run was played from: the one with its
 * `active_scenario` frame's id, or with the run's scenario name when the
 * frame names no id.
 */
function scenarioFileOf(scenario: Fields | null, scenarioName: string, scenarioFiles: readonly unknown[]): Fields | null {
  const id = scenario ? text(scenario.id) : '';
  const files = scenarioFiles.filter(isFields);
  return files.find(candidate => id !== '' && candidate.id === id) ??
    files.find(candidate => id === '' && scenarioName !== '' && isFields(candidate.labels) && candidate.labels.name === scenarioName) ??
    null;
}

/** Units a label or a format already says, so a measure does not repeat them (as the verdict's score rows read them). */
const SILENT_UNITS = new Set(['', '%', 'frac', 'score', 'people']);
const FORMATS = new Set(['number', 'percent', 'currency', 'duration']);

/** Whether a label already names a unit as a word of its own: `Power (kW)` names kW, `Momentum` does not name m. */
function namesUnit(label: string, unit: string): boolean {
  if (unit === '') return false;
  const escaped = unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'iu').test(label);
}

/** A world field of the scenario file: `world.metrics.<id>`, else `world.capacities.<id>`. */
function worldField(file: Fields | null, id: string): Fields | null {
  const world = file && isFields(file.world) ? file.world : null;
  for (const bag of ['metrics', 'capacities']) {
    const fields = world && isFields(world[bag]) ? world[bag] as Fields : null;
    const field = fields ? fields[id] : undefined;
    if (isFields(field)) return field;
  }
  return null;
}

/**
 * The measures a run tracks: every key its turns' `turn_done.metrics` hold,
 * in the scenario's order (its `ui.headerMetrics`, its `metrics`, then its
 * world's metrics and capacities, then the order the run first sent them),
 * each in the scenario's words as the verdict's score rows read them
 * (src/cli/verdict-scores.ts): the label of its `metrics` entry, else of its
 * world field, else the key; the world field's unit unless the label or the
 * format already says it; higher is better unless the entry says lower. A
 * percent measure whose field holds 0 to 100 is read as a fraction, so the
 * page reads every percent alike.
 */
function measuresOf(file: Fields | null, keys: readonly string[]): Array<ReplayMeasure & { scale: number | null }> {
  const declared = file && Array.isArray(file.metrics) ? file.metrics.filter(isFields) : [];
  const entryOf = (id: string): Fields | undefined =>
    declared.find(entry => entry.id === id) ?? declared.find(entry => entry.source === `metrics.${id}`);
  const ui = file && isFields(file.ui) ? file.ui : null;
  const header = ui && Array.isArray(ui.headerMetrics) ? ui.headerMetrics.filter(isFields) : [];
  const world = file && isFields(file.world) ? file.world : null;
  const worldKeys = (['metrics', 'capacities'] as const)
    .flatMap(bag => world && isFields(world[bag]) ? Object.keys(world[bag] as Fields) : []);
  const order = [
    ...header.map(entry => text(entry.id)),
    ...declared.map(entry => {
      const source = text(entry.source);
      return source.startsWith('metrics.') ? source.slice('metrics.'.length) : text(entry.id);
    }),
    ...worldKeys,
    ...keys,
  ];
  const ranked = [...new Set(order)].filter(id => keys.includes(id));
  const currency = file && isFields(file.labels) ? text(file.labels.currency) : '';
  return ranked.map(id => {
    const entry = entryOf(id);
    const field = worldField(file, id);
    const headerFormat = header.find(item => item.id === id)?.format;
    const unitOf = field ? text(field.unit) : '';
    const named = entry && FORMATS.has(text(entry.format)) ? text(entry.format)
      : FORMATS.has(text(headerFormat)) ? text(headerFormat) : 'number';
    // A field held as a fraction or in per cent reads as a percent whatever its entry says.
    const format = (named === 'percent' || unitOf === 'frac' || unitOf === '%' ? 'percent' : named) as ReplayMeasure['format'];
    // A percent field's declared ceiling says whether it holds 0 to 100;
    // without one, its start and its recorded values do (buildLandingReplay).
    const ceiling = field?.max;
    const scale = format !== 'percent' ? 1 : isNumber(ceiling) ? (ceiling > 1 ? 100 : 1) : null;
    const label = text(entry?.label).trim() || text(field?.label).trim() || id;
    const unit = format === 'currency' ? (unitOf && !SILENT_UNITS.has(unitOf) ? unitOf : currency)
      : format === 'percent' || SILENT_UNITS.has(unitOf) ? '' : unitOf;
    return {
      id,
      label,
      // A label that already names its unit (`Power (kW)`) keeps it once.
      unit: namesUnit(label, unit) ? '' : unit,
      format,
      better: entry?.better === 'lower' ? 'lower' : 'higher',
      scale,
    };
  });
}

/**
 * Builds the landing page's digest from a saved pair run and the scenario
 * files in scenarios/ (each file's parsed JSON). Throws, naming the run,
 * when it is not a pair of 6 to 8 turns or lacks a turn's start, decision,
 * outcome, snapshot or end for a leader, the shared starting colony, a
 * starting value for a measure it tracks, a divergence, the verdict, or
 * both a brief and its scenario file's summary.
 */
export function buildLandingReplay(run: SavedRun, scenarioFiles: readonly unknown[]): LandingReplay {
  const named = `The pinned run ${run.session}`;
  const status = run.events
    .filter(event => event.event === 'status' && isFields(event.data) && Array.isArray(event.data.actors))
    .map(event => event.data as Fields)[0];
  const actors = status && Array.isArray(status.actors) ? status.actors.filter(isFields) : [];
  if (actors.length !== 2) {
    throw new Error(`${named} has ${actors.length} leaders; the landing page replays a pair.`);
  }
  const leaders = actors.map(actor => ({
    name: text(actor.name),
    archetype: text(actor.archetype),
    hexaco: Object.fromEntries(Object.entries(isFields(actor.hexaco) ? actor.hexaco : {})
      .filter(([, value]) => typeof value === 'number')) as Record<string, number>,
    ...profileOf(actor.traitProfile, artifactLeader(run, text(actor.name))?.traitProfile),
    instructions: ordersText(actor.instructions) || ordersText(artifactLeader(run, text(actor.name))?.instructions),
    instructionsFrom: 'none' as OrdersFrom,
  })) as [ReplayLeader, ReplayLeader];

  const sim = simEvents(run);
  /** The last event of a type for a leader and a turn: a director's placeholder start comes before the real one. */
  const last = (type: string, leader: string, turn: number): Fields | null => {
    let found: Fields | null = null;
    for (const event of sim) {
      if (event.type === type && event.leader === leader && event.data.turn === turn) found = event.data;
    }
    return found;
  };
  const snapshotTurns = sim.filter(event => event.type === 'systems_snapshot').map(event => figure(event.data.turn));
  const turns = snapshotTurns.length > 0 ? Math.max(...snapshotTurns) : 0;
  if (turns < REPLAY_MIN_TURNS || turns > REPLAY_MAX_TURNS) {
    throw new Error(`${named} has ${turns} turns; the landing page replays a pair of ${REPLAY_MIN_TURNS} to ${REPLAY_MAX_TURNS} turns.`);
  }

  const needed = (type: string, leader: string, turn: number): Fields => {
    const found = last(type, leader, turn);
    if (!found) throw new Error(`${named} has no ${type} for ${leader} at turn ${turn}.`);
    return found;
  };

  const names: string[] = [];
  const nameIndex = new Map<string, number>();
  const departments: string[] = [];
  const indexOf = (id: string, name: string): number => {
    // Birth IDs can coincide across timelines even when their recorded names differ.
    const key = JSON.stringify([id, name]);
    let index = nameIndex.get(key);
    if (index === undefined) {
      index = names.length;
      names.push(name);
      nameIndex.set(key, index);
    }
    return index;
  };
  const departmentOf = (department: string): number => {
    let index = departments.indexOf(department);
    if (index === -1) {
      index = departments.length;
      departments.push(department);
    }
    return index;
  };

  const moods: string[] = [];
  const moodOf = (mood: string): number => {
    if (mood === '') return -1;
    if (!moods.includes(mood)) moods.push(mood);
    return moods.indexOf(mood);
  };
  const sources: ReplaySource[] = [];
  const sourceOf = (cited: Fields): number => {
    const source = { text: text(cited.text).trim(), url: webAddress(cited.url) };
    const index = sources.findIndex(known => known.text === source.text && known.url === source.url);
    return index === -1 ? sources.push(source) - 1 : index;
  };

  // Turn 1 snapshots already contain the commanders' department assignments.
  // Check their original people against the pinned roster and draw turn 0 from that roster.
  if (!isFields(run.start) || !Array.isArray(run.start.agents) || run.start.agents.length === 0) {
    throw new Error(`${named} has no starting colony.`);
  }
  const startingPeople = agentsOf(run.start);
  const startingNames = new Map(startingPeople.map(agent => [agent.id, agent.name]));
  if (startingNames.size !== run.start.agents.length ||
      startingPeople.some(agent => !agent.name || !agent.department || !agent.alive || agent.marsborn)) {
    throw new Error(`${named} has an invalid starting colony.`);
  }
  for (const leader of leaders) {
    const firstAgents = agentsOf(needed('systems_snapshot', leader.name, 1)).filter(agent => !agent.marsborn);
    const firstNames = new Map(firstAgents.map(agent => [agent.id, agent.name]));
    if (firstNames.size !== firstAgents.length || firstNames.size !== startingNames.size ||
        startingPeople.some(agent => firstNames.get(agent.id) !== agent.name)) {
      throw new Error(`${named} has different starting people in ${leader.name}’s timeline.`);
    }
  }
  // The people of note by Watch's own rule (crowd.ts, `peopleOfNote`): each leader's first roster that features
  // anyone, the starting colony only where none does. The home page names one list for both colonies, so a run
  // whose leaders' lists differ cannot be shown as Watch shows it.
  const ofNote = leaders.map(leader => peopleOfNote([
    ...Array.from({ length: turns }, (_, at) => agentsOf(needed('systems_snapshot', leader.name, at + 1))),
    startingPeople,
  ].map(roster => roster.map(agent => ({ agentId: agent.id, featured: agent.featured, alive: agent.alive })))));
  if (ofNote.some(list => list.join('|') !== ofNote[0].join('|'))) {
    throw new Error(`${named} has different people of note in its leaders’ timelines.`);
  }
  const namedIds = new Set(ofNote[0].slice(0, REPLAY_NAMED));
  const personOf = (agent: Agent, alive: boolean): ReplayPerson => [
    indexOf(agent.id, agent.name),
    departmentOf(agent.department),
    alive ? 1 : 0,
    namedIds.has(agent.id) ? 1 : 0,
    moodOf(agent.mood),
  ];
  const firstYear = figure(needed('turn_start', leaders[0].name, 1).time);

  // The measures: every key the turns' ends hold, in the scenario file's words.
  const scenario = streamEvent(run, 'active_scenario');
  const scenarioName = run.scenario ?? (scenario ? text(scenario.name) : '');
  const file = scenarioFileOf(scenario, scenarioName, scenarioFiles);
  // A leader the run records no orders for takes its scenario's, where it is one of the scenario's preset leaders.
  for (const leader of leaders) {
    const orders = leaderOrders(leader.instructions, leader, presetLeadersOf(file));
    leader.instructions = orders.text;
    leader.instructionsFrom = orders.from;
  }
  // What the run started from comes first: a run with no brief and no scenario file says so, before its measures need the file's starts.
  const input = inputOf(scenario, file);
  if (!input) throw new Error(`${named} has no brief, and its scenario file states no summary.`);
  const turnMetrics = (leader: string, turn: number): Fields => {
    const metrics = needed('turn_done', leader, turn).metrics;
    return isFields(metrics) ? metrics : {};
  };
  const keys: string[] = [];
  for (let turn = 1; turn <= turns; turn++) {
    for (const leader of leaders) {
      for (const [key, value] of Object.entries(turnMetrics(leader.name, turn))) {
        if (isNumber(value) && !keys.includes(key)) keys.push(key);
      }
    }
  }
  const tracked = measuresOf(file, keys);
  // Turn 0: what the run records it started with; else the common starting
  // colony its opening event records, as the kernel built it after the
  // launch's own starting resources (src/runtime/orchestrator/snapshot-agents.ts);
  // else what every run of its scenario starts with (src/engine/core/kernel.ts):
  // the roster as the population and the scenario file's declared starts.
  const recordedStart = isFields(run.start) && isFields(run.start.metrics) ? run.start.metrics : {};
  const colony = scenario && isFields(scenario.startingColony) ? scenario.startingColony : null;
  const openingStart = colony && isFields(colony.metrics) ? colony.metrics : {};
  const startOf = (id: string): number => {
    if (isNumber(recordedStart[id])) return recordedStart[id] as number;
    if (isNumber(openingStart[id])) return openingStart[id] as number;
    if (id === 'population') return startingPeople.length;
    const declared = worldField(file, id)?.initial;
    if (isNumber(declared)) return declared;
    throw new Error(`${named} has no starting value for ${id}; record it in the run's start.metrics.`);
  };
  const rawStart = tracked.map(measure => startOf(measure.id));
  const rawValues = (leader: string, turn: number): Array<number | null> => {
    const metrics = turnMetrics(leader, turn);
    return tracked.map(measure => isNumber(metrics[measure.id]) ? metrics[measure.id] as number : null);
  };
  // A percent measure is kept as a fraction: one that holds 0 to 100 is read in hundredths.
  const scales = tracked.map((measure, index) => {
    if (measure.scale !== null) return measure.scale;
    const values = [rawStart[index], ...leaders.flatMap(leader =>
      Array.from({ length: turns }, (_, turn) => rawValues(leader.name, turn + 1)[index]))];
    return values.some(value => value !== null && Math.abs(value) > 1) ? 100 : 1;
  });
  const measures: ReplayMeasure[] = tracked.map(measure => ({
    id: measure.id, label: measure.label, unit: measure.unit, format: measure.format, better: measure.better,
  }));
  const valuesOf = (raw: Array<number | null>): Array<number | null> =>
    raw.map((value, index) => value === null ? null : kept(value / scales[index]));
  const start = {
    year: firstYear,
    people: startingPeople.map(agent => personOf(agent, true)),
    metrics: valuesOf(rawStart) as number[],
  };

  const tools = (leader: string, turn: number): ReplayTool[] => sim
    .filter(event => event.type === 'forge_attempt' && event.leader === leader && event.data.turn === turn)
    .map(event => ({
      name: text(event.data.name),
      department: text(event.data.department),
      passed: event.data.approved === true,
      score: figure(event.data.confidence),
      about: text(event.data.description).trim(),
      inputs: texts(event.data.inputFields),
      outputs: texts(event.data.outputFields),
      reason: event.data.approved === true ? '' : text(event.data.errorReason).trim(),
    }));

  /** A turn's tools, reports and decisions on both sides, in the order the stream recorded them. */
  const traceOf = (turn: number): ReplayTraceItem[] => {
    const items: ReplayTraceItem[] = [];
    const forged = [0, 0];
    for (const event of sim) {
      const side = leaders.findIndex(leader => leader.name === event.leader) as 0 | 1 | -1;
      if (side === -1 || event.data.turn !== turn) continue;
      if (event.type === 'forge_attempt') items.push({ side, kind: 'tool', tool: forged[side]++ });
      if (event.type === 'decision_made') items.push({ side, kind: 'decision' });
      if (event.type === 'specialist_done') {
        const list = Array.isArray(event.data.citationList) ? event.data.citationList.filter(isFields) : [];
        const cited = [...new Set(list.filter(item => text(item.text).trim() !== '').map(sourceOf))];
        if (cited.length > 0) items.push({ side, kind: 'report', department: departmentOf(text(event.data.department)), sources: cited });
      }
    }
    return items;
  };

  /**
   * What people said of a turn's event: the reactions the run recorded, then,
   * for the people the page names, what their snapshot remembers of that
   * event (`Event "<its title>": <their words>`).
   */
  const wordsOf = (leader: string, turn: number, title: string, people: Agent[]): Array<[number, string]> => {
    const said = new Map<string, string>();
    const reactions = last('agent_reactions', leader, turn)?.reactions;
    for (const reaction of Array.isArray(reactions) ? reactions.filter(isFields) : []) {
      if (text(reaction.quote).trim() !== '') said.set(text(reaction.agentId), text(reaction.quote).trim());
    }
    const opening = `Event "${title}": `;
    for (const person of people) {
      if (!said.has(person.id) && namedIds.has(person.id) && person.remembers.startsWith(opening)) {
        said.set(person.id, person.remembers.slice(opening.length).trim());
      }
    }
    return people.filter(person => said.has(person.id)).map(person => [indexOf(person.id, person.name), said.get(person.id)!]);
  };

  /** Both leaders' running spend at the end of a turn. */
  const spentBy = (turn: number): { usd: number; llmCalls: number; tokens: number } => {
    let usd = 0;
    let llmCalls = 0;
    let tokens = 0;
    for (const leader of leaders) {
      const cost = needed('turn_done', leader.name, turn)._cost;
      if (isFields(cost)) {
        usd += figure(cost.totalCostUSD);
        llmCalls += figure(cost.llmCalls);
        tokens += figure(cost.totalTokens);
      }
    }
    return { usd: Math.round(usd * 10_000) / 10_000, llmCalls, tokens };
  };

  const frames: ReplayFrame[] = [];
  for (let turn = 1; turn <= turns; turn++) {
    const sides = leaders.map(leader => {
      const opened = needed('turn_start', leader.name, turn);
      const snapshot = needed('systems_snapshot', leader.name, turn);
      return {
        event: text(opened.title),
        emergent: opened.emergent === true,
        decision: text(needed('decision_made', leader.name, turn).decision),
        outcome: text(needed('outcome', leader.name, turn).outcome),
        tools: tools(leader.name, turn),
        population: figure(snapshot.population),
        births: figure(snapshot.births),
        deaths: figure(snapshot.deaths),
        morale: figure(snapshot.morale),
        people: agentsOf(snapshot).map(agent => personOf(agent, agent.alive)),
        words: wordsOf(leader.name, turn, text(opened.title), agentsOf(snapshot)),
        metrics: valuesOf(rawValues(leader.name, turn)),
      } satisfies ReplaySide;
    }) as [ReplaySide, ReplaySide];
    const spent = spentBy(turn);
    frames.push({ turn, year: figure(needed('turn_start', leaders[0].name, turn).time), cost: { usd: spent.usd, tokens: spent.tokens }, sides, trace: traceOf(turn) });
  }

  const verdict = streamEvent(run, 'verdict');
  if (!verdict || text(verdict.winnerName) === '') throw new Error(`${named} has no verdict.`);
  const { winner } = verdict;
  if (winner !== 'A' && winner !== 'B' && winner !== 'tie') throw new Error(`${named} has an invalid verdict winner.`);
  const split = frames.find(frame => frame.sides[0].event !== frame.sides[1].event || frame.sides[0].outcome !== frame.sides[1].outcome);
  if (!split) throw new Error(`${named} has no event or outcome split.`);
  const eventSplit = frames.find(frame => frame.sides[0].event !== frame.sides[1].event);
  const end = frames[frames.length - 1].sides;

  const metadatas = run.events
    .filter(event => event.event === 'result' && isFields(event.data))
    .map(event => {
      const artifact = (event.data as Fields).artifact;
      return isFields(artifact) && isFields(artifact.metadata) ? artifact.metadata : null;
    });
  const seeds = metadatas.map(metadata => (metadata ? figure(metadata.seed) : 0));
  // The earliest start the leaders' artifacts record, which the FAQ page counts the run's time from.
  const starts = metadatas.map(metadata => (metadata ? text(metadata.startedAt) : '')).filter(at => Number.isFinite(Date.parse(at))).sort();
  const complete = streamEvent(run, 'complete');

  return {
    session: run.session,
    title: run.title ?? '',
    scenario: scenarioName,
    seed: seeds[0] ?? 0,
    turns,
    events: run.eventCount ?? run.events.length,
    startedAt: starts[0] ?? '',
    completedAt: complete ? text(complete.timestamp) : '',
    // The run's cost: each leader's running total at the end of its last turn.
    cost: spentBy(turns),
    input,
    departments,
    names,
    moods,
    sources,
    leaders,
    measures,
    start,
    frames,
    verdict: {
      winner: text(verdict.winnerName),
      winnerCode: winner,
      headline: text(verdict.headline),
      population: [end[0].population, end[1].population],
      splitTurn: split.turn,
      eventSplitTurn: eventSplit?.turn ?? null,
    },
  };
}
