/**
 * The pure parts of a digital twin's run on the Run tab's Digital twin card:
 * the world it runs in, who decides in it, how many turns it takes, what of
 * those the request carries, and the one line that sets the length of the
 * change against the run's turns.
 *
 * A twin's turn stands at a time of its world. Turn 1 is at the world's
 * start time (`setup.defaultStartTime`, else 0) and each later turn one step
 * on (`setup.defaultTimePerTurn`, else 1), counted in the world's own unit
 * (`labels.timeUnitNoun`). The twin route passes neither figure, so the
 * engine reads both from the scenario (`runSimulation` in
 * src/runtime/orchestrator/index.ts, `buildTimeSchedule` in
 * src/runtime/util/runtime-helpers.ts). The change's duration reaches the
 * run as one line of its models' prompts, beside the time the run starts
 * (src/runtime/orchestrator/twin-context.ts): the models judge at each
 * turn's time whether the change is running. {@link changeSpanLine} states
 * the arithmetic of that, the times the turns stand at and where the
 * change's end falls among them, and nothing of what a model made of it:
 * a run's file records no turn as inside or outside the change.
 *
 * @module paracosm/dashboard/digital-twin/twin-run
 */
import type { ScenarioClientPayload } from '../../hooks/useScenario.js';
import { writtenLeaders } from '../quickstart/first-screen/runLeaders.js';
import { FREE_ORDER_CHARS, NBSP, countOf, demoCapLine } from '../quickstart/first-screen/words.js';

/** The turns a twin runs when its visitor sets none (TWIN_RUN_TURNS in src/server/digital-twin-example.ts). */
export const TWIN_DEFAULT_TURNS = 2;

/** The fewest and the most turns the twin route takes (`options.maxTurns` in src/server/routes/quickstart.ts). */
export const TWIN_TURN_BOUNDS = { min: 1, max: 6 } as const;

/** The seed the card's run takes. */
export const TWIN_SEED = 11;

/** The most people a twin's run holds, whatever its world declares (TWIN_MAX_POPULATION in src/server/routes/quickstart.ts). */
export const TWIN_MOST_PEOPLE = 100;

/**
 * The name of the leader a twin runs under when its request names none
 * (DEFAULT_DIGITAL_TWIN_LEADER in src/server/routes/quickstart.ts).
 */
export const DEFAULT_DECIDER = 'Cautious Methodical Evaluator';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A string's words, trimmed, or undefined for anything else or for blank text. */
const textOf = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/* The world. */

/** A scenario a twin can run in, as the card names it. */
export interface TwinWorld {
  id: string;
  name: string;
}

/** What one step of a world's time is called. */
export interface TimeUnit {
  one: string;
  many: string;
  /** Years in one unit, where the world declares it (`setup.yearsPerTimeUnit`). */
  years?: number;
}

/** A world's clock as a twin's run reads it. */
export interface WorldClock {
  /** Null where the world names no unit of time. */
  unit: TimeUnit | null;
  /** The time of turn 1. */
  start: number;
  /** The time from one turn to the next; null where the world states none above 0, and the engine spaces the turns by its own widening gaps. */
  perTurn: number | null;
}

/** A world's people and turns, as its file states them. */
export interface TwinWorldSize {
  people: number;
  /** The plural the world calls its people by. */
  noun: string;
  /** Its singular, where the card holds one; else the plural's own. */
  one?: string;
  turns: number;
}

/**
 * The world a twin runs in when its request names none: the one the server
 * compiles from scenarios/t2d-glp1-protocol.json. It is not in the server's
 * catalog, so no request can read it, and the card holds its name, its
 * clock and its size as that file states them (`labels.name`,
 * `labels.timeUnitNoun`, `setup.defaultStartTime`,
 * `setup.defaultTimePerTurn`, `setup.defaultPopulation`,
 * `labels.populationNoun`, `setup.defaultTurns`).
 */
export const TWIN_DEFAULT_WORLD: TwinWorld & { clock: WorldClock; size: TwinWorldSize } = {
  id: 't2d-glp1-protocol',
  name: 'T2D + GLP-1 Care',
  clock: { unit: { one: 'week', many: 'weeks' }, start: 1, perTurn: 2 },
  size: { people: 1, noun: 'patients', one: 'patient', turns: 6 },
};

/** Whether the twin route takes `id` as a scenario's (`scenarioId`, 3 to 80 characters). */
const idFits = (id: string): boolean => id.length >= 3 && id.length <= 80;

