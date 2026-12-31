/**
 * The scenarios Studio's creator starts from: Blank names each part a
 * scenario needs, the Template has no problem, and a built-in opens as a
 * copy that differs from its file by its id and its title alone.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { checkScenarioText } from './scenarioCheck.js';
import { formatJson, pathAt, pathKey, placeOfOffset, readJson } from './jsonLines.js';
import { BUILTIN_STARTS, figuresLine } from './builtinStarts.js';
import {
  BLANK_SCENARIO_TEXT,
  TEMPLATE_SCENARIO_TEXT,
  copyAsItsSource,
  copyOfScenario,
  scenarioText,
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

test('the built-ins are every scenario file in scenarios/, with the words of each row as its file has them, in the list\'s order', () => {
  const files = ['mars.json', 'lunar.json', 'submarine.json', 'atlas-lab.json', 'corporate-quarterly.json', 'dual-superintelligence-council.json', 't2d-glp1-protocol.json', 'product-first-week.json'];
  assert.deepEqual(BUILTIN_STARTS, files.map((file) => {
    const scenario = scenarioFile(file);
    return {
      id: scenario.id,
      name: scenario.labels.name,
      summary: scenario.labels.summary.trim(),
      people: scenario.setup.defaultPopulation,
      departments: scenario.departments.length,
      turns: scenario.setup.defaultTurns,
    };
  }));
  // A scenario file added to scenarios/ needs a row: the folder holds these files and the knowledge two of them name.
  const shipped = readdirSync(new URL('../../../../../../scenarios/', import.meta.url))
    .filter(name => name.endsWith('.json') && !name.endsWith('-knowledge.json'));
  assert.deepEqual([...shipped].sort(), [...files].sort());
});

test('a built-in opens as a copy that differs from its file by its id and its title alone, and has no problem', () => {
  for (const file of ['mars.json', 't2d-glp1-protocol.json', 'dual-superintelligence-council.json', 'product-first-week.json']) {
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
  assert.equal(copyOfScenario({ ...mars, id: 'a'.repeat(64) }).id, `${'a'.repeat(59)}-copy`, 'the copy of a scenario with the longest id has an id of its own');
});

test('a copy nobody has changed reads as the version it was made from, and one with edits or a title of its own does not', () => {
  const mars = scenarioFile('mars.json');
  const copy = copyOfScenario(mars) as Record<string, any>;
  assert.equal(copyAsItsSource(scenarioText(copy), mars), JSON.stringify(mars));
  assert.equal(copyAsItsSource(scenarioText({ ...copy, id: 'mars-genesis-copy-2' }), mars), JSON.stringify(mars), 'its id is no edit');
  assert.equal(copyAsItsSource(scenarioText(copy), { ...mars, labels: { ...mars.labels, name: 'Mars Renamed' } }), JSON.stringify(mars), 'nor is a rename of its source since');
  assert.equal(copyAsItsSource(scenarioText({ ...copy, provenance: { aiGenerated: true } }), mars), JSON.stringify(mars), 'nor is the compiler\'s mark');
  assert.notEqual(copyAsItsSource(scenarioText({ ...copy, setup: { ...copy.setup, defaultTurns: 7 } }), mars), JSON.stringify(mars));
  assert.notEqual(copyAsItsSource(scenarioText({ ...copy, labels: { ...copy.labels, name: 'Red Dawn' } }), mars), JSON.stringify(mars));
  assert.equal(copyAsItsSource('{ "id": ', mars), '{ "id": ', 'text that does not parse is left as it is');
});

test('a row\'s figures read as Run writes them', () => {
  const line = (id: string) => figuresLine(BUILTIN_STARTS.find(start => start.id === id)!);
  assert.equal(line('mars-genesis'), '100 people · 5 departments · 6 turns');
  assert.equal(line('t2d-glp1-protocol'), '1 person · 5 departments · 6 turns');
  assert.equal(figuresLine({ people: 1_200, departments: 1, turns: 1 }), '1,200 people · 1 department · 1 turn');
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

test('Format changes only the spaces between parts: each figure keeps its digits, each object its keys in the file\'s order', () => {
  const text = '{"id":"a-b-c","big":12345678901234567890123,"far":1e999,"half":1.50,"2":0,"list":[1,{}],"none":[]}';
  assert.equal(
    formatJson(text),
    '{\n  "id": "a-b-c",\n  "big": 12345678901234567890123,\n  "far": 1e999,\n  "half": 1.50,\n  "2": 0,\n  "list": [\n    1,\n    {}\n  ],\n  "none": []\n}',
  );
  assert.equal(formatJson('{"a":'), null, 'text that does not parse is not formatted');
  assert.equal(formatJson('{"a":1,"a":2,"k":"\\u00e9\\/"}'), '{\n  "a": 1,\n  "a": 2,\n  "k": "\\u00e9\\/"\n}', 'a key written twice and each escape stay as written');
});

test('a number of any length reads as JSON.parse reads it', () => {
  const long = `0.${'1'.repeat(500)}`;
  const read = readJson(`{"x": ${long}}`);
  assert.ok(read.ok, 'a 502-character number parses');
  assert.equal((read.value as { x: number }).x, JSON.parse(long));
  assert.equal(readJson(`{"x": ${long}a}`).ok, false, 'a letter after it is still a problem');
});

test('a key written twice keeps the places of its last value alone', () => {
  const read = readJson('{"setup":{"defaultTurns":101},"setup":{}}');
  assert.ok(read.ok);
  assert.equal(read.places.get(pathKey(['setup', 'defaultTurns'])), undefined, 'the discarded value has no place');
  assert.deepEqual(read.children.get(pathKey(['setup'])), []);
  assert.deepEqual(read.children.get(''), ['setup']);
});

test('two paths never share a place, whatever characters a key holds', () => {
  assert.notEqual(pathKey(['a\u0000b']), pathKey(['a', 'b']));
  assert.equal(pathKey(['list', 0]), pathKey(['list', '0']), 'an index and its figure as text are one part');
  const read = readJson('{"a":{"b":1},"a\\u0000b":2}');
  assert.ok(read.ok);
  assert.equal(read.places.get(pathKey(['a', 'b']))?.valueColumn, 11, 'the nested field keeps its own place');
});
