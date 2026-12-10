/**
 * The scenarios Studio's creator starts from: Blank names each part a
 * scenario needs, the Template has no problem, and a built-in opens as a
 * copy that differs from its file by its id and its title alone.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkScenarioText } from './scenarioCheck.js';
import { pathAt, pathKey, placeOfOffset, readJson } from './jsonLines.js';
import {
  BLANK_SCENARIO_TEXT,
  BUILTIN_STARTS,
  TEMPLATE_SCENARIO_TEXT,
  copyOfScenario,
  figuresOf,
  scenarioText,
  summaryOf,
} from './startScenarios.js';

const scenarioFile = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../../scenarios/${name}`, import.meta.url), 'utf-8')) as Record<string, any>;

test('Blank is 24 lines and its problems name each part a scenario needs, the title first, in the file\'s order', () => {
  assert.equal(BLANK_SCENARIO_TEXT.split('\n').length, 24);
  assert.deepEqual(checkScenarioText(BLANK_SCENARIO_TEXT).problems.map(problem => problem.sentence), [
    'Title (line 4): a scenario needs one',
    'Turns (line 7): a scenario needs one',
    'People at the start (line 8): a scenario needs one',
    'Starts at (line 9): a scenario needs one',
    'Departments (line 11): 2 departments at least',
    'Measures (line 13): 2 measures at least',
  ]);
});

test('the Template is the file beside the scenario schema and has no problem', () => {
  assert.deepEqual(JSON.parse(TEMPLATE_SCENARIO_TEXT), JSON.parse(readFileSync(new URL('../../../../../engine/schema/template.json', import.meta.url), 'utf-8')));
  assert.deepEqual(checkScenarioText(TEMPLATE_SCENARIO_TEXT).problems, []);
});

test('the seven built-ins are the scenario files in scenarios/, by id and name', () => {
  const files = ['mars.json', 'lunar.json', 'submarine.json', 'atlas-lab.json', 'corporate-quarterly.json', 'dual-superintelligence-council.json', 't2d-glp1-protocol.json'];
  assert.deepEqual(BUILTIN_STARTS, files.map((file) => {
    const scenario = scenarioFile(file);
    return { id: scenario.id, name: scenario.labels.name };
  }));
});

test('a built-in opens as a copy that differs from its file by its id and its title alone, and has no problem', () => {
  for (const file of ['mars.json', 't2d-glp1-protocol.json', 'dual-superintelligence-council.json']) {
    const source = scenarioFile(file);
    const copy = copyOfScenario(source) as Record<string, any>;
    assert.equal(copy.id, `${source.id}-copy`);
    assert.equal(copy.labels.name, `${source.labels.name} copy`);
    assert.deepEqual(Object.keys(copy), Object.keys(source), `${file}: the copy keeps the file's order`);
    assert.deepEqual({ ...copy, id: source.id, labels: { ...copy.labels, name: source.labels.name } }, source, `${file}: every other part is the file's own`);
    assert.deepEqual(checkScenarioText(scenarioText(copy)).problems, [], `${file}: the copy has no problem`);
    assert.equal(source.id, scenarioFile(file).id, 'the file read is not changed');
  }
  const mars = scenarioFile('mars.json');
  assert.equal(mars.knowledgeRef, 'mars-knowledge.json');
  assert.equal(copyOfScenario(mars).knowledgeRef, 'mars-knowledge.json', 'the copy keeps its knowledge by reference');
});

test('a row\'s figures and summary are read from the scenario\'s own file', () => {
  assert.equal(figuresOf(scenarioFile('mars.json')), '100 people · 5 departments · 6 turns');
  assert.equal(figuresOf(scenarioFile('t2d-glp1-protocol.json')), '1 person · 5 departments · 6 turns');
  assert.equal(summaryOf(scenarioFile('mars.json')), 'Two leaders decide how a Mars colony uses its people and supplies.');
  assert.equal(figuresOf({ setup: {}, departments: [] }), null);
  assert.equal(summaryOf({ labels: {} }), null);
});

test('the reader knows the part a caret stands in and the place of an offset', () => {
  const text = '{\n  "id": "a-b-c",\n  "setup": {\n    "defaultTurns": 6\n  }\n}';
  const read = readJson(text);
  assert.ok(read.ok);
  assert.equal(pathAt(read.places, text.indexOf('6')), pathKey(['setup', 'defaultTurns']));
  assert.equal(pathAt(read.places, text.indexOf('"a-b-c"') + 2), pathKey(['id']));
  assert.equal(pathAt(read.places, 0), '');
  assert.deepEqual(placeOfOffset(text, text.indexOf('"defaultTurns"')), { line: 4, column: 5 });
  assert.deepEqual(placeOfOffset(text, 0), { line: 1, column: 1 });
  const turns = read.places.get(pathKey(['setup', 'defaultTurns']));
  assert.equal(text.slice(turns!.valueStart, turns!.end), '6');
  assert.equal(turns!.valueLine, 4);

  // A value at fault is marked on its own line.
  const tooMany = text.replace('6', '101');
  const [problem] = checkScenarioText(tooMany).problems.filter(found => found.path === 'setup.defaultTurns');
  assert.equal(problem.quote.slice(problem.mark!.from, problem.mark!.to), '101');
});
