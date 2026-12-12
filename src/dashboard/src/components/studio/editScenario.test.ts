/** Edit this scenario's address, and the creator's arrival line. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEPT_BY_MAKER, arrivalWords, editRequestFrom, editScenarioHref, heldNowhere, hrefWithoutEdit } from './editScenario.js';

const digest = `sha256:${'a'.repeat(64)}`;
const other = `sha256:${'b'.repeat(64)}`;

test('the address names the scenario, where the press was made and the version the run played', () => {
  const watch = editScenarioHref({ id: 'mars-genesis', from: 'watch', played: digest });
  assert.equal(watch, `/sim?tab=studio&edit=mars-genesis&from=watch&played=${encodeURIComponent(digest)}`);
  assert.deepEqual(editRequestFrom(`https://paracosm.agentos.sh${watch}`), { id: 'mars-genesis', from: 'watch', played: digest });
  assert.deepEqual(editRequestFrom(`https://x.test${editScenarioHref({ id: 'mars-genesis', from: 'reports', played: null })}`), { id: 'mars-genesis', from: 'reports', played: null });
  assert.deepEqual(editRequestFrom(`https://x.test${editScenarioHref({ id: 'lunar-outpost', from: 'run' })}`), { id: 'lunar-outpost', from: 'run' });
  assert.equal(editRequestFrom('https://x.test/sim?tab=studio'), null);
  assert.equal(hrefWithoutEdit(`https://x.test${watch}`), 'https://x.test/sim?tab=studio');
});

test('the arrival line says whose the scenario is, the copy\'s id, and whether it is the version the run played', () => {
  assert.equal(arrivalWords({ name: 'Mars Genesis', kind: 'builtin', builtin: true, copyId: 'mars-genesis-copy', digest, played: digest }),
    'Mars Genesis is built in. This is your copy, under the id mars-genesis-copy.');
  assert.equal(arrivalWords({ name: 'Harbour Evacuation', kind: 'compiled', builtin: false, copyId: 'harbour-evacuation-copy', digest }),
    'Harbour Evacuation was written on Run. This is your copy, under the id harbour-evacuation-copy.');
  assert.equal(arrivalWords({ name: 'Harbour Evacuation', kind: 'studio', builtin: false, copyId: null, digest, played: other }),
    'This run played an earlier version of Harbour Evacuation. This is the version the server holds now.');
  assert.equal(arrivalWords({ name: 'Harbour Evacuation', kind: 'studio', builtin: false, copyId: null, digest, played: null }),
    "This run's file does not say which version of Harbour Evacuation it played. This is the version the server holds now.");
  assert.equal(arrivalWords({ name: 'Mars Genesis', kind: 'builtin', builtin: true, copyId: 'mars-genesis-copy', digest, played: other }),
    'Mars Genesis is built in. This is your copy, under the id mars-genesis-copy. This run played an earlier version of Mars Genesis. This is the version the server holds now.');
  assert.equal(arrivalWords({ name: 'Harbour Evacuation', kind: 'draft', builtin: false, copyId: null, digest, played: digest }), '');
  assert.equal(heldNowhere('harbour-evacuation'), 'This run played harbour-evacuation, which this server holds no more and this browser never kept. Drop its file, or start from a built-in.');
  assert.equal(KEPT_BY_MAKER, 'This run played a scenario its maker keeps to themselves. Ask them for its file, or start from a built-in.');
});
