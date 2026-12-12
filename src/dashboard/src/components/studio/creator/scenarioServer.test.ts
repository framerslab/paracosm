/** What the browser records of a visitor's own scenario it reads from the server. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUNDED_ELSEWHERE } from './grounding.js';
import { keptFromServer } from './scenarioServer.js';

const digest = `sha256:${'a'.repeat(64)}`;
const base = { id: 'harbour-evacuation', title: 'Harbour Evacuation', text: '{}', digest, now: 5_000 };
const row = { id: base.id, name: base.title, draft: false, prepared: true, preparedAt: '1970-01-01T00:00:02.000Z' };

test('a Studio preparation with no draft is prepared and not saved', () => {
  const kept = keptFromServer({ ...base, kind: 'studio', row });
  assert.equal(kept.saved, undefined);
  assert.deepEqual([kept.preparedDigest, kept.preparedAt, kept.preparedId, kept.editedAt], [digest, 2_000, base.id, 2_000]);
});

test('a preparation that read a brief or a link elsewhere says so, so this browser\'s empty fields do not match it', () => {
  assert.equal(keptFromServer({ ...base, kind: 'studio', row }).preparedGround, undefined);
  assert.equal(keptFromServer({ ...base, kind: 'studio', row: { ...row, grounded: true } }).preparedGround, GROUNDED_ELSEWHERE);
});

test('a draft is saved, at the time the server says it was', () => {
  const kept = keptFromServer({ ...base, kind: 'draft', row: { ...row, draft: true, savedAt: '1970-01-01T00:00:03.000Z' } });
  assert.deepEqual(kept.saved, { text: '{}', at: 3_000 });
  assert.equal(kept.preparedDigest, undefined);
  assert.equal(keptFromServer({ ...base, kind: 'draft' }).saved?.at, 5_000, 'with no time read, now');
});
