/**
 * The scenario source schema: a scenario file as an author writes it.
 *
 * One schema checks a scenario file wherever one is written: Studio's
 * creator checks it as the person types, and the server checks the
 * scenario `POST /scenario/store` keeps and the scenario `POST /compile`
 * prepares, answering 422 with each problem's path. It takes both forms a
 * scenario file reaches an editor in:
 *
 * - a file from `scenarios/`: effects as a table keyed by the kind of
 *   event, no `ui.eventRenderers`, a `dataDrivenHooks` block for most, and
 *   for Mars Genesis and Lunar Outpost a `knowledgeRef` in place of the
 *   knowledge;
 * - the package the compiler writes, less its hooks: effects as a list,
 *   `ui.eventRenderers`, the knowledge inline and no `dataDrivenHooks`.
 *
 * It never asks for hooks: preparing a scenario (`compileScenario`) is
 * what writes them. A prepared package keeps its own check,
 * `isRunnableScenarioPackage` (src/cli/custom-scenarios.ts), at the output
 * of a compile and at a run's setup; a file that passes this schema and
 * fails that check is a file not yet prepared, never a problem.
 *
 * The bounds are the run's own: 1 to 100 turns and 1 to 2,000 people
 * (MAX_SIMULATION_TURNS and MAX_SIMULATION_POPULATION, src/cli/sim-config.ts),
 * 2 to 8 departments and up to 12 measures (`DraftScenarioSchema`,
 * src/engine/compiler/compile-from-seed.ts), and 2 to 300 leaders
 * (MIN_SIMULATION_ACTORS and MAX_SIMULATION_ACTORS) where a file names its
 * leaders. A file may name none, as every scenario written on Run's Write
 * your own does: Run writes the leaders at the start. A measure's `better`
 * is the engine's own two values, `higher` and `lower`
 * (`MetricDefinition.better`, src/engine/types.ts).
 *
 * Where a run reads a part one way only, the schema holds the file to it:
 * a measure and a capacity start at a number and a status at text or a
 * true or false (the kernel keeps nothing else of them), a header entry
 * names a measure or a capacity, an effects list holds one table (a run
 * reads the first alone), each key person has the age, department and role
 * the roster is built from, each research topic holds lists, and a
 * `dataDrivenHooks` block holds the parts the hook builder maps over.
 *
 * Each message is the rule in words ("at most 100"), so the page and the
 * server say the same thing about the same value.
 *
 * The module imports nothing from Node, so the dashboard runs the same
 * check in the page.
 *
 * @module paracosm/schema/scenario-source
 */
import { z } from 'zod';

/** The knowledge files in `scenarios/` that a scenario's `knowledgeRef` may name. */
export const SCENARIO_KNOWLEDGE_FILES = ['mars-knowledge.json', 'lunar-knowledge.json'] as const;

/** A knowledge file a `knowledgeRef` may name. */
export type ScenarioKnowledgeFile = typeof SCENARIO_KNOWLEDGE_FILES[number];

/** The bounds a scenario file is held to. */
export const SCENARIO_SOURCE_LIMITS = {
  /** Fewest turns a run plays. */
  minTurns: 1,
  /** Most turns a run plays (MAX_SIMULATION_TURNS). */
  maxTurns: 100,
  /** Fewest people at the start. */
  minPopulation: 1,
  /** Most people at the start (MAX_SIMULATION_POPULATION). */
  maxPopulation: 2000,
  /** Fewest departments. */
  minDepartments: 2,
  /** Most departments. */
  maxDepartments: 8,
  /** Fewest measures (`world.metrics` entries). */
  minMeasures: 2,
  /** Most measures. */
  maxMeasures: 12,
  /** Leaders a run starts with (MIN_SIMULATION_ACTORS): the fewest a file names, when it names any. */
  minLeaders: 2,
  /** Most leaders a scenario's default preset names (MAX_SIMULATION_ACTORS). */
  maxLeaders: 300,
} as const;

/** The six HEXACO traits, in the product's order. */
export const SCENARIO_LEADER_TRAITS = [
  'openness',
  'conscientiousness',
  'extraversion',
  'agreeableness',
  'emotionality',
  'honestyHumility',
] as const;

/** A world field's type in the words a problem uses. */
const TYPE_WORDS = { number: 'a number', string: 'text', boolean: 'true or false' } as const;

/** The message for a part a scenario needs and does not hold. */
const NEEDED = 'a scenario needs one';

/**
 * Messages for a field: `needed` when the field is absent or null (a blank
 * file holds null where a number belongs), `wrong` when it holds a value of
 * another kind.
 */
function kind(wrong: string, needed: string = NEEDED) {
  return { error: (issue: { input?: unknown }) => (issue.input === undefined || issue.input === null ? needed : wrong) };
}

