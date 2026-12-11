/** The scenario file reference's address and the section an address asks for. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIO_REFERENCE, referenceAt, sectionFromHref } from './scenarioReference.js';
import { FORM_SECTIONS } from './ScenarioForm.js';

test('each form section has its place in the reference, and an address names one', () => {
  assert.equal(referenceAt('Measures'), `${SCENARIO_REFERENCE}#measures`);
  assert.equal(referenceAt('Events and turns'), `${SCENARIO_REFERENCE}#events-and-turns`);
  for (const section of FORM_SECTIONS) assert.equal(sectionFromHref(`https://x.test/sim?tab=studio&section=${referenceAt(section).split('#')[1]}`), section);
  assert.equal(sectionFromHref('https://x.test/sim?tab=studio&section=nowhere'), null);
  assert.equal(sectionFromHref('https://x.test/sim?tab=studio'), null);
});
