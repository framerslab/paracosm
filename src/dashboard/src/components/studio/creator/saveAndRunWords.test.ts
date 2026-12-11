/**
 * The words of Save, Run, Copy link and Your scenarios in Studio's creator:
 * why a key is off, what Run will do and on whose key, what a link opens, a
 * kept scenario's line, and the two lists of a visitor's scenarios as one.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { LINK_ID_UNWRITABLE, linkOff, offReason, runLine, scenarioLink, staleLinkLine } from './CreatorKeys.js';
import { freeId, whenWords, type KeptScenario } from './creatorStore.js';
import { mergeYours, rowWords } from './YourScenarios.js';

const up = { online: true, cookies: true };

test('Save and Run say why they are off, the problems first', () => {
  assert.equal(offReason(up, 0, false, 'save'), undefined);
  assert.equal(offReason(up, 2, false, 'save'), 'Fix 2 problems to save.');
  assert.equal(offReason(up, 1, false, 'run'), 'Fix 1 problem to run.');
  assert.equal(offReason(up, 0, true, 'run'), 'Fix the syntax problem to run.');
  assert.equal(offReason({ online: true, cookies: false }, 0, false, 'save'), 'This browser keeps no cookie, so a save would not be yours alone. Download keeps your work.');
  assert.equal(offReason({ online: false, cookies: true }, 0, false, 'save'), 'You are offline. Your changes are kept in this browser; Save comes back with the connection.');
  assert.equal(offReason({ online: false, cookies: true }, 0, false, 'run'), 'You are offline. Run comes back with the connection.');
  assert.equal(offReason({ online: false, cookies: false }, 3, false, 'save'), 'Fix 3 problems to save.');
});

test('the line under the keys says what Run will do, with the server\'s own figures', () => {
  assert.equal(runLine({ prepared: true, payer: 'host', free: { remaining: 4, limit: 5, resetAt: 0 } }), 'Prepared. Run opens it on the Run tab.');
  assert.equal(runLine({ prepared: false, payer: 'host', free: { remaining: 4, limit: 5, resetAt: 0 } }), 'Run prepares this scenario first. 4 of 5 free today.');
  assert.equal(runLine({ prepared: false, payer: 'host', free: null }), 'Run prepares this scenario first.');
  assert.equal(runLine({ prepared: false, payer: 'own', free: null }), 'Run prepares this scenario first, on your own key.');
  assert.equal(runLine({ prepared: false, payer: 'server', free: null }), 'Run prepares this scenario first.');
});

test('a new scenario takes the first id this browser does not keep, 64 characters at most', () => {
  assert.equal(freeId('my-scenario', new Set()), 'my-scenario');
  assert.equal(freeId('my-scenario', new Set(['my-scenario'])), 'my-scenario-2');
  assert.equal(freeId('my-scenario', new Set(['my-scenario', 'my-scenario-2'])), 'my-scenario-3');
  const long = 'x'.repeat(64);
  const next = freeId(long, new Set([long]));
  assert.equal(next.length, 64);
  assert.ok(next.endsWith('-2'));
});

test('a time is said in the visitor\'s own words', () => {
  const now = Date.UTC(2026, 11, 10, 18, 0, 0);
  assert.equal(whenWords(now - 20_000, now, 'en-US'), 'just now');
  assert.equal(whenWords(now - 12 * 60_000, now, 'en-US'), '12 minutes ago');
  assert.equal(whenWords(now - 3 * 3_600_000, now, 'en-US'), '3 hours ago');
  assert.match(whenWords(now - 30 * 3_600_000, now, 'en-US'), /^yesterday at \d{1,2}:\d{2}\s?(AM|PM)$/);
  assert.match(whenWords(now - 9 * 86_400_000, now, 'en-US'), /^Dec 1 at \d{1,2}:\d{2}\s?(AM|PM)$/);
});

test('Your scenarios lists each scenario once, the browser\'s copy first, newest edit first', () => {
  const kept = (id: string, editedAt: number, more: Partial<KeptScenario> = {}): KeptScenario => ({ id, title: id.toUpperCase(), text: '{}', editedAt, problems: 0, ...more });
  const rows = mergeYours(
    [kept('older', 1_000), kept('newer', 5_000, { problems: 2 }), kept('ran', 3_000, { preparedDigest: 'sha256:x' })],
    [
      { id: 'newer', name: 'Newer on the server', draft: true, prepared: true, savedAt: '2026-12-01T00:00:00.000Z' },
      { id: 'server-only', name: 'Server only', draft: true, prepared: false, savedAt: new Date(4_000).toISOString() },
    ],
  );
  assert.deepEqual(rows.map(row => row.id), ['newer', 'server-only', 'ran', 'older']);
  assert.equal(rows[0].title, 'NEWER', 'the browser\'s copy names the row');
  assert.equal(rows[0].ready, true, 'the server says Run has prepared it');
  assert.equal(rows[1].kept, undefined);
  const now = 5_000 + 12 * 60_000;
  assert.equal(rowWords(rows[0], now), 'Ready to run · 2 problems · edited 12 minutes ago');
  assert.equal(rowWords(rows[3], 1_000 + 20_000), 'Draft · edited just now');
  assert.equal(rowWords({ id: 'x', title: 'X', editedAt: 0, ready: false, problems: 1 }), 'Draft · 1 problem');
});

test('Copy link works once Run has prepared the scenario, for an id short enough to link', () => {
  assert.equal(scenarioLink('https://paracosm.agentos.sh', 'harbour-evacuation'), 'https://paracosm.agentos.sh/sim/scenario/harbour-evacuation');
  assert.equal(linkOff('harbour-evacuation', null), 'A link works once Run has prepared this scenario.');
  assert.equal(linkOff('harbour-evacuation', 0), undefined);
  assert.equal(linkOff('é'.repeat(186), Date.now()), 'This id is too long to link: 1,116 bytes; 1,024 at most.');
  // A file's JSON may write half of a character pair (`"\\ud800"`), which no address carries: the key is off, and nothing fails.
  assert.equal(linkOff('harbour-\ud800', Date.now()), LINK_ID_UNWRITABLE);
  assert.equal(linkOff('harbour-\ud800', null), LINK_ID_UNWRITABLE);
  const at = new Date(2026, 11, 10, 16, 10).getTime();
  assert.equal(staleLinkLine(at), 'The link opens the version Run last prepared, from 4:10 PM. Press Run to bring it up to date.');
  assert.equal(staleLinkLine(0), 'The link opens the version Run last prepared. Press Run to bring it up to date.');
});