const ID_RULE = 'lowercase letters, digits and hyphens, 3 to 64';
const DEPARTMENT_ID_RULE = 'lowercase letters, digits, hyphens and underscores, 2 to 48';
const POPULATION_RULE = 'a whole number from 1 to 2,000';
const WHOLE = 'a whole number, not text';
const NUMBER = 'a number, not text';
const TEXT = 'text';
const TRAIT_RULE = 'from 0 to 1';

/**
 * How many characters `value` holds, counted as JSON Schema's `minLength`
 * and `maxLength` count them: one a Unicode code point, so an emoji is one
 * character, where a string's `length` counts it as two.
 */
export function characterCount(value: string): number {
  return Array.from(value).length;
}

/**
 * Text of `min` to `max` characters ({@link characterCount}); empty text reads
 * as a part not given. The bounds are checked in code, for their words, and
 * named beside it for the JSON Schema file, which counts the same way.
 */
function text(min: number, max: number, needed: string = NEEDED) {
  return z.string(kind(TEXT, needed)).superRefine((value, ctx) => {
    const length = characterCount(value);
    if (length === 0) ctx.addIssue({ code: 'custom', message: needed, input: value });
    else if (length < min) ctx.addIssue({ code: 'custom', message: `at least ${min} characters`, input: value });
    else if (length > max) ctx.addIssue({ code: 'custom', message: `${max.toLocaleString('en-US')} characters at most`, input: value });
  }).meta({ minLength: min, maxLength: max });
}

/** Text of `max` characters at most, counted as {@link text} counts them; empty text passes. */
function textAtMost(max: number, base: z.ZodString = z.string(kind(TEXT))) {
  return base.superRefine((value, ctx) => {
    if (characterCount(value) > max) ctx.addIssue({ code: 'custom', message: `${max.toLocaleString('en-US')} characters at most`, input: value });
  }).meta({ maxLength: max });
}

const NEEDS_START = 'each measure needs a starting value';

/**
 * A field of the world, with the starting value its table takes. The
 * kernel keeps a measure and a capacity only when they start at a number,
 * and a status only when it starts at text or a true or false
 * (src/engine/core/kernel.ts); a political or an environmental value may be
 * any of the three.
 */
function worldField(initial: z.ZodType) {
  return z.looseObject({
    id: z.string(kind(TEXT)).optional(),
    label: text(1, 80, 'each measure needs a name'),
    unit: textAtMost(16).optional(),
    type: z.enum(['number', 'string', 'boolean'], { error: 'number, string or boolean' }).optional(),
    initial,
    min: z.number(kind(NUMBER)).optional(),
    max: z.number(kind(NUMBER)).optional(),
    category: z.enum(['metric', 'capacity', 'status', 'politic', 'environment'], { error: 'metric, capacity, status, politic or environment' }).optional(),
    sustains: z.boolean(kind('true or false')).optional(),
  }, kind('a measure is a JSON object'));
}

/** A table of world fields by their id. */
function worldTable(initial: z.ZodType) {
  return z.record(z.string(), worldField(initial), kind('a table of fields by id'));
}

/** Measures and capacities: each starts at a number. */
const NumberTableSchema = worldTable(z.number(kind('a number', NEEDS_START)));
/** Statuses: each starts at text or a true or false. */
const StatusTableSchema = worldTable(z.union([z.string(), z.boolean()], kind('text, true or false', NEEDS_START)));
/** Political and environmental values: a number, text, or a true or false. */
const AnyTableSchema = worldTable(z.union([z.number(), z.string(), z.boolean()], kind('a number, text, true or false', NEEDS_START)));

/** A department of the scenario. */
const DepartmentSchema = z.looseObject({
  id: z.string(kind(DEPARTMENT_ID_RULE, 'the department has no id')).regex(/^[a-z0-9_-]{2,48}$/, DEPARTMENT_ID_RULE),
  label: text(2, 48, 'the department has no name'),
  role: text(2, 80, 'the department has no lead'),
  instructions: text(1, 4000, 'the department has no instructions'),
  icon: z.string(kind(TEXT)).optional(),
  defaultModel: z.string(kind(TEXT)).optional(),
}, kind('a department is a JSON object'));

/** A score the run shows and the verdict weighs: an entry of the top-level `metrics` list. */
const ScoreSchema = z.looseObject({
  id: text(1, 64, 'the score has no id'),
  label: z.string(kind(TEXT)).optional(),
  source: z.string(kind(TEXT)).optional(),
  format: z.enum(['number', 'percent', 'currency', 'duration'], kind('number, percent, currency or duration')),
  better: z.enum(['higher', 'lower'], { error: 'higher or lower' }).optional(),
}, kind('a score is a JSON object'));

/** A kind of event. */
const EventSchema = z.looseObject({
  id: text(1, 64, 'the kind of event has no id'),
  label: text(1, 80, 'the kind of event has no name'),
  icon: z.string(kind(TEXT)).optional(),
  color: z.string(kind(TEXT)).optional(),
}, kind('a kind of event is a JSON object'));

