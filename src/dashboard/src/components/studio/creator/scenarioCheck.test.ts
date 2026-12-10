/**
 * Studio's check of a scenario file as text: each problem by its field in
 * the form's words, its line and that line quoted, in the list's order.
 *
 * The template beside the scenario schema is the file every case starts
 * from; its lines are read from its own text, so a change to the template
 * moves the expected lines with it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkScenarioText, fieldNameOf, problemCount, sizeWords, SCENARIO_MAX_BYTES } from './scenarioCheck.js';
import { lineOf, pathKey, readJson } from './jsonLines.js';
import { looksLikeScenario, scenarioTitleOf } from './scenarioShape.js';

const templateText = readFileSync(new URL('../../../../../engine/schema/template.json', import.meta.url), 'utf-8');
const fixture = (name: string) => readFileSync(new URL(`../../../../../../tests/fixtures/${name}`, import.meta.url), 'utf-8');

type Json = Record<string, any>;
const template = (): Json => JSON.parse(templateText) as Json;
const written = (value: unknown): string => JSON.stringify(value, null, 2);

/** The 1-based line of `text` that holds `needle`, counted from its first match. */
function lineHolding(text: string, needle: string): number {
  const at = text.indexOf(needle);
  assert.ok(at >= 0, `the text holds ${needle}`);
  return text.slice(0, at).split('\n').length;
}

test('the template has no problem, and its parts are found on their own lines', () => {
  const check = checkScenarioText(templateText);
  assert.deepEqual(check.problems, []);
  assert.equal(problemCount(check.problems.length), 'No problems');
  const read = readJson(templateText);
  assert.ok(read.ok);
  assert.deepEqual(read.value, JSON.parse(templateText), 'the reader answers what JSON.parse answers');
  assert.equal(read.places.get(pathKey(['setup', 'defaultTurns']))?.line, lineHolding(templateText, '"defaultTurns"'));
  assert.equal(read.places.get(pathKey(['departments', 1, 'id']))?.line, lineHolding(templateText, `"id": "${template().departments[1].id}"`));
});

test('a value out of its range is one row: the field in the form\'s words, its line, its rule and the line quoted', () => {
  const text = templateText.replace(/"defaultTurns": \d+/, '"defaultTurns": 101');
  const line = lineHolding(text, '"defaultTurns": 101');
  const { problems } = checkScenarioText(text);
  assert.equal(problems.length, 1);
  assert.equal(problemCount(1), '1 problem');
  const [turns] = problems;
  assert.equal(turns.sentence, `Turns (line ${line}): at most 100`);
  assert.equal(turns.field, 'Turns');
  assert.equal(turns.rule, 'at most 100');
  assert.equal(turns.line, line);
  assert.equal(turns.quote.trim(), '"defaultTurns": 101,');
  assert.equal(turns.kind, 'field');
});

test('a part an entry leaves out is named by the entry and stands on the entry\'s first line', () => {
  const scenario = template();
  scenario.setup.defaultTurns = 101;
  const second = scenario.departments[1];
  delete second.id;
  const text = written(scenario);
  const { problems } = checkScenarioText(text);
  assert.equal(problemCount(problems.length), '2 problems');
  const labelLine = lineHolding(text, `"label": ${JSON.stringify(second.label)}`);
  assert.deepEqual(problems.map(p => p.sentence), [
    `Turns (line ${lineHolding(text, '"defaultTurns": 101')}): at most 100`,
    `Departments (line ${labelLine}): the second department has no id`,
  ], 'in the file\'s order');
  assert.equal(problems[1].quote.trim(), `"label": ${JSON.stringify(second.label)},`);
});

test('the id\'s problem stands first, then the rest in the file\'s order', () => {
  const scenario = template();
  scenario.setup.defaultPopulation = 2001;
  delete scenario.labels.name;
  scenario.id = 'My Scenario';
  const text = written(scenario);
  const sentences = checkScenarioText(text).problems.map(p => p.sentence);
  assert.equal(sentences[0], `Id (line ${lineHolding(text, '"id": "My Scenario"')}): lowercase letters, digits and hyphens, 3 to 64`);
  assert.match(sentences[1], /^Title \(line \d+\): a scenario needs one$/);
  assert.match(sentences[2], /^People at the start \(line \d+\): a whole number from 1 to 2,000$/);
  assert.equal(sentences.length, 3);
});