/**
 * The world a twin runs in: the one the visitor chose, else the chosen
 * example's own, else the scenario loaded on Run, else the server's own
 * twin world. `listed` holds the ids the server's list names once it has
 * loaded, each with its name: a world it lacks is passed over, and when
 * that world is the visitor's choice it comes back as `letGo`, so the card
 * can say so. The scenario loaded on Run needs no listing, since the list
 * leaves out some the server opens by their id; `onRun` is null once the
 * server says it holds that one no more. `opens` is the id of the visitor's
 * choice where the list lacks it and the server has not said it is gone: that
 * world stands too. The world carries the name the
 * list gives it now, so one renamed since it was chosen is called by its
 * new name.
 */
export function twinWorld(o: {
  chosen: TwinWorld | null;
  example?: TwinWorld | null;
  onRun: TwinWorld | null;
  listed: ReadonlyMap<string, string | undefined> | null;
  opens?: string | null;
}): { world: TwinWorld; letGo: TwinWorld | null } {
  const held = (world: TwinWorld | null | undefined): boolean => !!world && idFits(world.id)
    && (o.listed === null || o.listed.has(world.id) || world.id === TWIN_DEFAULT_WORLD.id || world.id === o.onRun?.id || world.id === o.opens);
  const world = [o.chosen, o.example, o.onRun].find((candidate): candidate is TwinWorld => held(candidate))
    ?? { id: TWIN_DEFAULT_WORLD.id, name: TWIN_DEFAULT_WORLD.name };
  // The server's own twin world is named by the card, whatever a listed copy of its id is called.
  const named = world.id === TWIN_DEFAULT_WORLD.id ? undefined : textOf(o.listed?.get(world.id));
  return { world: named ? { id: world.id, name: named } : world, letGo: o.chosen !== null && !held(o.chosen) ? o.chosen : null };
}

/**
 * The worlds the World control offers: the server's own twin world first,
 * then the listed built-ins, then the visitor's own. A world the card
 * knows of without the list (the one chosen, the scenario loaded on Run)
 * stands with the built-ins until the list names it. A world whose id the
 * twin route would refuse is left out.
 */
export function twinWorldChoices(o: {
  bundled: ReadonlyArray<{ id: string; name?: string }>;
  yours: ReadonlyArray<{ id: string; name?: string }>;
  known: readonly TwinWorld[];
}): { bundled: TwinWorld[]; yours: TwinWorld[] } {
  const seen = new Set<string>([TWIN_DEFAULT_WORLD.id]);
  const take = (rows: ReadonlyArray<{ id: string; name?: string }>): TwinWorld[] => rows.flatMap((row) => {
    if (typeof row.id !== 'string' || !idFits(row.id) || seen.has(row.id)) return [];
    seen.add(row.id);
    return [{ id: row.id, name: textOf(row.name) ?? row.id }];
  });
  const bundled = take(o.bundled);
  const yours = take(o.yours);
  return { bundled: [{ id: TWIN_DEFAULT_WORLD.id, name: TWIN_DEFAULT_WORLD.name }, ...bundled, ...take(o.known)], yours };
}

/** A world's clock, read from the scenario as the engine reads it for a run that sets neither a start nor a time a turn. */
export function worldClock(scenario: Partial<Pick<ScenarioClientPayload, 'labels' | 'setup'>>): WorldClock {
  const labels = scenario.labels as { timeUnitNoun?: unknown; timeUnitNounPlural?: unknown } | undefined;
  const setup = scenario.setup as { defaultStartTime?: unknown; defaultTimePerTurn?: unknown; yearsPerTimeUnit?: unknown } | undefined;
  const one = textOf(labels?.timeUnitNoun)?.toLowerCase();
  const years = setup?.yearsPerTimeUnit;
  const start = setup?.defaultStartTime;
  const perTurn = setup?.defaultTimePerTurn;
  return {
    unit: one
      ? {
        one,
        many: textOf(labels?.timeUnitNounPlural)?.toLowerCase() ?? `${one}s`,
        ...(typeof years === 'number' && Number.isFinite(years) && years > 0 ? { years } : {}),
      }
      : null,
    start: typeof start === 'number' && Number.isFinite(start) ? start : 0,
    perTurn: typeof perTurn !== 'number' ? 1 : perTurn > 0 ? perTurn : null,
  };
}

