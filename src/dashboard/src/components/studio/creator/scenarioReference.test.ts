/** The scenario file reference's address and the part an address asks for. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSON_ANCHORS, SCENARIO_REFERENCE, placeFromHref, referenceAt } from './scenarioReference.js';
import { FORM_SECTIONS } from './ScenarioForm.js';

const studio = 'https://x.test/sim?tab=studio';

const partsAt = (anchor: string, scenario: unknown) => {
  const place = placeFromHref(`${studio}&section=${anchor}`);
  assert.ok(place && 'json' in place, anchor);
  return place.json(scenario);
};

test('Key people opens those of the preset a run starts with, wherever it stands among the presets', () => {
  const presets = [{ id: 'small', personnel: [] }, { id: 'default', personnel: [] }];
  assert.deepEqual(partsAt('key-people', { presets }), [['presets', 1, 'personnel'], ['presets']]);
  assert.deepEqual(partsAt('key-people', { presets: presets.slice(0, 1) }), [['presets', 0, 'personnel'], ['presets']]);
  assert.deepEqual(partsAt('key-people', {}), [['presets']]);
});

test('each form section has its place in the reference, and an address names one', () => {
  assert.equal(referenceAt('Measures'), `${SCENARIO_REFERENCE}#measures`);
  assert.equal(referenceAt('Events and turns'), `${SCENARIO_REFERENCE}#events-and-turns`);
  for (const section of FORM_SECTIONS) {
    assert.deepEqual(placeFromHref(`${studio}&section=${referenceAt(section).split('#')[1]}`), { form: section });
  }
  assert.deepEqual(partsAt('policies', {}), [['policies']]);
  assert.equal(placeFromHref(`${studio}&section=nowhere`), null);
  assert.equal(placeFromHref(`${studio}&section=toString`), null);
  assert.equal(placeFromHref(studio), null);
});

test('every Edit this part in Studio link of the reference opens a place the creator knows', () => {
  const page = readFileSync(new URL('../../../../../../docs/SCENARIO_FILE.md', import.meta.url), 'utf8');
  const anchors = [...page.matchAll(/\[Edit this part in Studio\]\([^)]*[?&]section=([a-z-]+)\)/g)].map(match => match[1]);
  assert.equal(anchors.length, FORM_SECTIONS.length + Object.keys(JSON_ANCHORS).length);
  for (const anchor of anchors) assert.ok(placeFromHref(`${studio}&section=${anchor}`), anchor);
});
