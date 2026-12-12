/** Edit this scenario's address, and the creator's arrival line. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { scenarioSourceDigest } from '../../../../engine/schema/scenario-source.js';
import { digestOfText } from './creator/fileDigest.js';
import { KEPT_BY_MAKER, arrivalWords, copyHereWords, editRequestFrom, editScenarioHref, heldNowhere, hrefWithoutEdit, notAnswered, withEdit } from './editScenario.js';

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

test('a copy this browser keeps apart from the server\'s is named as the browser\'s, and a version that cannot be told is not claimed', () => {
  const own = { name: 'Harbour Evacuation', kind: 'draft', builtin: false, copyId: null, heldBy: 'browser' as const };
  assert.equal(arrivalWords({ ...own, digest, played: other }),
    'This run played another version of Harbour Evacuation. This is the version this browser keeps.');
  assert.equal(arrivalWords({ ...own, digest, played: null }),
    "This run's file does not say which version of Harbour Evacuation it played. This is the version this browser keeps.");
  assert.equal(arrivalWords({ ...own, digest, played: digest }), '');
  assert.equal(arrivalWords({ ...own, digest: '', played: other }), '');
});

test('the digest of a file\'s text is the digest the server writes, whatever the spacing, and empty for text that does not parse', async () => {
  const source = { id: 'harbour-evacuation', labels: { name: 'Harbour Evacuation' } };
  assert.equal(await digestOfText(JSON.stringify(source, null, 2)), await scenarioSourceDigest(source));
  assert.equal(await digestOfText('{ "id": '), '');
});

test('opened in the page, the request joins the address in hand, and is taken out again with the rest left as it was', () => {
  const held = 'https://x.test/sim?tab=studio&replay=run-1';
  const asked = withEdit(held, { id: 'mars-genesis', from: 'watch', played: digest });
  assert.deepEqual(editRequestFrom(asked), { id: 'mars-genesis', from: 'watch', played: digest });
  assert.equal(hrefWithoutEdit(asked), held);
  // A request that names no run takes no version over from the one before it.
  assert.deepEqual(editRequestFrom(withEdit(asked, { id: 'lunar-outpost', from: 'run' })), { id: 'lunar-outpost', from: 'run' });
});

test('a server that did not answer for a scenario is never said to hold it no more', () => {
  assert.equal(notAnswered('harbour-evacuation', 503), 'The server is still loading harbour-evacuation after a restart. Try again in a few seconds.');
  assert.equal(notAnswered('harbour-evacuation', 500), 'harbour-evacuation did not open. Try again in a few seconds.');
});

test('a copy this browser keeps is offered when the server gives no file, and the line says why', () => {
  const at = { id: 'mars-genesis', name: 'Mars Genesis', when: 'today at 9:30 AM' };
  assert.equal(copyHereWords({ ...at, status: 404, offline: false }), 'This server holds Mars Genesis no more. You have a copy of Mars Genesis from today at 9:30 AM.');
  assert.equal(copyHereWords({ ...at, status: 403, offline: false }), 'The maker of Mars Genesis keeps it to themselves. You have a copy of Mars Genesis from today at 9:30 AM.');
  assert.equal(copyHereWords({ ...at, status: 0, offline: true }), 'You are offline. You have a copy of Mars Genesis from today at 9:30 AM.');
  assert.equal(copyHereWords({ ...at, status: 503, offline: false }), 'The server is still loading mars-genesis after a restart. Try again in a few seconds. You have a copy of Mars Genesis from today at 9:30 AM.');
  assert.equal(copyHereWords({ ...at, status: 0, offline: false }), 'mars-genesis did not open. Try again in a few seconds. You have a copy of Mars Genesis from today at 9:30 AM.');
});
