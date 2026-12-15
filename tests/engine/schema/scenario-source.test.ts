/**
 * The scenario source schema (src/engine/schema/scenario-source.ts): a
 * scenario file as an author writes it, checked the same way in Studio's
 * creator and on the server's store and compile routes.
 *
 * No schema with field paths existed: the server told a prepared package
 * from anything else with a yes or a no (isRunnableScenarioPackage), and
 * that check asks for the hooks preparing writes, which no file in
 * scenarios/ carries. Here every scenario file in scenarios/, the template
 * beside the schema and the package the compiler writes less its hooks
 * each pass the source schema and fail the prepared check; the package
 * the compiler makes from the template passes the prepared check; a
 * scenario written on Run's Write your own, as a server saved one, passes
 * with its line of theme, no seed and no leaders; and each kind of problem
 * the creator lists is named by its path and its rule.
 *
 * No model is called: the compile runs on a stand-in that answers every
 * hook with text that is no hook, so each hook takes the compiler's own
 * fallback.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

import {
  checkScenarioSource,
  canonicalScenarioJson,
  scenarioSourceDigest,
  ScenarioSourceSchema,
  withScenarioSourceDefaults,
  SCENARIO_KNOWLEDGE_FILES,
  SCENARIO_SOURCE_DEFAULTS,
  SCENARIO_SOURCE_LIMITS,
} from '../../../src/engine/schema/index.js';
import { scenarioSourceJsonSchema } from '../../../src/engine/schema/scenario-source.js';
import { lunarScenario, marsScenario } from '../../../src/engine/scenarios/index.js';
import { isRunnableScenarioPackage } from '../../../src/cli/custom-scenarios.js';
import { compileScenario } from '../../../src/engine/compiler/index.js';
import type { GenerateTextFn } from '../../../src/engine/compiler/types.js';
import {
  MAX_SIMULATION_ACTORS,
  MAX_SIMULATION_POPULATION,
  MAX_SIMULATION_TURNS,
  MIN_SIMULATION_ACTORS,
} from '../../../src/cli/sim-config.js';

type Json = Record<string, any>;

const SCENARIOS = new URL('../../../scenarios/', import.meta.url);
const TEMPLATE = new URL('../../../src/engine/schema/template.json', import.meta.url);

function readJson(url: URL): Json {
  return JSON.parse(readFileSync(url, 'utf-8')) as Json;
}

/** A fresh copy of the template, safe to change. */
function template(): Json {
  return readJson(TEMPLATE);
}

/** The scenario files in scenarios/: every JSON file but the knowledge files. */
function scenarioFiles(): string[] {
  return readdirSync(SCENARIOS)
    .filter(name => name.endsWith('.json') && !(SCENARIO_KNOWLEDGE_FILES as readonly string[]).includes(name))
    .sort();
}

/** Answers every model call with text that is no hook, so each hook takes its fallback. */
const noHooks: GenerateTextFn = async () => 'not a hook';

async function prepare(source: Json) {
  return compileScenario(source, { cache: false, generateText: noHooks });
}

/** The package less its hooks, as JSON reads it. */
function lessHooks(pkg: unknown): Json {
  const { hooks: _hooks, ...rest } = pkg as Json;
  return JSON.parse(JSON.stringify(rest)) as Json;
}

function problemsOf(value: unknown): Array<{ path: string; message: string }> {
  return checkScenarioSource(value).problems.map(({ path, message }) => ({ path, message }));
}

function assertProblem(value: unknown, path: string, message: string) {
  const problems = problemsOf(value);
  assert.ok(
    problems.some(p => p.path === path && p.message === message),
    `expected "${path}: ${message}" among ${JSON.stringify(problems)}`,
  );
}

test('the knowledge files a knowledgeRef may name are the knowledge files in scenarios/', () => {
  const files = readdirSync(SCENARIOS).filter(name => name.endsWith('-knowledge.json')).sort();
  assert.deepEqual([...SCENARIO_KNOWLEDGE_FILES].sort(), files);
});

test("the schema's bounds are the run's own", () => {
  assert.equal(SCENARIO_SOURCE_LIMITS.maxTurns, MAX_SIMULATION_TURNS);
  assert.equal(SCENARIO_SOURCE_LIMITS.maxPopulation, MAX_SIMULATION_POPULATION);
  assert.equal(SCENARIO_SOURCE_LIMITS.minLeaders, MIN_SIMULATION_ACTORS);
  assert.equal(SCENARIO_SOURCE_LIMITS.maxLeaders, MAX_SIMULATION_ACTORS);
});