/** What each kind of event brings: kinds of event to measures to changes. */
const EffectTableSchema = z.record(z.string(), z.record(z.string(), z.number(kind(NUMBER))));

/**
 * The list a prepared package holds: one entry carrying the table as its
 * `categoryDefaults`. A run reads the first entry alone
 * (`EffectRegistry.forScenario`), so a second is refused, not ignored.
 */
const EffectListSchema = z.array(z.looseObject({
  id: z.string(kind(TEXT)),
  type: z.string(kind(TEXT)),
  label: z.string(kind(TEXT)),
  categoryDefaults: EffectTableSchema,
}, kind('a JSON object with a table of kinds of event'))).max(1, 'one table: a run reads the first alone');

/** A leader a run starts with. */
const LeaderSchema = z.looseObject({
  name: text(1, 80, 'the leader has no name'),
  archetype: text(1, 80, 'the leader has no archetype'),
  hexaco: z.looseObject(Object.fromEntries(SCENARIO_LEADER_TRAITS.map(trait => [
    trait,
    z.number(kind(TRAIT_RULE)).min(0, TRAIT_RULE).max(1, TRAIT_RULE).optional(),
  ] as const)), kind('a table of traits')).optional(),
  instructions: z.string(kind(TEXT)).optional(),
}, kind('a leader is a JSON object'));

/**
 * A key person a run starts with. The roster is built from the age, the
 * department and the role (src/engine/core/agent-generator.ts), so each
 * person has all three.
 */
const KeyPersonSchema = z.looseObject({
  name: text(1, 80, 'the person has no name'),
  department: text(1, 48, 'the person has no department'),
  role: text(1, 80, 'the person has no role'),
  specialization: z.string(kind(TEXT)).optional(),
  age: z.number(kind('a number of years', 'the person has no age')).min(0, 'at least 0').max(150, 'at most 150'),
  featured: z.boolean(kind('true or false')).optional(),
}, kind('a person is a JSON object'));

/** A preset: a pair of leaders and the key people a run starts with. */
const PresetSchema = z.looseObject({
  id: z.string(kind(TEXT)).optional(),
  label: z.string(kind(TEXT)).optional(),
  leaders: z.array(LeaderSchema, kind('a list of leaders')).optional(),
  actors: z.array(LeaderSchema, kind('a list of leaders')).optional(),
  personnel: z.array(KeyPersonSchema, kind('a list of people')).optional(),
}, kind('a preset is a JSON object'));

/** Run's own policies; each is optional, and the compiler gives an absent one its default. */
const PolicySchema = z.looseObject({ enabled: z.boolean(kind('true or false')) }, kind('a JSON object with enabled'));

/** A fact or a counterpoint of a research topic. */
const CitationSchema = z.looseObject({
  claim: z.string(kind(TEXT, 'the entry has no claim')),
  source: z.string(kind(TEXT)).optional(),
  url: z.string(kind(TEXT)).optional(),
  doi: z.string(kind(TEXT)).optional(),
}, kind('a JSON object with a claim'));

/**
 * A research topic. A run reads its facts and counterpoints as lists
 * (src/runtime/research/scenario-research.ts): a topic may leave one out,
 * and one it holds is a list.
 */
const TopicSchema = z.looseObject({
  canonicalFacts: z.array(CitationSchema, kind('a list of facts')).optional(),
  counterpoints: z.array(CitationSchema, kind('a list of counterpoints')).optional(),
  departmentNotes: z.record(z.string(), z.string(kind(TEXT)), kind('a table of notes by department')).optional(),
}, kind('a topic is a JSON object'));

/**
 * The block the server builds a file's hooks from when it loads the file
 * from its scenarios folder (`buildDataDrivenHooksFromJson`). The builder
 * maps over the rules, the axes and each axis's bands, so a block holds
 * them; what each rule tests is the builder's own to read.
 */
const DataDrivenHooksSchema = z.looseObject({
  directorInstructions: z.string(kind(TEXT, 'the block has no directorInstructions')),
  departments: z.record(z.string(), z.unknown(), kind('a table by department', 'the block has no departments')),
  postureRules: z.array(z.looseObject({
    posture: z.string(kind(TEXT, 'the rule names no posture')),
    when: z.record(z.string(), z.unknown(), kind('a JSON object', 'the rule has no when')),
  }, kind('a rule is a JSON object')), kind('a list of rules', 'the block has no postureRules')),
  fingerprintAxes: z.array(z.looseObject({
    name: z.string(kind(TEXT, 'the axis has no name')),
    bands: z.array(z.looseObject({ label: z.string(kind(TEXT, 'the band has no label')) }, kind('a band is a JSON object')), kind('a list of bands', 'the axis has no bands')),
  }, kind('an axis is a JSON object')), kind('a list of axes', 'the block has no fingerprintAxes')),
  politics: z.record(z.string(), z.unknown(), kind('a table by kind of event', 'the block has no politics')),
  reactionTemplate: z.union([z.string(), z.record(z.string(), z.unknown())], kind('text or a JSON object', 'the block has no reactionTemplate')),
  progressionPhysics: z.string(kind(TEXT)).optional(),
  milestones: z.array(z.record(z.string(), z.unknown(), kind('a milestone is a JSON object')), kind('a list of milestones')).optional(),
}, kind('a JSON object'));

