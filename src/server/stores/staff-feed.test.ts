/**
 * The staff channel's record (staff-feed.ts): a record that could not be
 * opened once opens on a later call, so one failed start does not keep the
 * feed off until the server restarts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStaffFeedStore, staffFeedMarker } from './staff-feed.js';

test('a record whose folder could not be made opens once it can', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'paracosm-staff-feed-'));
  // A file where the record's folder goes: the folder cannot be made.
  const blocker = join(dir, 'data');
  writeFileSync(blocker, 'not a folder');
  const store = openStaffFeedStore({ dbPath: join(blocker, 'staff-feed.db') });
  try {
    await assert.rejects(store.lastMessageAt('posts'));
    rmSync(blocker);
    assert.equal(await store.lastMessageAt('posts'), null, 'the next call opens the record');
    await store.markTold([staffFeedMarker('posts')], '2026-12-20T12:00:00.000Z');
    assert.equal(await store.lastMessageAt('posts'), '2026-12-20T12:00:00.000Z');
  } finally {
    await store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