test('every scenario file in scenarios/ passes the source schema and fails the prepared check', () => {
  const files = scenarioFiles();
  assert.equal(files.length, 8, `the eight built-in scenarios: ${files.join(', ')}`);
  for (const file of files) {
    const source = readJson(new URL(file, SCENARIOS));
    assert.deepEqual(problemsOf(source), [], `${file} passes the source schema`);
    assert.equal(ScenarioSourceSchema.safeParse(source).success, true, `${file} parses`);
    assert.equal(isRunnableScenarioPackage(source), false, `${file} holds no hooks, so it is not a prepared package`);
  }
});

test('the template passes the source schema, fails the prepared check, and prepares into a package that passes it', async () => {
  const source = template();
  assert.deepEqual(problemsOf(source), [], 'the template passes the source schema');
  assert.equal(isRunnableScenarioPackage(source), false, 'the template holds no hooks');
  assert.equal(source.labels.name, 'My scenario');
  assert.equal(source.departments.length, 2, 'two departments');
  assert.equal(Object.keys(source.world.metrics).length, 2, 'two measures');
  assert.deepEqual(source.presets[0].leaders.map((l: Json) => `${l.name}, ${l.archetype}`), ['Ada Reyes, The Planner', 'Sam Okafor, The Improviser']);
  assert.equal(source.setup.defaultTurns, 6, 'six turns');

  const pkg = await prepare(source);
  assert.equal(isRunnableScenarioPackage(pkg), true, 'the package the compiler makes from the template is a prepared package');
});

test('the package the compiler writes, less its hooks, passes the source schema and fails the prepared check', async () => {
  const source = lessHooks(await prepare(template()));
  assert.ok(Array.isArray(source.effects), 'the package holds effects as a list');
  assert.equal(typeof source.ui.eventRenderers, 'object', 'the package holds ui.eventRenderers');
  assert.equal(source.dataDrivenHooks, undefined, 'the package holds no dataDrivenHooks');
  assert.deepEqual(problemsOf(source), [], 'the package less its hooks passes the source schema');
  assert.equal(isRunnableScenarioPackage(source), false, 'with no hooks it is not a prepared package');
});

test('a file that leaves out a colour, a policy, a world table and the setup sections is filled before it is prepared, and the file is not changed', async () => {
  const source = template();
  delete source.theme.accentColor;
  delete source.policies.sandbox;
  delete source.ui;
  delete source.world.capacities;
  delete source.world.environment;
  delete source.setup.configurableSections;
  assert.deepEqual(problemsOf(source), [], 'the schema asks for none of these');
  const asWritten = JSON.stringify(source);

  const filled = withScenarioSourceDefaults(source);
  assert.equal(JSON.stringify(source), asWritten, 'the file itself is not changed');
  assert.deepEqual(problemsOf(filled), [], 'the filled file passes the source schema');
  assert.equal(filled.theme.primaryColor, source.theme.primaryColor, 'a colour the file gives is kept');
  assert.equal(filled.theme.accentColor, SCENARIO_SOURCE_DEFAULTS.theme.accentColor);
  assert.deepEqual(filled.policies.sandbox, SCENARIO_SOURCE_DEFAULTS.policies.sandbox);
  assert.deepEqual(filled.policies.toolForging, source.policies.toolForging, 'a policy the file gives is kept');
  assert.deepEqual(filled.world.metrics, source.world.metrics, 'the measures are kept');
  assert.deepEqual(filled.world.capacities, {});
  assert.deepEqual(filled.world.environment, {});
  assert.deepEqual(filled.setup.configurableSections, SCENARIO_SOURCE_DEFAULTS.setup.configurableSections);
  assert.equal(filled.setup.defaultTurns, source.setup.defaultTurns);
  assert.equal(isRunnableScenarioPackage(await prepare(filled)), true, 'the filled file prepares into a prepared package');

  // Two filled files never share a default.
  filled.world.capacities.berths = { label: 'Berths', initial: 4 };
  assert.deepEqual(withScenarioSourceDefaults(source).world.capacities, {});

  const bare = template();
  delete bare.theme;
  delete bare.policies;
  assert.deepEqual(problemsOf(bare), []);
  assert.equal(isRunnableScenarioPackage(await prepare(withScenarioSourceDefaults(bare))), true, 'a file with no theme and no policies at all prepares too');

  const whole = template();
  assert.deepEqual(withScenarioSourceDefaults(whole), whole, 'a file that holds every part is filled with nothing');
});

