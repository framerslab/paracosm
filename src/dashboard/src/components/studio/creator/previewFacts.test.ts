/**
 * What the creator's preview draws of a scenario file, by Run's own rules,
 * and the words of Download and Copy link.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EMPTY_FIGURES, previewFactsOf, trackSpoken } from './previewFacts.js';
import { linkOff, scenarioLink, staleLinkLine } from './CreatorKeys.js';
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

test('Copy link works once Run has prepared the scenario, for an id short enough to link', () => {
  assert.equal(scenarioLink('https://paracosm.agentos.sh', 'harbour-evacuation'), 'https://paracosm.agentos.sh/sim/scenario/harbour-evacuation');
  assert.equal(linkOff('harbour-evacuation', null), 'A link works once Run has prepared this scenario.');
  assert.equal(linkOff('harbour-evacuation', 0), undefined);
  assert.equal(linkOff('é'.repeat(186), Date.now()), 'This id is too long to link: 1,116 bytes; 1,024 at most.');
  const at = new Date(2026, 11, 10, 16, 10).getTime();
  assert.equal(staleLinkLine(at), 'The link opens the version Run last prepared, from 4:10 PM. Press Run to bring it up to date.');
  assert.equal(staleLinkLine(0), 'The link opens the version Run last prepared. Press Run to bring it up to date.');
});