/** A theme's colours. One the file gives is not empty: the prepared check asks for each. */
const ThemeColoursSchema = z.looseObject({
  primaryColor: z.string(kind(TEXT)).min(1, 'a colour, not empty').optional(),
  accentColor: z.string(kind(TEXT)).min(1, 'a colour, not empty').optional(),
  cssVariables: z.record(z.string(), z.string(kind(TEXT))).optional(),
}, kind('a JSON object of colours'));

/** The shape every scenario file is checked against, before the checks that tie its parts together. */
const ScenarioSourceShape = z.looseObject({
  id: z.string(kind(ID_RULE)).superRefine((value, ctx) => {
    if (value.length === 0) ctx.addIssue({ code: 'custom', message: NEEDED, input: value });
    else if (!/^[a-z0-9-]{3,64}$/.test(value)) ctx.addIssue({ code: 'custom', message: ID_RULE, input: value });
  }).meta({ pattern: '^[a-z0-9-]{3,64}$' }),
  version: z.string(kind(TEXT)).min(1, 'a version, not empty').optional(),
  engineArchetype: z.literal('closed_turn_based_settlement', { error: 'closed_turn_based_settlement, the one kind a run plays' }).optional(),
  sourceUrl: z.string(kind(TEXT)).optional(),
  labels: z.looseObject({
    name: text(2, 80),
    shortName: text(1, 24).optional(),
    summary: textAtMost(400).optional(),
    tagline: textAtMost(2000).optional(),
    fictionNote: z.string(kind(TEXT)).optional(),
    populationNoun: text(2, 32).optional(),
    settlementNoun: text(2, 32).optional(),
    timeUnitNoun: text(2, 24).optional(),
    timeUnitNounPlural: text(2, 24).optional(),
    currency: text(1, 16).optional(),
    actorNoun: text(2, 32).optional(),
    actorNounPlural: text(2, 32).optional(),
    eventNoun: text(2, 32).optional(),
    eventNounSingular: text(2, 32).optional(),
  }, kind('a JSON object of names')),
  // A scenario written on Run's Write your own carries its theme as a line
  // of text (`DraftScenarioSchema`), which the compiler keeps; a file
  // written by hand carries its colours.
  theme: z.union([ThemeColoursSchema, textAtMost(2000, z.string())], { error: 'a JSON object of colours, or a line of text' }).optional(),
  setup: z.looseObject({
    defaultTurns: z.number(kind(WHOLE))
      .int('a whole number')
      .min(SCENARIO_SOURCE_LIMITS.minTurns, `at least ${SCENARIO_SOURCE_LIMITS.minTurns}`)
      .max(SCENARIO_SOURCE_LIMITS.maxTurns, `at most ${SCENARIO_SOURCE_LIMITS.maxTurns}`),
    defaultPopulation: z.number(kind(POPULATION_RULE))
      .int(POPULATION_RULE)
      .min(SCENARIO_SOURCE_LIMITS.minPopulation, POPULATION_RULE)
      .max(SCENARIO_SOURCE_LIMITS.maxPopulation, POPULATION_RULE),
    // Run gives a run its seed where the scenario names none, as it does
    // for a scenario written on Write your own.
    defaultSeed: z.number(kind(WHOLE)).int('a whole number').optional(),
    defaultStartTime: z.number(kind(NUMBER)),
    defaultTimePerTurn: z.number(kind(NUMBER)).positive('more than 0').optional(),
    yearsPerTimeUnit: z.number(kind(NUMBER)).positive('more than 0').optional(),
    maxEventsPerTurn: z.number(kind(WHOLE)).int('a whole number').min(1, 'at least 1').optional(),
    mortalityDice: z.enum(['year', 'life'], { error: 'year or life' }).optional(),
    configurableSections: z.array(z.string(kind(TEXT)), kind('a list of words')).optional(),
  }, kind('a JSON object of settings')),
  world: z.looseObject({
    // The count of measures is checked with the ties (scenarioSourceTies), for its words; the file names it too.
    metrics: NumberTableSchema.meta({ minProperties: SCENARIO_SOURCE_LIMITS.minMeasures, maxProperties: SCENARIO_SOURCE_LIMITS.maxMeasures }),
    capacities: NumberTableSchema.optional(),
    statuses: StatusTableSchema.optional(),
    politics: AnyTableSchema.optional(),
    environment: AnyTableSchema.optional(),
  }, kind('a JSON object of tables')),
  departments: z.array(DepartmentSchema, kind('a list of departments'))
    .min(SCENARIO_SOURCE_LIMITS.minDepartments, `${SCENARIO_SOURCE_LIMITS.minDepartments} departments at least`)
    .max(SCENARIO_SOURCE_LIMITS.maxDepartments, `${SCENARIO_SOURCE_LIMITS.maxDepartments} departments at most`),
  metrics: z.array(ScoreSchema, kind('a list of scores')).optional(),
  events: z.array(EventSchema, kind('a list of kinds of event')).optional(),
  effects: z.union([EffectTableSchema, EffectListSchema], { error: 'a table of kinds of event, or the list a prepared scenario holds' }).optional(),
  ui: z.looseObject({
    headerMetrics: z.array(z.looseObject({
      id: text(1, 64, 'the entry names no measure'),
      format: z.enum(['number', 'percent', 'currency', 'duration'], kind('number, percent, currency or duration')),
    }), kind('a list of measures')).optional(),
    tooltipFields: z.array(z.string(kind(TEXT)), kind('a list of words')).optional(),
    reportSections: z.array(z.enum(['crisis', 'departments', 'decision', 'outcome', 'quotes', 'causality'], { error: 'crisis, departments, decision, outcome, quotes or causality' }), kind('a list of words')).optional(),
    departmentIcons: z.record(z.string(), z.string(kind(TEXT))).optional(),
    eventRenderers: z.record(z.string(), z.unknown()).optional(),
    setupSections: z.array(z.string(kind(TEXT)), kind('a list of words')).optional(),
  }, kind('a JSON object')).optional(),
  policies: z.looseObject({
    toolForging: PolicySchema.optional(),
    liveSearch: z.looseObject({ enabled: z.boolean(kind('true or false')), mode: z.string(kind(TEXT)) }, kind('a JSON object with enabled and mode')).optional(),
    bulletin: PolicySchema.optional(),
    characterChat: PolicySchema.optional(),
    sandbox: z.looseObject({
      timeoutMs: z.number(kind(NUMBER)).positive('more than 0'),
      memoryMB: z.number(kind(NUMBER)).positive('more than 0'),
    }, kind('a JSON object with timeoutMs and memoryMB')).optional(),
  }, kind('a JSON object of policies')).optional(),
  presets: z.array(PresetSchema, kind('a list of presets')).optional(),
  knowledge: z.looseObject({
    topics: z.record(z.string(), TopicSchema, kind('a table of topics')),
    categoryMapping: z.record(z.string(), z.array(z.string(kind(TEXT))), kind('a table of kinds of event to topics')),
  }, kind('a JSON object of topics')).optional(),
  knowledgeRef: z.enum(SCENARIO_KNOWLEDGE_FILES, {
    error: (issue: { input?: unknown }) => `names ${typeof issue.input === 'string' ? issue.input : 'a file'}, which this server does not hold`,
  }).optional(),
  names: z.record(z.string(), z.unknown(), kind('a JSON object of name lists')).optional(),
  dataDrivenHooks: DataDrivenHooksSchema.optional(),
  hooks: z.unknown().optional(),
}, kind('a scenario is a JSON object'));