/** The engine's gaps between turns for a world that states no time a turn above 0 (`buildTimeSchedule`). */
const WIDENING = [0, 2, 5, 8, 11, 14, 18, 23, 28, 33, 40, 50];

/** The time each turn of a run stands at, in the world's unit, as the engine schedules them. */
export function turnTimes(clock: Pick<WorldClock, 'start' | 'perTurn'>, turns: number): number[] {
  const { start, perTurn } = clock;
  return Array.from({ length: Math.max(0, Math.trunc(turns)) }, (_, index) => {
    if (perTurn !== null) return start + index * perTurn;
    return start + (WIDENING[index] ?? (WIDENING[WIDENING.length - 1] + (index - WIDENING.length + 1) * 5));
  });
}

/** A world's people and turns from its scenario; null where it states no turns. */
export function worldSize(scenario: Partial<Pick<ScenarioClientPayload, 'labels' | 'setup'>>): TwinWorldSize | null {
  const setup = scenario.setup as { defaultPopulation?: unknown; defaultTurns?: unknown } | undefined;
  const turns = setup?.defaultTurns;
  if (typeof turns !== 'number' || !Number.isSafeInteger(turns) || turns < 1) return null;
  const declared = setup?.defaultPopulation;
  return {
    // The people a run holds when its scenario names no whole number of at least 1 (declaredPopulation in src/engine/core/kernel.ts).
    people: typeof declared === 'number' && Number.isInteger(declared) && declared >= 1 ? declared : TWIN_MOST_PEOPLE,
    noun: textOf((scenario.labels as { populationNoun?: unknown } | undefined)?.populationNoun) ?? 'people',
    turns,
  };
}

/**
 * The line that says what a twin runs of its world where that is less than
 * the world names: "The demo runs 30 of 100 colonists for 3 of 6 turns."
 * `mostPeople` is the cap on the run's people: the hosted demo's on its own
 * keys, else the route's. Null where the twin runs every person for at
 * least the world's own turns.
 */
export function twinSizeLine(size: TwinWorldSize, turns: number, mostPeople: number = TWIN_MOST_PEOPLE): string | null {
  return demoCapLine({
    noun: size.noun,
    ...(size.one ? { one: size.one } : {}),
    people: { run: Math.min(size.people, mostPeople, TWIN_MOST_PEOPLE), own: size.people },
    // A twin set to more turns than its world names runs them all.
    turns: { run: turns, own: Math.max(turns, size.turns) },
  });
}

/* The decider. */

const HEXACO = ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'emotionality', 'honestyHumility'] as const;

/** The fields of a leader a model may have written (AI_AUTHORED_LEADER_FIELDS in src/engine/ai-authorship.ts). */
const AUTHORED_FIELDS = ['name', 'archetype', 'unit', 'hexaco', 'instructions'];
/** A model id as a written leader's source records it (AI_AUTHORSHIP_MODEL_PATTERN in src/engine/ai-authorship.ts). */
const AUTHOR_MODEL = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,159}$/;

/** A leader in the shape the twin route takes one (`LeaderSchema` in src/server/routes/quickstart.ts). */
export interface TwinDecider {
  name: string;
  archetype: string;
  unit?: string;
  hexaco: Record<(typeof HEXACO)[number], number>;
  instructions?: string;
  description?: string;
  aiAuthorship?: { model: string; fields: string[] };
}

/** A leader's source as the twin route takes it, or undefined for one it would refuse. */
function authorshipOf(value: unknown): TwinDecider['aiAuthorship'] {
  if (!isRecord(value)) return undefined;
  const { model, fields } = value;
  if (typeof model !== 'string' || !AUTHOR_MODEL.test(model)) return undefined;
  if (!Array.isArray(fields) || fields.length > AUTHORED_FIELDS.length) return undefined;
  const named = fields.filter((field): field is string => typeof field === 'string' && AUTHORED_FIELDS.includes(field));
  return named.length === fields.length ? { model, fields: named } : undefined;
}

/** The first `most` UTF-16 code units of `text`, never half of a surrogate pair. */
function firstChars(text: string, most: number): string {
  if (text.length <= most) return text;
  const before = text.charCodeAt(most - 1);
  return text.slice(0, before >= 0xd800 && before <= 0xdbff ? most - 1 : most);
}

/**
 * A leader as the twin route takes one, or null for one it would refuse: a
 * name of 1 to 80 characters, a title of 1 to 60 and all six scores from 0
 * to 1. Orders over the route's 400 characters are cut to the first 400,
 * as a free run reads them; a unit over 80 characters and a source the
 * route would refuse are left out, and the server gives the unit.
 */