test("the engine's own Mars Genesis and Lunar Outpost packages pass the source schema as JSON reads them", () => {
  for (const pkg of [marsScenario, lunarScenario]) {
    const source = JSON.parse(JSON.stringify(pkg)) as Json;
    assert.deepEqual(problemsOf(source), [], `${pkg.id} passes the source schema`);
    assert.deepEqual(problemsOf({ ...source, id: `${pkg.id}-copy` }), [], `${pkg.id} passes under an id of its own`);
  }
});

test("a scenario written on Run's Write your own passes the source schema as the server saved it", () => {
  // The recording of 12 November 2026 (tests/fixtures/compiler/README.md):
  // its theme is a line of text, it names no seed and no leaders.
  const { _persistMeta: _meta, ...saved } = readJson(new URL('../../fixtures/compiler/persisted/compiled/saltmere-delta-council.json', import.meta.url));
  assert.equal(typeof saved.theme, 'string');
  assert.equal(saved.setup.defaultSeed, undefined);
  assert.deepEqual(saved.presets, []);
  assert.deepEqual(problemsOf(saved), [], 'the saved scenario passes the source schema');
  assert.deepEqual(problemsOf({ ...saved, id: 'saltmere-delta-council-copy' }), [], 'and so does a copy under an id of its own');
  assert.equal(withScenarioSourceDefaults(saved).theme, saved.theme, 'a line of theme is kept as it is');

  const noPresets = template();
  delete noPresets.presets;
  assert.deepEqual(problemsOf(noPresets), [], 'a file with no presets passes: Run writes the leaders');
  const noLeaders = template();
  noLeaders.presets[0].leaders = [];
  assert.deepEqual(problemsOf(noLeaders), [], 'a preset that names no leaders passes too');
  const noSeed = template();
  delete noSeed.setup.defaultSeed;
  assert.deepEqual(problemsOf(noSeed), [], 'a file with no seed passes: Run gives the run one');
});

