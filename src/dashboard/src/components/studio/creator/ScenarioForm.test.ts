/**
 * What the scenario form knows about a file without drawing it: the
 * section that holds a part, the form's words for a field, the id a title
 * makes, and where the default preset's leaders stand.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { FORM_SECTIONS, fieldLabelOf, leadersPath, sectionOf, slugOf } from './ScenarioForm.js';
import { fieldSentence } from './scenarioCheck.js';

test('the six sections stand in a run\'s order', () => {
  assert.deepEqual(FORM_SECTIONS, ['Basics', 'Setting', 'People', 'Leaders', 'Measures', 'Events and turns']);
});

test('each part of a file belongs to its section, or to none where the form does not hold it', () => {
  assert.equal(sectionOf(['id']), 'Basics');
  assert.equal(sectionOf(['labels', 'name']), 'Basics');
  assert.equal(sectionOf(['labels', 'populationNoun']), 'Setting');
  assert.equal(sectionOf(['setup', 'defaultStartTime']), 'Setting');
  assert.equal(sectionOf(['setup', 'defaultPopulation']), 'People');
  assert.equal(sectionOf(['departments', 1, 'id']), 'People');
  assert.equal(sectionOf(['presets', 0, 'leaders', 1, 'name']), 'Leaders');
  assert.equal(sectionOf(['presets', 0, 'personnel', 0, 'age']), null);
  assert.equal(sectionOf(['world', 'metrics', 'morale', 'initial']), 'Measures');
  assert.equal(sectionOf(['world', 'capacities', 'berths']), null);
  assert.equal(sectionOf(['metrics', 0, 'better']), 'Measures');
  assert.equal(sectionOf(['ui', 'headerMetrics', 3, 'id']), 'Measures');
  assert.equal(sectionOf(['setup', 'defaultTurns']), 'Events and turns');
  assert.equal(sectionOf(['events', 0, 'label']), 'Events and turns');
  for (const part of ['effects', 'policies', 'knowledge', 'knowledgeRef', 'names', 'theme', 'dataDrivenHooks']) {
    assert.equal(sectionOf([part]), null, part);
  }
});

test('a field is named in the form\'s words', () => {
  assert.equal(fieldLabelOf(['setup', 'defaultTurns']), 'Turns');
  assert.equal(fieldLabelOf(['labels', 'name']), 'Title');
  assert.equal(fieldLabelOf(['departments', 0, 'role']), 'Led by');
  assert.equal(fieldLabelOf(['world', 'metrics', 'morale', 'initial']), 'Starts at');
  assert.equal(fieldLabelOf(['effects', 'storm']), null);
  assert.equal(fieldSentence('at most 100'), 'At most 100.');
  assert.equal(fieldSentence('two departments share the id medical'), 'Two departments share the id medical.');
});

test('a title makes an id of lowercase letters, digits and hyphens', () => {
  assert.equal(slugOf('Harbour Evacuation'), 'harbour-evacuation');
  assert.equal(slugOf('  T2D + GLP-1 Care!  '), 't2d-glp-1-care');
  assert.equal(slugOf('Café Über 2040'), 'cafe-uber-2040');
  assert.equal(slugOf('x'.repeat(80)).length, 64);
  assert.equal(slugOf('---'), '');
});

test('the leaders a run starts with are the default preset\'s, or the first preset\'s', () => {
  assert.deepEqual(leadersPath({ presets: [{ id: 'one', leaders: [] }, { id: 'default', leaders: [] }] }), ['presets', 1, 'leaders']);
  assert.deepEqual(leadersPath({ presets: [{ id: 'one', actors: [{}] }] }), ['presets', 0, 'actors']);
  assert.deepEqual(leadersPath({ presets: [] }), ['presets', 0, 'leaders']);
  assert.deepEqual(leadersPath({}), ['presets', 0, 'leaders']);
});