export function deciderOf(leader: unknown): TwinDecider | null {
  if (!isRecord(leader)) return null;
  const { name, archetype, unit, hexaco, instructions, description, aiAuthorship } = leader;
  if (typeof name !== 'string' || !name.trim() || name.length > 80) return null;
  if (typeof archetype !== 'string' || !archetype.trim() || archetype.length > 60) return null;
  if (!isRecord(hexaco)) return null;
  const scores = {} as TwinDecider['hexaco'];
  for (const trait of HEXACO) {
    const score = hexaco[trait];
    if (typeof score !== 'number' || !(score >= 0 && score <= 1)) return null;
    scores[trait] = score;
  }
  const authored = authorshipOf(aiAuthorship);
  return {
    name,
    archetype,
    ...(typeof unit === 'string' && unit.trim() && unit.length <= 80 ? { unit } : {}),
    hexaco: scores,
    ...(typeof instructions === 'string' && instructions.trim() ? { instructions: firstChars(instructions, FREE_ORDER_CHARS) } : {}),
    ...(typeof description === 'string' && description.trim() ? { description } : {}),
    ...(authored ? { aiAuthorship: authored } : {}),
  };
}

/**
 * The deciders a world offers beside the default one: its own leaders, the
 * ones Run offers for that scenario (its first preset's), each once by
 * name, and none the twin route would refuse.
 */
export function worldDeciders(scenario: Partial<Pick<ScenarioClientPayload, 'presets'>>): TwinDecider[] {
  const written: unknown[] = Array.isArray(scenario.presets) ? writtenLeaders({ presets: scenario.presets }) : [];
  const names = new Set<string>();
  return written.flatMap((leader) => {
    const decider = deciderOf(leader);
    if (!decider || names.has(decider.name)) return [];
    names.add(decider.name);
    return [decider];
  });
}

/* The turns. */

/** The turns a field's text sets, or null where it holds no whole number from 1 to `most`. */
export function turnsOf(text: string, most: number = TWIN_TURN_BOUNDS.max): number | null {
  const typed = text.trim();
  if (!/^\d{1,3}$/.test(typed)) return null;
  const turns = Number(typed);
  return turns >= TWIN_TURN_BOUNDS.min && turns <= most ? turns : null;
}

/* What is kept, and what is posted. */

/** The world, the decider and the turns as the card keeps them with its other fields. */
export interface TwinRunDraft {
  /** The world the visitor chose; null while the card follows the example or the scenario loaded on Run. */
  world: TwinWorld | null;
  /** The leader the visitor chose; null for the default decider. */
  decider: TwinDecider | null;
  /** The Turns field's text. */
  turns: string;
}

/** The card's run as it opens: no world chosen, the default decider, 2 turns. */
export const DEFAULT_RUN_DRAFT: TwinRunDraft = { world: null, decider: null, turns: String(TWIN_DEFAULT_TURNS) };

/**
 * The Turns field's text: what the visitor set, or, where the field stands
 * at the default and the most turns a run can take here is under it, that
 * most. So a card on a demo capped at 1 turn opens on 1, a run it can take.
 */
export function turnsFieldText(kept: string, most: number = TWIN_TURN_BOUNDS.max): string {
  return kept === DEFAULT_RUN_DRAFT.turns && most >= TWIN_TURN_BOUNDS.min && most < TWIN_DEFAULT_TURNS ? String(most) : kept;
}

/** The kept run, each part read on its own: a part that is missing or of another shape is the default's. */
export function readRunDraft(kept: unknown): TwinRunDraft {
  if (!isRecord(kept)) return DEFAULT_RUN_DRAFT;
  const { world, decider, turns } = kept;
  const id = isRecord(world) ? world.id : undefined;
  const name = isRecord(world) ? world.name : undefined;
  return {
    world: typeof id === 'string' && idFits(id) ? { id, name: textOf(name) ?? id } : null,
    decider: deciderOf(decider),
    turns: typeof turns === 'string' && turns.length <= 3 ? turns : DEFAULT_RUN_DRAFT.turns,
  };
}

/** Whether the run is as the card opens it, so it is no draft of its own. */
export function isDefaultRun(run: TwinRunDraft): boolean {
  return run.world === null && run.decider === null && run.turns === DEFAULT_RUN_DRAFT.turns;
}

