/**
 * What the creator's preview draws of a scenario file, by Run's own rules:
 * its title, brief, figures, key people and turn track, for a file a run
 * can play and for one that has never been without a problem.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EMPTY_FIGURES, personPathNow, previewFactsOf, trackSpoken } from './previewFacts.js';
import { keyPeopleOf } from '../../quickstart/first-screen/startingColony.js';
import { BLANK_SCENARIO_TEXT } from './startScenarios.js';

const file = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../../scenarios/${name}`, import.meta.url), 'utf8')) as Record<string, any>;
const plain = (words: string) => words.replace(/ /g, ' ');

test('Mars Genesis reads as Run shows it: its title, its brief, its figures line and its five key people', () => {
  const mars = file('mars.json');
  const facts = previewFactsOf(mars);
  assert.equal(facts.title, 'Mars Genesis');
  assert.equal(facts.brief?.words, mars.labels.tagline);
  assert.deepEqual(facts.brief?.path, ['labels', 'tagline']);
  assert.equal(facts.figures?.map(part => plain(part.words)).join(' · '), '100 people · 5 departments · 6 turns · up to 2 events a turn');
  assert.deepEqual(facts.figures?.map(part => part.path), [
    ['setup', 'defaultPopulation'], ['departments'], ['setup', 'defaultTurns'], ['setup', 'maxEventsPerTurn'],
  ]);
  assert.equal(facts.turns, 6);
  assert.equal(facts.keyPeople.length, 5);
  const preset = mars.presets.findIndex((p: { id: string }) => p.id === 'default');
  const first = mars.presets[preset].personnel[0];
  const department = mars.departments.find((d: { id: string }) => d.id === first.department).label;
  assert.deepEqual(facts.keyPeople[0], { name: first.name, department, path: ['presets', preset, 'personnel', 0] });
  assert.equal(trackSpoken(6), '6 turns, then a verdict');
});

test('a change of a figure changes the line, and a scenario that names no key people has none', () => {
  const mars = file('mars.json');
  mars.setup.defaultPopulation = 480;
  assert.match(plain(previewFactsOf(mars).figures![0].words), /^480 people$/);
  assert.deepEqual(previewFactsOf(file('atlas-lab.json')).keyPeople, []);
});

test('Blank has no title and its empty figures line', () => {
  const facts = previewFactsOf(JSON.parse(BLANK_SCENARIO_TEXT));
  assert.equal(facts.title, null);
  assert.equal(facts.figures, null);
  assert.equal(EMPTY_FIGURES, '0 people · 0 departments · 0 turns');
  assert.equal(facts.turns, 0);
});

test('the turn track draws a count a run can play, and no mark for any other', () => {
  const turns = (value: unknown) => previewFactsOf({ setup: { defaultTurns: value } }).turns;
  assert.equal(turns(1), 1);
  assert.equal(turns(100), 100);
  // A file that has never been without a problem is drawn as it reads: these counts would each be a mark, or a failed list.
  for (const count of [0, -1, 101, 6.5, 1_000_000_000, Number.MAX_SAFE_INTEGER, '6', null]) assert.equal(turns(count), 0, String(count));
  // The figures line still says what the file holds.
  assert.match(plain(previewFactsOf({ setup: { defaultTurns: 1_000_000_000 } }).figures!.map(part => part.words).join(' · ')), /1000000000 turns/);
});

test('key people a file writes in another shape are left out, and the colony reads the rest', () => {
  for (const personnel of [[null], {}, 'x', [null, { name: 'Ada', department: {} }, 7]]) {
    const facts = previewFactsOf({ presets: [null, { id: 'default', personnel }] });
    assert.doesNotThrow(() => keyPeopleOf(facts.launch, 30, false), JSON.stringify(personnel));
    assert.doesNotThrow(() => keyPeopleOf(facts.launch, 30, true), JSON.stringify(personnel));
  }
  const facts = previewFactsOf({ presets: [null, { id: 'default', personnel: [null, { name: 'Ada', department: {} }, 7] }] });
  // The one person written as an object is listed at her own place in the file, and the colony draws her name alone.
  assert.deepEqual(facts.keyPeople.map(person => ({ name: person.name, path: person.path })), [{ name: 'Ada', path: ['presets', 1, 'personnel', 1] }]);
  assert.deepEqual(keyPeopleOf(facts.launch, 30, false).map(person => ({ name: person.name, department: person.department })), [{ name: 'Ada', department: undefined }]);
  // With no preset named default the first preset written as an object is the one a run starts with.
  assert.deepEqual(previewFactsOf({ presets: ['x', { personnel: [{ name: 'Sam' }] }] }).keyPeople[0].path, ['presets', 1, 'personnel', 0]);
});

test('a key person is found where the file holds them now', () => {
  const path = ['presets', 0, 'personnel', 1];
  const file = (personnel: unknown) => ({ presets: [{ id: 'default', personnel }] });
  // Still at the place the preview drew them from.
  assert.deepEqual(personPathNow(file([{ name: 'Ada' }, { name: 'Sam' }]), path, 'Sam'), path);
  // The first person was taken out since: Sam stands one place up.
  assert.deepEqual(personPathNow(file([{ name: 'Sam' }]), path, 'Sam'), ['presets', 0, 'personnel', 0]);
  // Gone, or written twice: the list is the place, never another person.
  assert.deepEqual(personPathNow(file([{ name: 'Ada' }, { name: 'Kai' }]), path, 'Sam'), ['presets', 0, 'personnel']);
  assert.deepEqual(personPathNow(file([{ name: 'Sam' }, { name: 'Kai' }, { name: 'Sam' }]), path, 'Sam'), ['presets', 0, 'personnel']);
  assert.deepEqual(personPathNow(file('x'), path, 'Sam'), ['presets', 0, 'personnel']);
  assert.deepEqual(personPathNow({}, path, 'Sam'), ['presets', 0, 'personnel']);
});