test('a part a run reads one way only is held to it', () => {
  const textMeasure = template();
  textMeasure.world.metrics.morale.initial = 'high';
  assertProblem(textMeasure, 'world.metrics.morale.initial', 'a number');

  const textCapacity = template();
  textCapacity.world.capacities.berths = { label: 'Berths', initial: true };
  assertProblem(textCapacity, 'world.capacities.berths.initial', 'a number');

  const numberStatus = template();
  numberStatus.world.statuses.alert = { label: 'Alert', initial: 3 };
  assertProblem(numberStatus, 'world.statuses.alert.initial', 'text, true or false');

  const anyKind = template();
  anyKind.world.politics.mandate = { label: 'Mandate', initial: 'contested' };
  anyKind.world.environment.season = { label: 'Dry season', initial: true };
  anyKind.world.statuses.alert = { label: 'Alert', initial: 'calm' };
  assert.deepEqual(problemsOf(anyKind), []);

  const typed = template();
  typed.world.politics.mandate = { label: 'Mandate', type: 'number', initial: 'contested' };
  assert.deepEqual(problemsOf(typed), [{ path: 'world.politics.mandate.initial', message: 'a number, as its type says' }]);

  // The header reads a run's figures by id: a status or a score's id shows none.
  const statusHeader = template();
  statusHeader.world.statuses.alert = { label: 'Alert', initial: 'calm' };
  statusHeader.ui.headerMetrics.push({ id: 'alert', format: 'number' });
  assertProblem(statusHeader, 'ui.headerMetrics.3.id', 'names alert, which no measure has');
  const scoreHeader = template();
  scoreHeader.metrics.push({ id: 'reach', source: 'metrics.supplies', format: 'number' });
  scoreHeader.ui.headerMetrics.push({ id: 'reach', format: 'number' });
  assertProblem(scoreHeader, 'ui.headerMetrics.3.id', 'names reach, which no measure has');
  const capacityHeader = template();
  capacityHeader.world.capacities.berths = { label: 'Berths', initial: 4 };
  capacityHeader.ui.headerMetrics.push({ id: 'berths', format: 'number' });
  assert.deepEqual(problemsOf(capacityHeader), []);

  // A run reads the first effects table alone.
  const table = { storm: { morale: -0.1 } };
  const entry = { id: 'category_effects', type: 'category_outcome', label: 'Category Outcome Effects', categoryDefaults: table };
  const oneTable = template();
  oneTable.effects = [entry];
  assert.deepEqual(problemsOf(oneTable), []);
  const twoTables = template();
  twoTables.effects = [entry, { ...entry, id: 'later' }];
  assert.deepEqual(problemsOf(twoTables), [{ path: 'effects', message: 'one table: a run reads the first alone' }]);
  const textEffect = template();
  textEffect.effects = { storm: { morale: 'down' } };
  assert.deepEqual(problemsOf(textEffect), [{ path: 'effects.storm.morale', message: 'a number, not text' }]);
  const noEffects = template();
  noEffects.effects = 7;
  assert.deepEqual(problemsOf(noEffects), [{ path: 'effects', message: 'a table of kinds of event, or the list a prepared scenario holds' }]);

  // The roster is built from a key person's age, department and role.
  const nameOnly = template();
  nameOnly.presets[0].personnel = [{ name: 'Mara Okonkwo' }];
  assert.deepEqual(problemsOf(nameOnly).sort((a, b) => a.path.localeCompare(b.path)), [
    { path: 'presets.0.personnel.0.age', message: 'the person has no age' },
    { path: 'presets.0.personnel.0.department', message: 'the person has no department' },
    { path: 'presets.0.personnel.0.role', message: 'the person has no role' },
  ]);
  const whole = template();
  whole.presets[0].personnel = [{ name: 'Mara Okonkwo', department: 'supply', role: 'Quartermaster', specialization: 'Stores', age: 41, featured: true }];
  assert.deepEqual(problemsOf(whole), []);

  // A run reads a topic's facts and counterpoints as lists.
  const facts = template();
  facts.knowledge = { topics: { weather: { canonicalFacts: 'Storms come in autumn.' } }, categoryMapping: { storm: ['weather'] } };
  assert.deepEqual(problemsOf(facts), [{ path: 'knowledge.topics.weather.canonicalFacts', message: 'a list of facts' }]);
  const listed = template();
  listed.knowledge = { topics: { weather: { canonicalFacts: [{ claim: 'Storms come in autumn.', source: 'Harbour log', url: 'https://example.org/log' }] } }, categoryMapping: { storm: ['weather'] } };
  assert.deepEqual(problemsOf(listed), []);

  // The server builds a file's hooks from its block: an empty one holds none of the parts.
  const emptyBlock = template();
  emptyBlock.dataDrivenHooks = {};
  assert.deepEqual(problemsOf(emptyBlock).map(p => p.path).sort(), [
    'dataDrivenHooks.departments',
    'dataDrivenHooks.directorInstructions',
    'dataDrivenHooks.fingerprintAxes',
    'dataDrivenHooks.politics',
    'dataDrivenHooks.postureRules',
    'dataDrivenHooks.reactionTemplate',
  ]);
  assertProblem(emptyBlock, 'dataDrivenHooks.postureRules', 'the block has no postureRules');

  // What the prepared check asks for is not empty where the file gives it.
  const emptyColour = template();
  emptyColour.theme.primaryColor = '';
  assert.deepEqual(problemsOf(emptyColour), [{ path: 'theme.primaryColor', message: 'a colour, not empty' }]);
  const numberTheme = template();
  numberTheme.theme = 7;
  assert.deepEqual(problemsOf(numberTheme), [{ path: 'theme', message: 'a JSON object of colours, or a line of text' }]);
  const emptyVersion = template();
  emptyVersion.version = '';
  assert.deepEqual(problemsOf(emptyVersion), [{ path: 'version', message: 'a version, not empty' }]);
});

