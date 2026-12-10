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
 * the compiler makes from the template passes the prepared check; and each
 * kind of problem the creator lists is named by its path and its rule.
 *
 * No model is called: the compile runs on a stand-in that answers every
 * hook with text that is no hook, so each hook takes the compiler's own
 * fallback.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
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
  assert.equal(files.length, 7, `the seven built-in scenarios: ${files.join(', ')}`);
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

test("a scenario's source digest is the same for the same scenario and changes with any value", async () => {
  const source = template();
  const digest = await scenarioSourceDigest(source);
  assert.match(digest, /^sha256:[0-9a-f]{64}$/);

  const reordered = Object.fromEntries(Object.entries(source).reverse());
  assert.equal(await scenarioSourceDigest(JSON.parse(JSON.stringify(reordered, null, 4))), digest, 'key order and spacing do not change it');
  assert.equal(canonicalScenarioJson(reordered), canonicalScenarioJson(source));

  const changed = template();
  changed.setup.defaultTurns = 7;
  assert.notEqual(await scenarioSourceDigest(changed), digest, 'a changed value changes it');
});