test('each kind of problem reads in the form\'s words', () => {
  const seed = template();
  seed.setup.defaultSeed = 'forty-two';
  assert.match(checkScenarioText(written(seed)).problems[0].sentence, /^Seed \(line \d+\): a whole number, not text$/);

  const header = template();
  header.ui.headerMetrics.push({ id: 'foodReserve', format: 'number' });
  assert.match(checkScenarioText(written(header)).problems[0].sentence, /^Shown at the top of a run \(line \d+\): names foodReserve, which no measure has$/);

  const knowledge = template();
  delete knowledge.knowledge;
  knowledge.knowledgeRef = 'venus-knowledge.json';
  assert.match(checkScenarioText(written(knowledge)).problems[0].sentence, /^Knowledge \(line \d+\): names venus-knowledge\.json, which this server does not hold$/);

  const twins = template();
  twins.metrics[1].id = twins.metrics[0].id;
  assert.match(checkScenarioText(written(twins)).problems[0].sentence, new RegExp(`^Measures \\(line \\d+\\): two measures share the id ${twins.metrics[0].id}$`));

  assert.equal(fieldNameOf('presets.0.leaders.1.name'), 'Leaders');
  assert.equal(fieldNameOf('presets.0.personnel.0.age'), 'Key people');
  assert.equal(fieldNameOf('world.metrics.morale.initial'), 'Measures');
  assert.equal(fieldNameOf('somethingElse.deep'), 'somethingElse.deep');
});

test('text that does not parse is one row with its line and column, and nothing else is checked', () => {
  const broken = templateText.replace(/"defaultTurns": \d+/, '"defaultTurns": 101').replace(/\}\s*$/, '');
  const check = checkScenarioText(broken);
  assert.equal(check.problems.length, 1, 'the turns are not checked until the text parses');
  assert.equal(check.problems[0].kind, 'syntax');
  assert.match(check.problems[0].sentence, /^Line \d+, column \d+: a comma or a closing brace belongs here$/);
  assert.equal(check.value, undefined);

  const noComma = '{\n  "id": "a-b-c"\n  "labels": {}\n}';
  const comma = checkScenarioText(noComma).problems[0];
  assert.equal(comma.sentence, 'Line 3, column 3: a comma or a closing brace belongs here');
  assert.equal(comma.quote, '  "labels": {}');
  assert.equal(lineOf(noComma, 2), '  "id": "a-b-c"');
});

test('a file past the most a saved scenario holds lists its size first and is checked as usual', () => {
  const scenario = template();
  scenario.setup.defaultTurns = 101;
  scenario.padding = 'x'.repeat(SCENARIO_MAX_BYTES);
  const check = checkScenarioText(written(scenario));
  assert.equal(check.problems[0].kind, 'size');
  assert.equal(check.problems[0].sentence, `The file is ${sizeWords(check.bytes)}; a saved scenario holds 256 KB at most. Download keeps it.`);
  assert.match(check.problems[1].sentence, /^Turns \(line \d+\): at most 100$/);
});

test('a file is a scenario by what it holds, never by the schema', () => {
  assert.equal(looksLikeScenario(template()), true);
  const withProblems = template();
  withProblems.setup.defaultTurns = 101;
  delete withProblems.departments;
  assert.equal(looksLikeScenario(withProblems), true, 'a scenario with problems is still a scenario');
  assert.equal(looksLikeScenario(JSON.parse(readFileSync(new URL('../../../../../../scenarios/mars.json', import.meta.url), 'utf-8'))), true);
  assert.equal(looksLikeScenario(JSON.parse(fixture('runArtifact-v0.8-turn-loop.json'))), false, 'a saved run is not');
  assert.equal(looksLikeScenario(JSON.parse(fixture('runArtifact-v0.8-bundle.json'))), false, 'a bundle is not');
  assert.equal(looksLikeScenario({ bundleId: 'b', artifacts: [], labels: {}, setup: {} }), false);
  assert.equal(looksLikeScenario({ hello: 'world' }), false);
  assert.equal(looksLikeScenario({ labels: {} }), false, 'one part alone does not tell');
  assert.equal(looksLikeScenario([template()]), false);
  assert.equal(scenarioTitleOf(template(), 'file.json'), 'My scenario');
  assert.equal(scenarioTitleOf({ labels: { name: '  ' } }, 'file.json'), 'file.json');
});