test('each problem is named by its path and its rule in words', () => {
  const turns = template();
  turns.setup.defaultTurns = 101;
  assert.deepEqual(problemsOf(turns), [{ path: 'setup.defaultTurns', message: 'at most 100' }]);

  const textTurns = template();
  textTurns.setup.defaultSeed = 'forty-two';
  assertProblem(textTurns, 'setup.defaultSeed', 'a whole number, not text');

  for (const population of [0, 2001, 12.5]) {
    const people = template();
    people.setup.defaultPopulation = population;
    assertProblem(people, 'setup.defaultPopulation', 'a whole number from 1 to 2,000');
  }

  const untitled = template();
  delete untitled.labels.name;
  assertProblem(untitled, 'labels.name', 'a scenario needs one');

  for (const id of ['My Scenario', 'ab', 'x'.repeat(65), 'under_score']) {
    const badId = template();
    badId.id = id;
    assertProblem(badId, 'id', 'lowercase letters, digits and hyphens, 3 to 64');
  }

  const noDeptId = template();
  delete noDeptId.departments[1].id;
  assertProblem(noDeptId, 'departments.1.id', 'the department has no id');

  const twins = template();
  twins.departments[1].id = twins.departments[0].id;
  assertProblem(twins, 'departments.1.id', 'two departments share the id supply');

  const lone = template();
  lone.departments = lone.departments.slice(0, 1);
  assertProblem(lone, 'departments', '2 departments at least');

  const header = template();
  header.ui.headerMetrics.push({ id: 'foodReserve', format: 'number' });
  assertProblem(header, 'ui.headerMetrics.3.id', 'names foodReserve, which no measure has');

  const better = template();
  better.metrics[0].better = 'either';
  assertProblem(better, 'metrics.0.better', 'higher or lower');

  const oneLeader = template();
  oneLeader.presets[0].leaders = oneLeader.presets[0].leaders.slice(0, 1);
  assertProblem(oneLeader, 'presets.0.leaders', 'a run needs 2 leaders');

  const sameName = template();
  sameName.presets[0].leaders[1].name = sameName.presets[0].leaders[0].name;
  assertProblem(sameName, 'presets.0.leaders.1.name', 'two leaders are named Ada Reyes');

  const trait = template();
  trait.presets[0].leaders[0].hexaco.openness = 1.4;
  assertProblem(trait, 'presets.0.leaders.0.hexaco.openness', 'from 0 to 1');

  const oneMeasure = template();
  delete oneMeasure.world.metrics.morale;
  assertProblem(oneMeasure, 'world.metrics', '2 measures at least');

  const start = template();
  start.world.metrics.morale.initial = 1.5;
  assertProblem(start, 'world.metrics.morale.initial', 'at most the highest, 1');
});

test('knowledge is inline or a knowledgeRef naming a knowledge file of scenarios/, never both', () => {
  const unknown = template();
  delete unknown.knowledge;
  unknown.knowledgeRef = 'venus-knowledge.json';
  assertProblem(unknown, 'knowledgeRef', 'names venus-knowledge.json, which this server does not hold');

  const both = template();
  both.knowledgeRef = 'mars-knowledge.json';
  assertProblem(both, 'knowledgeRef', 'a file holds its knowledge or a knowledgeRef, never both');

  const byRef = template();
  delete byRef.knowledge;
  byRef.knowledgeRef = 'lunar-knowledge.json';
  assert.deepEqual(problemsOf(byRef), []);
});

test('a hooks object is allowed and never asked for, and the ties are checked where the shape fails too', () => {
  const withHooks = { ...template(), hooks: {} };
  assert.deepEqual(problemsOf(withHooks), []);

  const twoProblems = template();
  twoProblems.setup.defaultTurns = 101;
  twoProblems.departments[1].id = twoProblems.departments[0].id;
  const paths = problemsOf(twoProblems).map(p => p.path).sort();
  assert.deepEqual(paths, ['departments.1.id', 'setup.defaultTurns']);
});

test("a scenario's source digest is the same for the same file however it is spaced, and changes with a value, a key or an order", async () => {
  const source = template();
  const digest = await scenarioSourceDigest(source);
  assert.match(digest, /^sha256:[0-9a-f]{64}$/);

  assert.equal(await scenarioSourceDigest(JSON.parse(JSON.stringify(source, null, 4))), digest, 'spacing does not change it');
  assert.equal(canonicalScenarioJson(JSON.parse(JSON.stringify(source, null, '\t'))), canonicalScenarioJson(source));

  const changed = template();
  changed.setup.defaultTurns = 7;
  assert.notEqual(await scenarioSourceDigest(changed), digest, 'a changed value changes it');

  // A run draws the measures in the file's order and reads the first and
  // the last kind of event the knowledge maps, so an order is part of the file.
  const reordered = template();
  reordered.world.metrics = Object.fromEntries(Object.entries(reordered.world.metrics).reverse());
  assert.notEqual(await scenarioSourceDigest(reordered), digest, 'a changed order changes it');

  // A key JSON reads as an own "__proto__" is part of the text digested.
  const plain = JSON.parse('{"id":"proto-check","labels":{"name":"Proto"}}');
  const withKey = JSON.parse('{"id":"proto-check","labels":{"name":"Proto","__proto__":{"x":1}}}');
  const otherValue = JSON.parse('{"id":"proto-check","labels":{"name":"Proto","__proto__":{"x":2}}}');
  assert.notEqual(await scenarioSourceDigest(withKey), await scenarioSourceDigest(plain));
  assert.notEqual(await scenarioSourceDigest(withKey), await scenarioSourceDigest(otherValue));
});

