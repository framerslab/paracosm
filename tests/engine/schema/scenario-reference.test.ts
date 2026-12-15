/**
 * The scenario file reference (docs/SCENARIO_FILE.md) and the scenario
 * source schema cannot disagree: the page names every part of the schema
 * down to three names deep (a list's entries written `[]` and a table's
 * entries `<id>`, neither counted as a name), and no part the schema lacks.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCENARIO_SOURCE_LIMITS, ScenarioSourceSchema, checkScenarioSource, scenarioSourceJsonSchema } from '../../../src/engine/schema/scenario-source.js';

interface Def { type: string; shape?: Record<string, unknown>; innerType?: unknown; in?: unknown; element?: unknown; valueType?: unknown; options?: unknown[] }
const defOf = (schema: unknown): Def => (schema as { _zod: { def: Def } })._zod.def;
const WRAPPERS = new Set(['optional', 'nullable', 'default', 'prefault', 'readonly', 'nonoptional', 'catch']);

function unwrap(schema: unknown): unknown {
  let at = schema;
  for (;;) {
    const def = defOf(at);
    if (WRAPPERS.has(def.type)) at = def.innerType;
    else if (def.type === 'pipe') at = def.in;
    else return at;
  }
}

/** The parts of a schema as paths, down to `most` names. */
function partsOf(schema: unknown, prefix: string, named: number, most: number, out: Set<string>): Set<string> {
  const at = unwrap(schema);
  const def = defOf(at);
  if (def.type === 'union') {
    for (const option of def.options ?? []) partsOf(option, prefix, named, most, out);
    return out;
  }
  if (def.type === 'array') return partsOf(def.element, `${prefix}[]`, named, most, out);
  if (def.type === 'record') {
    const value = unwrap(def.valueType);
    if (defOf(value).type === 'object') partsOf(value, `${prefix}.<id>`, named, most, out);
    return out;
  }
  if (def.type !== 'object') return out;
  for (const [key, child] of Object.entries(def.shape ?? {})) {
    if (named + 1 > most) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    out.add(path);
    partsOf(child, path, named + 1, most, out);
  }
  return out;
}

const page = readFileSync(new URL('../../../docs/SCENARIO_FILE.md', import.meta.url), 'utf8');
/** The paths the page's tables name, in their second column. */
const named = new Set(page.split('\n')
  .filter(line => line.startsWith('| ') && !line.startsWith('| In the form'))
  .map(line => /^`([^`]+)`$/.exec(line.slice(1).split('|')[1]?.trim() ?? '')?.[1])
  .filter((path): path is string => !!path));

test('the reference names every part of the scenario source schema, three names deep', () => {
  const required = partsOf(ScenarioSourceSchema, '', 0, 3, new Set());
  assert.ok(required.size > 100, `the walk found ${required.size} parts`);
  const missing = [...required].filter(path => !named.has(path));
  assert.deepEqual(missing, [], `parts the reference leaves out: ${missing.join(', ')}`);
});

test('the reference names no part the schema lacks', () => {
  const every = partsOf(ScenarioSourceSchema, '', 0, Infinity, new Set());
  const unknown = [...named].filter(path => !every.has(path));
  assert.deepEqual(unknown, [], `parts the schema lacks: ${unknown.join(', ')}`);
});

test('the reference links to Studio at its head and from each section, and to the schema as a file', () => {
  const lines = page.split('\n');
  assert.equal(lines[0], '# Scenario file reference');
  assert.ok(page.includes('[Make or edit a scenario in Studio](https://paracosm.agentos.sh/sim?tab=studio)'));
  const sections = lines.filter(line => line.startsWith('## ') && line !== '## Contents');
  assert.ok(sections.length >= 6);
  for (const anchor of ['basics', 'setting', 'people', 'leaders', 'measures', 'events-and-turns']) {
    assert.ok(page.includes(`[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=${anchor})`), anchor);
  }
  assert.ok(page.includes('https://paracosm.agentos.sh/schema/scenario-source.json'));
});

test('the schema as a JSON Schema file names the parts a scenario needs', () => {
  const schema = scenarioSourceJsonSchema() as { $id?: string; type?: string; required?: string[]; properties?: Record<string, unknown> };
  assert.equal(schema.$id, 'https://paracosm.agentos.sh/schema/scenario-source.json');
  assert.equal(schema.type, 'object');
  for (const part of ['id', 'labels', 'setup', 'world', 'departments']) assert.ok(schema.required?.includes(part), part);
  assert.ok(schema.properties?.presets);
  // The bounds the check holds in code are in the file too, so a person's editor refuses what Studio refuses.
  const id = schema.properties?.id as { pattern?: string };
  const name = (schema.properties?.labels as { properties: Record<string, { minLength?: number; maxLength?: number }> }).properties.name;
  assert.equal(new RegExp(id.pattern!).test('Bad Id'), false);
  assert.equal(new RegExp(id.pattern!).test('mars-genesis'), true);
  assert.deepEqual([name.minLength, name.maxLength], [2, 80]);
});

test('the schema as a JSON Schema file holds the count of measures the check holds: 2 to 12', () => {
  const schema = scenarioSourceJsonSchema() as { properties: { world: { properties: { metrics: { minProperties?: number; maxProperties?: number }; capacities: { minProperties?: number } } } } };
  const measures = schema.properties.world.properties.metrics;
  assert.deepEqual([measures.minProperties, measures.maxProperties], [SCENARIO_SOURCE_LIMITS.minMeasures, SCENARIO_SOURCE_LIMITS.maxMeasures]);
  assert.deepEqual([measures.minProperties, measures.maxProperties], [2, 12]);
  assert.equal(schema.properties.world.properties.capacities.minProperties, undefined, 'capacities take any count');
  // The check refuses just past each bound, as an editor reading the file does.
  const template = JSON.parse(readFileSync(new URL('../../../src/engine/schema/template.json', import.meta.url), 'utf8')) as { world: { metrics: Record<string, Record<string, unknown>> } };
  const [first] = Object.entries(template.world.metrics);
  const withMeasures = (count: number) => ({
    ...template,
    world: { ...template.world, metrics: Object.fromEntries(Array.from({ length: count }, (_, i) => [`measure-${i}`, { ...first[1], id: `measure-${i}` }])) },
  });
  const countProblem = (count: number) => checkScenarioSource(withMeasures(count)).problems.filter(problem => problem.path === 'world.metrics').map(problem => problem.message);
  assert.deepEqual(countProblem(1), ['2 measures at least']);
  assert.deepEqual(countProblem(13), ['12 measures at most']);
});