/** One problem a check found: where it stands in the file and the rule it broke. */
export interface ScenarioSourceProblem {
  /** The field's place in the file, dot-joined: `setup.defaultTurns`, `departments.1.id`. */
  path: string;
  /** The same place as keys and indexes. */
  segments: Array<string | number>;
  /** The rule in words: "at most 100". */
  message: string;
}

/** What a check of a scenario file answers. */
export interface ScenarioSourceCheck {
  /** True when the file breaks no rule. */
  ok: boolean;
  /** Every problem found, each once. */
  problems: ScenarioSourceProblem[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function problem(segments: Array<string | number>, message: string): ScenarioSourceProblem {
  return { path: segments.join('.'), segments, message };
}

/** The leaders of the preset a run starts with: the one whose id is `default`, or the first. */
function defaultPresetLeaders(presets: unknown): { index: number; key: 'leaders' | 'actors'; leaders: unknown[] } | null {
  if (!Array.isArray(presets) || presets.length === 0) return null;
  const named = presets.findIndex(preset => isRecord(preset) && preset.id === 'default');
  const index = named >= 0 ? named : 0;
  const preset = presets[index];
  if (!isRecord(preset)) return null;
  if (Array.isArray(preset.leaders)) return { index, key: 'leaders', leaders: preset.leaders };
  if (Array.isArray(preset.actors)) return { index, key: 'actors', leaders: preset.actors };
  return { index, key: 'leaders', leaders: [] };
}

/**
 * The checks that tie a file's parts together, read from the raw value so
 * they run whatever else the file breaks: two parts under one id, a count
 * of measures or leaders out of bounds, a header entry naming no measure, a
 * measure's start outside its own range or of another kind than its type,
 * and knowledge given both inline and by reference.
 */
export function scenarioSourceTies(value: unknown): ScenarioSourceProblem[] {
  const found: ScenarioSourceProblem[] = [];
  if (!isRecord(value)) return found;

  const repeated = (list: unknown, key: string, base: string, say: (id: string) => string) => {
    if (!Array.isArray(list)) return;
    const seen = new Set<string>();
    list.forEach((entry, i) => {
      if (!isRecord(entry) || typeof entry[key] !== 'string') return;
      const id = entry[key] as string;
      if (seen.has(id)) found.push(problem([base, i, key], say(id)));
      seen.add(id);
    });
  };
  repeated(value.departments, 'id', 'departments', id => `two departments share the id ${id}`);
  repeated(value.metrics, 'id', 'metrics', id => `two measures share the id ${id}`);
  repeated(value.events, 'id', 'events', id => `two kinds of event share the id ${id}`);

  const world = isRecord(value.world) ? value.world : null;
  const measures = world && isRecord(world.metrics) ? world.metrics : null;
  if (measures) {
    const count = Object.keys(measures).length;
    if (count < SCENARIO_SOURCE_LIMITS.minMeasures) {
      found.push(problem(['world', 'metrics'], `${SCENARIO_SOURCE_LIMITS.minMeasures} measures at least`));
    } else if (count > SCENARIO_SOURCE_LIMITS.maxMeasures) {
      found.push(problem(['world', 'metrics'], `${SCENARIO_SOURCE_LIMITS.maxMeasures} measures at most`));
    }
  }
  if (world) {
    for (const bag of ['metrics', 'capacities', 'statuses', 'politics', 'environment']) {
      const fields = world[bag];
      if (!isRecord(fields)) continue;
      for (const [id, field] of Object.entries(fields)) {
        if (!isRecord(field)) continue;
        const { min, max, initial, type } = field;
        // A field that names its type starts at a value of that type.
        if ((type === 'number' || type === 'string' || type === 'boolean') && initial !== undefined && initial !== null && typeof initial !== type) {
          found.push(problem(['world', bag, id, 'initial'], `${TYPE_WORDS[type]}, as its type says`));
        }
        const hasMin = typeof min === 'number' && Number.isFinite(min);
        const hasMax = typeof max === 'number' && Number.isFinite(max);
        if (hasMin && hasMax && (min as number) > (max as number)) {
          found.push(problem(['world', bag, id, 'max'], `at least the lowest, ${min}`));
          continue;
        }
        if (typeof initial !== 'number' || !Number.isFinite(initial)) continue;
        if (hasMin && initial < (min as number)) found.push(problem(['world', bag, id, 'initial'], `at least the lowest, ${min}`));
        if (hasMax && initial > (max as number)) found.push(problem(['world', bag, id, 'initial'], `at most the highest, ${max}`));
      }
    }
  }

  // A header entry names a figure a run keeps: a measure, a capacity, or
  // one of the two the engine keeps itself. The header reads the run's
  // figures by that id (StatsBar), so an id that is only a score's or a
  // status's would show no figure.
  const ui = isRecord(value.ui) ? value.ui : null;
  if (ui && Array.isArray(ui.headerMetrics)) {
    const known = new Set<string>(['population', 'morale']);
    if (world) {
      for (const bag of [world.metrics, world.capacities]) {
        if (isRecord(bag)) for (const id of Object.keys(bag)) known.add(id);
      }
    }
    ui.headerMetrics.forEach((entry, i) => {
      if (isRecord(entry) && typeof entry.id === 'string' && entry.id !== '' && !known.has(entry.id)) {
        found.push(problem(['ui', 'headerMetrics', i, 'id'], `names ${entry.id}, which no measure has`));
      }
    });
  }

  if (value.knowledge !== undefined && value.knowledgeRef !== undefined) {
    found.push(problem(['knowledgeRef'], 'a file holds its knowledge or a knowledgeRef, never both'));
  }

  // A file that names no leaders passes: Run writes the leaders at the
  // start, as it does for every scenario written on Write your own. A file
  // that names leaders names the two a run starts with, and 300 at most.
  const pair = defaultPresetLeaders(value.presets);
  if (pair && pair.leaders.length > 0) {
    const at = ['presets', pair.index, pair.key];
    const { leaders } = pair;
    if (leaders.length < SCENARIO_SOURCE_LIMITS.minLeaders) {
      found.push(problem(at, `a run needs ${SCENARIO_SOURCE_LIMITS.minLeaders} leaders`));
    } else if (leaders.length > SCENARIO_SOURCE_LIMITS.maxLeaders) {
      found.push(problem(at, `${SCENARIO_SOURCE_LIMITS.maxLeaders} leaders at most`));
    }
    const names = new Set<string>();
    leaders.forEach((leader, i) => {
      if (!isRecord(leader) || typeof leader.name !== 'string' || leader.name === '') return;
      if (names.has(leader.name)) found.push(problem([...at, i, 'name'], `two leaders are named ${leader.name}`));
      names.add(leader.name);
    });
  }
  return found;
}

/**
 * Paracosm's scenario source schema: a scenario file as an author writes
 * it, in either form (see the module's header), with the checks that tie
 * its parts together. Extra keys pass; a `hooks` object is allowed and
 * never asked for.
 */
export const ScenarioSourceSchema = ScenarioSourceShape.superRefine((value, ctx) => {
  for (const tie of scenarioSourceTies(value)) {
    ctx.addIssue({ code: 'custom', message: tie.message, path: tie.segments, input: value });
  }
});

/** A scenario file that passes {@link ScenarioSourceSchema}. */
export type ScenarioSource = z.infer<typeof ScenarioSourceSchema>;

/**
 * The scenario source schema as a JSON Schema document, for a person's own
 * editor (`GET /schema/scenario-source.json`). It holds each part's shape
 * and bounds; the checks that tie parts together (a header entry naming a
 * measure, two leaders with one name) are the check's own and are not in it.
 */
export function scenarioSourceJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(ScenarioSourceSchema, { unrepresentable: 'any', io: 'input' }) as Record<string, unknown>;
  return {
    ...schema,
    $id: 'https://paracosm.agentos.sh/schema/scenario-source.json',
    title: 'Paracosm scenario file',
    description: 'A scenario file as Studio, POST /scenario/store and POST /compile check it. Reference: https://github.com/framerslab/paracosm/blob/master/docs/SCENARIO_FILE.md',
  };
}

/**
 * Check a scenario file against {@link ScenarioSourceSchema} and list every
 * problem, each once, with its path and its rule in words. The ties between
 * parts are checked even where the shape fails, so one check lists both.
 */
export function checkScenarioSource(value: unknown): ScenarioSourceCheck {
  const result = ScenarioSourceSchema.safeParse(value);
  if (result.success) return { ok: true, problems: [] };
  const problems: ScenarioSourceProblem[] = [];
  const seen = new Set<string>();
  const add = (found: ScenarioSourceProblem) => {
    const key = `${found.path}\u0000${found.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    problems.push(found);
  };
  for (const found of flattenIssues(result.error.issues as unknown as ShapeIssue[], [])) add(found);
  for (const tie of scenarioSourceTies(value)) add(tie);
  return { ok: false, problems };
}

/** The parts of a Zod issue the check reads. */
interface ShapeIssue {
  code?: string;
  path: PropertyKey[];
  message: string;
  /** A union's issues, one list a form it takes. */
  errors?: ShapeIssue[][];
}

/**
 * Each issue as a problem with its whole path. Where a part takes two
 * forms (a theme as colours or text, effects as a table or a list) and the
 * value is of one form's kind, the problems are that form's own, each at
 * its field; otherwise the part is named once with both forms.
 */
function flattenIssues(issues: readonly ShapeIssue[], base: Array<string | number>): ScenarioSourceProblem[] {
  const found: ScenarioSourceProblem[] = [];
  for (const issue of issues) {
    const segments = [...base, ...issue.path.map(part => (typeof part === 'number' ? part : String(part)))];
    if (issue.code === 'invalid_union' && Array.isArray(issue.errors)) {
      const ofItsKind = issue.errors.filter(form => form.length > 0 && !form.some(inner => inner.path.length === 0 && inner.code === 'invalid_type'));
      if (ofItsKind.length === 1) {
        found.push(...flattenIssues(ofItsKind[0], segments));
        continue;
      }
    }
    found.push(problem(segments, issue.message));
  }
  return found;
}

/**
 * What preparing gives each part a scenario file may leave out: the theme's
 * colours, the setup's sections, the world's five tables and Run's
 * policies. They are the values the compiler gives a file that holds none
 * of a part (src/engine/compiler/index.ts).
 */
export const SCENARIO_SOURCE_DEFAULTS = {
  theme: { primaryColor: '#6366f1', accentColor: '#818cf8', cssVariables: {} },
  setup: { configurableSections: ['actors', 'departments', 'models'] },
  world: { metrics: {}, capacities: {}, statuses: {}, politics: {}, environment: {} },
  policies: {
    toolForging: { enabled: true },
    liveSearch: { enabled: false, mode: 'off' },
    bulletin: { enabled: true },
    characterChat: { enabled: true },
    sandbox: { timeoutMs: 10000, memoryMB: 128 },
  },
} as const;

/**
 * A copy of a scenario file with every part of {@link SCENARIO_SOURCE_DEFAULTS}
 * it leaves out filled in, ready to prepare: each key the file gives is
 * kept, in the file's order, and each default it lacks is added after
 * them. The schema lets a file leave these parts out, and the prepared
 * check (`isRunnableScenarioPackage`) asks for all of them, so the server
 * fills a file this way before `POST /compile` prepares it. The file
 * itself is never changed, and a part that is not a JSON object (a theme
 * given as a line of text) is left as it is.
 */
export function withScenarioSourceDefaults<T extends Record<string, unknown>>(source: T): T {
  const filled: Record<string, unknown> = { ...source };
  for (const [part, defaults] of Object.entries(SCENARIO_SOURCE_DEFAULTS)) {
    const given = filled[part];
    if (given === undefined || given === null) {
      filled[part] = copyJson(defaults);
      continue;
    }
    if (!isRecord(given)) continue;
    const merged: Record<string, unknown> = { ...given };
    for (const [key, value] of Object.entries(defaults)) {
      if (merged[key] === undefined) merged[key] = copyJson(value);
    }
    filled[part] = merged;
  }
  return filled as T;
}

/** A deep copy of a JSON value, so a filled file never shares a default with another. */
function copyJson<V>(value: V): V {
  return JSON.parse(JSON.stringify(value)) as V;
}

/**
 * The scenario as JSON with no spaces and every key in the file's own
 * order: the same text for the same file however it is indented. The order
 * of a file's keys is part of the scenario (a run draws the measures in
 * the order `world.metrics` holds them, and reads the first and the last
 * kind of event `knowledge.categoryMapping` names), so two files that
 * differ in it differ here. Values JSON leaves out (`undefined`, a
 * function) are left out here too.
 */
export function canonicalScenarioJson(value: unknown): string {
  return JSON.stringify(value) ?? 'null';
}

/** The one part of the Web Crypto API the digest uses, typed here so no DOM library is needed. */
interface WebDigest {
  subtle?: { digest(algorithm: 'SHA-256', data: Uint8Array): Promise<ArrayBuffer> };
}

/** SHA-256's round constants (FIPS 180-4, 4.2.2). */
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** A 32-bit word turned right by `by` bits. */
const turn = (word: number, by: number): number => (word >>> by) | (word << (32 - by));

/**
 * SHA-256 of `bytes` in plain code (FIPS 180-4), for a page that has no
 * Web Crypto: a browser gives `crypto.subtle` only to a secure context, so
 * a server opened over plain http by an address other than this computer's
 * has none. It gives the bytes Web Crypto gives.
 */
function sha256(bytes: Uint8Array): Uint8Array {
  const blocks = Math.ceil((bytes.length + 9) / 64);
  const padded = new Uint8Array(blocks * 64);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  const bits = bytes.length * 8;
  view.setUint32(padded.length - 8, Math.floor(bits / 0x100000000));
  view.setUint32(padded.length - 4, bits >>> 0);
  const hash = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let block = 0; block < blocks; block += 1) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(block * 64 + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = turn(w[i - 15], 7) ^ turn(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = turn(w[i - 2], 17) ^ turn(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i += 1) {
      const t1 = (h + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + SHA256_K[i] + w[i]) | 0;
      const t2 = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    hash[0] += a;
    hash[1] += b;
    hash[2] += c;
    hash[3] += d;
    hash[4] += e;
    hash[5] += f;
    hash[6] += g;
    hash[7] += h;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  hash.forEach((word, i) => outView.setUint32(i * 4, word));
  return out;
}

/**
 * The digest of a scenario's source: `sha256:` and the hex SHA-256 of its
 * {@link canonicalScenarioJson}. Two files that hold the same scenario
 * share it whatever their spacing; a changed value, a changed key or a
 * changed order changes it. Computed with the Web Crypto API, which Node
 * and the browser share, and where a page has none (a server opened over
 * plain http by its address) with the same hash in plain code.
 */
export async function scenarioSourceDigest(source: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalScenarioJson(source));
  const subtle = (globalThis as unknown as { crypto?: WebDigest }).crypto?.subtle;
  const hash = subtle ? new Uint8Array(await subtle.digest('SHA-256', bytes)) : sha256(bytes);
  return `sha256:${Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The digest of the source each scenario this process holds was made
 * from, by the scenario object: the server records it when it prepares or
 * starts a run of a scenario, and the run's file names it
 * (`metadata.scenario.sourceDigest`). Nothing here is serialised with the
 * scenario.
 */
const digestsByScenario = new WeakMap<object, string>();

/** Records the digest of the source `scenario` was made from. */
export function recordScenarioSourceDigest(scenario: object, digest: string): void {
  digestsByScenario.set(scenario, digest);
}

/** Forgets the digest recorded for `scenario`, after a change to it (a rename). */
export function forgetScenarioSourceDigest(scenario: object): void {
  digestsByScenario.delete(scenario);
}

/** The digest recorded for `scenario`, or undefined when none was. */
export function scenarioSourceDigestOf(scenario: object): string | undefined {
  return digestsByScenario.get(scenario);
}
