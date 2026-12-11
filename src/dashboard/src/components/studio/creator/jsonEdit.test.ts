/**
 * Changes to a scenario file's text by the path of one part: the part
 * changes and every other line of the file stays as it was written.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { removeJsonValue, renameJsonKey, setJsonValue, valueAt } from './jsonEdit.js';

const templateText = readFileSync(new URL('../../../../../engine/schema/template.json', import.meta.url), 'utf-8');
const marsText = readFileSync(new URL('../../../../../../scenarios/mars.json', import.meta.url), 'utf-8');

/** The 1-based lines of `before` and `after` that differ, when both hold as many lines. */
function changedLines(before: string, after: string): number[] {
  const [a, b] = [before.split('\n'), after.split('\n')];
  assert.equal(a.length, b.length, 'the file holds as many lines as before');
  return a.flatMap((line, index) => (line === b[index] ? [] : [index + 1]));
}

const lineHolding = (text: string, needle: string) => text.slice(0, text.indexOf(needle)).split('\n').length;

test('a value the file holds changes on its own line and no other', () => {
  const turns = setJsonValue(marsText, ['setup', 'defaultTurns'], 8)!;
  assert.deepEqual(changedLines(marsText, turns), [lineHolding(marsText, '"defaultTurns"')]);
  assert.equal(valueAt(JSON.parse(turns), ['setup', 'defaultTurns']), 8);

  const title = setJsonValue(marsText, ['labels', 'name'], 'Harbour "Evacuation"')!;
  assert.deepEqual(changedLines(marsText, title), [lineHolding(marsText, '"name": "Mars Genesis"')]);
  assert.equal(JSON.parse(title).labels.name, 'Harbour "Evacuation"');

  assert.equal(setJsonValue(marsText, ['setup', 'defaultTurns'], JSON.parse(marsText).setup.defaultTurns), marsText, 'the same value leaves the text as it is');
  assert.equal(setJsonValue('{ "id": ', ['id'], 'x'), null, 'text that does not parse takes no change');
});

test('a part the file lacks is added as the last member of the object that should hold it', () => {
  const text = '{\n  "id": "a-b-c",\n  "labels": {\n    "name": "A"\n  },\n  "world": {}\n}';
  const summary = setJsonValue(text, ['labels', 'summary'], 'One line.')!;
  assert.equal(summary, '{\n  "id": "a-b-c",\n  "labels": {\n    "name": "A",\n    "summary": "One line."\n  },\n  "world": {}\n}');

  const nested = setJsonValue(text, ['world', 'metrics', 'morale', 'initial'], 0.8)!;
  assert.deepEqual(JSON.parse(nested).world, { metrics: { morale: { initial: 0.8 } } });
  assert.match(nested, /"world": \{\n    "metrics": \{\n      "morale": \{\n        "initial": 0\.8\n      \}\n    \}\n  \}/);

  const setup = setJsonValue(text, ['setup', 'defaultTurns'], 6)!;
  assert.deepEqual(JSON.parse(setup).setup, { defaultTurns: 6 });
  assert.ok(setup.endsWith('"world": {},\n  "setup": {\n    "defaultTurns": 6\n  }\n}'));

  const list = setJsonValue('{\n  "departments": [\n    {\n      "id": "a"\n    }\n  ]\n}', ['departments', 1], { id: 'b' })!;
  assert.deepEqual(JSON.parse(list).departments, [{ id: 'a' }, { id: 'b' }]);
  assert.equal(list, '{\n  "departments": [\n    {\n      "id": "a"\n    },\n    {\n      "id": "b"\n    }\n  ]\n}');

  const inline = setJsonValue('{ "ui": { "a": 1 } }', ['ui', 'b'], [2])!;
  assert.equal(inline, '{ "ui": { "a": 1, "b": [2] } }');
});

test('a part taken out goes with its comma, and the parts beside it keep their lines', () => {
  const text = '{\n  "a": 1,\n  "b": {\n    "x": true\n  },\n  "c": [1, 2, 3]\n}';
  assert.equal(removeJsonValue(text, ['a']), '{\n  "b": {\n    "x": true\n  },\n  "c": [1, 2, 3]\n}');
  assert.equal(removeJsonValue(text, ['c']), '{\n  "a": 1,\n  "b": {\n    "x": true\n  }\n}');
  assert.equal(removeJsonValue(text, ['b', 'x']), '{\n  "a": 1,\n  "b": {},\n  "c": [1, 2, 3]\n}');
  assert.equal(removeJsonValue(text, ['c', 1]), '{\n  "a": 1,\n  "b": {\n    "x": true\n  },\n  "c": [1, 3]\n}');
  assert.equal(removeJsonValue(text, ['missing']), text);

  const better = setJsonValue(templateText, ['metrics', 0, 'better'], 'lower')!;
  assert.equal(JSON.parse(better).metrics[0].better, 'lower');
  assert.equal(removeJsonValue(better, ['metrics', 0, 'better']), templateText, 'adding a member and taking it out again is the file as it was');
});

test('a member takes another name in its place, with its value as written', () => {
  const text = '{\n  "world": {\n    "metrics": {\n      "morale": { "initial": 0.8 },\n      "supplies": { "initial": 40 }\n    }\n  }\n}';
  assert.equal(
    renameJsonKey(text, ['world', 'metrics'], 'morale', 'spirit'),
    '{\n  "world": {\n    "metrics": {\n      "spirit": { "initial": 0.8 },\n      "supplies": { "initial": 40 }\n    }\n  }\n}',
  );
  assert.equal(renameJsonKey(text, ['world', 'metrics'], 'morale', 'supplies'), null, 'a name another member holds is not taken');
  assert.equal(renameJsonKey(text, ['world', 'metrics'], 'absent', 'x'), null);
});