/** What a twin's request says of its world, its decider and its turns. */
export interface TwinRunRequest {
  /** Absent for the server's own twin world, which no id names. */
  scenarioId?: string;
  /** Absent for the default decider, which the server holds. */
  leader?: TwinDecider;
  options: { maxTurns: number; seed: number; costPreset: 'economy' };
}

/** The part of a twin's request the three controls set; `seed` is the card's unless a run is played again on its own. */
export function twinRunRequest(o: { world: TwinWorld; decider: TwinDecider | null; turns: number; seed?: number }): TwinRunRequest {
  return {
    ...(o.world.id === TWIN_DEFAULT_WORLD.id ? {} : { scenarioId: o.world.id }),
    ...(o.decider ? { leader: o.decider } : {}),
    options: { maxTurns: o.turns, seed: o.seed ?? TWIN_SEED, costPreset: 'economy' },
  };
}

/** The line under the three controls: the world, the decider and the turns in full, whatever the fields have room to show. */
export function twinRunLine(world: string, decider: string, turns: number | null): string {
  const runs = `This twin runs in ${world}, decided by ${decider}`;
  return turns === null ? `${runs}.` : `${runs}, for ${countOf(turns, 'turn', 'turns')}.`;
}

/**
 * An id for a subject or a change the visitor named and gave none: its name
 * in lower case with a dash between words, at most the 80 characters the
 * route takes, or `fallback` for a name with no letter or digit in it.
 */
export function idFromName(name: string, fallback: string): string {
  return name.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '') || fallback;
}

/** What Watch shows of a twin's run beside its subject and its change, as the card had them at the press. */
export interface TwinRunFacts {
  /** The world's name. */
  world: string;
  /** The world's scenario, by its id: Watch reads its measures and its unit of time by it. */
  worldId?: string;
  /** The decider's name. */
  decider: string;
  /** The turns the run was asked for; the server names the turns it takes as the run opens. */
  turns?: number;
  /** {@link changeSpanLine} for the run, where the world's clock was in hand at the press. */
  lasts?: string;
  /** Where it was not: what the line is made from once the world, read by its id, gives its clock. */
  unread?: { worldId: string; turns: number; duration?: ChangeDuration };
}

/* How long the change lasts against the run. */

/** A change's duration as the card's fields and a run's file hold it. */
export interface ChangeDuration {
  value: number;
  unit: string;
}

/** The lengths of time the line can compare: hours, days and weeks by a count of days, months, quarters and years by a count of months. */
const CALENDAR: Readonly<Record<string, { counts: 'days' | 'months'; size: number }>> = {
  hour: { counts: 'days', size: 1 / 24 },
  day: { counts: 'days', size: 1 },
  week: { counts: 'days', size: 7 },
  month: { counts: 'months', size: 1 },
  quarter: { counts: 'months', size: 3 },
  year: { counts: 'months', size: 12 },
};

/** The days in a year, for a length counted in days set against one counted in months. */
const DAYS_A_YEAR = 365.25;

/** The word a run's file gives the unit of a world that names none (`artifactTimeUnit` in src/runtime/util/scenario-words.ts). */
const NO_UNIT = 'time';

/** The calendar's word for a unit named in the singular or the plural, or null for any other word. */
function calendarWord(unit: string): string | null {
  const word = unit.trim().toLowerCase();
  if (Object.hasOwn(CALENDAR, word)) return word;
  const singular = word.replace(/s$/, '');
  return Object.hasOwn(CALENDAR, singular) ? singular : null;
}

const yearsIn = (word: string): number => (CALENDAR[word].counts === 'days' ? CALENDAR[word].size / DAYS_A_YEAR : CALENDAR[word].size / 12);

/**
 * A duration in a world's unit. Exact between two lengths counted the same
 * way (84 days are 12 weeks, 12 months are 1 year); about, between one
 * counted in days and one counted in months, and for a world that declares
 * its unit's length in years. Null where either unit has no length the line
 * knows.
 */
function inWorldUnits(duration: ChangeDuration, unit: TimeUnit): { value: number; exact: boolean } | null {
  const from = calendarWord(duration.unit);
  if (!from) return null;
  const to = calendarWord(unit.one);
  if (to) {
    const [a, b] = [CALENDAR[from], CALENDAR[to]];
    return a.counts === b.counts
      ? { value: (duration.value * a.size) / b.size, exact: true }
      : { value: (duration.value * yearsIn(from)) / yearsIn(to), exact: false };
  }
  return unit.years !== undefined && unit.years > 0 ? { value: (duration.value * yearsIn(from)) / unit.years, exact: false } : null;
}