test('text is counted in characters as the JSON Schema file counts them: an emoji is one character, not two', () => {
  // U+1F680 is one character, and two UTF-16 units a string's length counts.
  const rocket = '\u{1F680}';
  const titled = (name: string) => {
    const scenario = template();
    scenario.labels.name = name;
    return scenario;
  };
  assertProblem(titled(rocket), 'labels.name', 'at least 2 characters');
  assert.deepEqual(problemsOf(titled(rocket.repeat(2))), [], 'two emoji are two characters');
  assert.deepEqual(problemsOf(titled(rocket.repeat(80))), [], 'eighty emoji are the most a title holds');
  assertProblem(titled(rocket.repeat(81)), 'labels.name', '80 characters at most');

  // The bounds Zod would count in UTF-16 units are counted the same way.
  const summed = template();
  summed.labels.summary = rocket.repeat(400);
  assert.deepEqual(problemsOf(summed), [], 'four hundred emoji are the most a summary holds');
  summed.labels.summary = rocket.repeat(401);
  assertProblem(summed, 'labels.summary', '400 characters at most');
});

test('the digest is the same where the page has no Web Crypto, as on a server opened over plain http by its address', async () => {
  // Lengths of canonical JSON at SHA-256's padding edges (55, 56, 63, 64, 119 and 120 bytes), text past one byte a character, and a whole file.
  const values: unknown[] = [template(), '', 'Ünïcødé \u{1F680}', 'x'.repeat(53), 'x'.repeat(54), 'x'.repeat(61), 'x'.repeat(62), 'x'.repeat(117), 'x'.repeat(118), 'y'.repeat(5000)];
  const webCrypto = await Promise.all(values.map(value => scenarioSourceDigest(value)));
  Object.defineProperty(globalThis.crypto, 'subtle', { value: undefined, configurable: true });
  try {
    assert.equal(globalThis.crypto.subtle, undefined);
    for (const [i, value] of values.entries()) {
      const expected = `sha256:${createHash('sha256').update(canonicalScenarioJson(value)).digest('hex')}`;
      assert.equal(await scenarioSourceDigest(value), expected, `value ${i}`);
      assert.equal(webCrypto[i], expected, `value ${i} with Web Crypto`);
    }
  } finally {
    delete (globalThis.crypto as { subtle?: unknown }).subtle;
  }
  assert.ok(globalThis.crypto.subtle, 'Web Crypto is back');
});

test('the schema as a JSON Schema file holds the count of measures the check holds: 2 to 12', () => {
  const schema = scenarioSourceJsonSchema() as { properties: { world: { properties: { metrics: { minProperties?: number; maxProperties?: number }; capacities: { minProperties?: number } } } } };
  const measures = schema.properties.world.properties.metrics;
  assert.deepEqual([measures.minProperties, measures.maxProperties], [SCENARIO_SOURCE_LIMITS.minMeasures, SCENARIO_SOURCE_LIMITS.maxMeasures]);
  assert.deepEqual([measures.minProperties, measures.maxProperties], [2, 12]);
  assert.equal(schema.properties.world.properties.capacities.minProperties, undefined, 'capacities take any count');
  // The check refuses just past each bound, as an editor reading the file does.
  const file = template();
  const [first] = Object.values(file.world.metrics) as Json[];
  const withMeasures = (count: number) => ({
    ...file,
    world: { ...file.world, metrics: Object.fromEntries(Array.from({ length: count }, (_, i) => [`measure-${i}`, { ...first, id: `measure-${i}` }])) },
  });
  const countProblem = (count: number) => checkScenarioSource(withMeasures(count)).problems.filter(problem => problem.path === 'world.metrics').map(problem => problem.message);
  assert.deepEqual(countProblem(1), ['2 measures at least']);
  assert.deepEqual(countProblem(13), ['12 measures at most']);
});