/** A figure as the line writes it, and whether it was rounded: whole from 100 up, else two figures. */
function figure(value: number): { text: string; rounded: boolean } {
  const shown = Math.abs(value) >= 100 ? Math.round(value) : Number(value.toPrecision(2));
  return { text: String(shown), rounded: Math.abs(shown - value) > 1e-9 };
}

/** A turn's time as its prompts write it: "Week 3". */
const timeLabel = (unit: TimeUnit, time: number): string => `${capital(unit.one)}${NBSP}${String(Number(time.toFixed(2)))}`;

/** A duration in the visitor's own figure and unit: "84 days", "1 week". */
function durationWords(duration: ChangeDuration): string {
  const word = calendarWord(duration.unit);
  const unit = word && duration.value === 1 ? word : duration.unit.trim();
  return `${String(duration.value)}${NBSP}${unit}`;
}

/** How near two times count as one, so a sum of steps meets the figure it comes to. */
const SAME_TIME = 1e-9;

/**
 * One line that sets the change's duration against the run's turns: the
 * span the turns cover in the world's time, then where the change's end
 * falls. "3 turns cover 4 weeks, Week 1 to Week 5. The change lasts 84 days
 * (12 weeks), past the last turn."
 *
 * `times` are the times the turns stand at ({@link turnTimes} before a run,
 * its recorded timepoints after it); the change starts at the first, as the
 * run's prompts say. The line is arithmetic on those figures. A world that
 * names no unit of time, or one whose unit has no length in days or months,
 * says so in place of a comparison, and so does a change with no duration.
 * Empty for a run of no turns.
 */
export function changeSpanLine(o: { times: readonly number[]; unit: TimeUnit | null; duration?: ChangeDuration | null }): string {
  const { times } = o;
  const turns = times.length;
  if (turns === 0) return '';
  const duration = o.duration && typeof o.duration.value === 'number' && Number.isFinite(o.duration.value) && o.duration.value > 0
    && typeof o.duration.unit === 'string' && o.duration.unit.trim()
    ? o.duration
    : null;
  const lasts = duration ? durationWords(duration) : null;
  const unit = o.unit && o.unit.one.trim() && o.unit.one.trim().toLowerCase() !== NO_UNIT ? o.unit : null;
  if (!unit) {
    return lasts
      ? `This world names no unit of time for its turns, so a change of ${lasts} cannot be placed against them.`
      : 'This world names no unit of time for its turns.';
  }

  const first = times[0];
  const span = times[turns - 1] - first;
  const covered = figure(span);
  const covers = turns === 1
    ? `${countOf(1, 'turn', 'turns')} falls at ${timeLabel(unit, first)}.`
    : `${countOf(turns, 'turn', 'turns')} cover ${covered.text}${NBSP}${covered.text === '1' ? unit.one : unit.many}, ${timeLabel(unit, first)} to ${timeLabel(unit, times[turns - 1])}.`;
  if (!duration || !lasts) return `${covers} No duration is set, so the run is told no end for the change.`;

  const inWorld = inWorldUnits(duration, unit);
  if (!inWorld) return `${covers} This world counts in ${unit.many}, so a change of ${lasts} cannot be placed against its turns.`;
  const converted = figure(inWorld.value);
  const sameUnit = calendarWord(duration.unit) !== null && calendarWord(duration.unit) === calendarWord(unit.one);
  const said = sameUnit
    ? `The change lasts ${lasts}`
    : `The change lasts ${lasts} (${inWorld.exact && !converted.rounded ? '' : 'about '}${converted.text}${NBSP}${converted.text === '1' ? unit.one : unit.many})`;

  if (turns === 1) return `${covers} ${said}, past that turn.`;
  if (inWorld.value > span + SAME_TIME) return `${covers} ${said}, past the last turn.`;
  const elapsed = times.map((time) => time - first);
  const on = elapsed.findIndex((gone, index) => index > 0 && Math.abs(gone - inWorld.value) <= SAME_TIME);
  if (on > 0) return `${covers} ${said} and ends at turn ${on + 1}.`;
  const before = elapsed.filter((gone) => gone < inWorld.value).length;
  return `${covers} ${said} and ends between turns ${before} and ${before + 1}.`;
}
