/**
 * Which file a deleted run's record names that the server may remove
 * (removableRunFile): a run output file in the runs directory, never a
 * link, another kind of file, or a file reached through a folder that
 * leads out of the runs directory. A check the file system cannot make
 * throws, so the delete keeps the records; a file or folder not there is
 * nothing to remove.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removableRunFile } from '../../src/server/services/run-artifact-file.js';

test('a run file in the runs folder may go; a link, another file or a folder leading out may not', async () => {
  const base = mkdtempSync(join(tmpdir(), 'paracosm-remove-'));
  try {
    const runs = join(base, 'runs');
    const outside = join(base, 'outside');
    mkdirSync(join(runs, 'nested'), { recursive: true });
    mkdirSync(outside);
    writeFileSync(join(runs, 'v3-run.json'), '{}');
    writeFileSync(join(runs, 'nested', 'v3-nested.json'), '{}');
    writeFileSync(join(runs, 'notes.json'), '{}');
    writeFileSync(join(outside, 'v3-other.json'), '{}');
    symlinkSync(join(outside, 'v3-other.json'), join(runs, 'v3-link.json'));
    symlinkSync(outside, join(runs, 'away'));

    assert.equal(await removableRunFile(join(runs, 'v3-run.json'), runs), join(realpathSync(runs), 'v3-run.json'));
    assert.equal(await removableRunFile('nested/v3-nested.json', runs), join(realpathSync(runs), 'nested', 'v3-nested.json'));
    assert.equal(await removableRunFile(join(runs, 'notes.json'), runs), null, 'not a run file');
    assert.equal(await removableRunFile(join(runs, 'v3-link.json'), runs), null, 'a link');
    assert.equal(await removableRunFile(join(runs, 'away', 'v3-other.json'), runs), null, 'a folder that leads out');
    assert.equal(await removableRunFile(join(outside, 'v3-other.json'), runs), null, 'outside by its text');
    assert.equal(await removableRunFile(join(runs, 'v3-gone.json'), runs), null, 'not there');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('a run file in a folder the server cannot read throws its error; a folder not there is nothing to remove', async (t) => {
  if (process.platform === 'win32' || process.getuid?.() === 0) {
    t.skip('a folder with no permissions is read all the same here');
    return;
  }
  const base = mkdtempSync(join(tmpdir(), 'paracosm-remove-'));
  const runs = join(base, 'runs');
  const locked = join(runs, 'locked');
  try {
    mkdirSync(locked, { recursive: true });
    writeFileSync(join(locked, 'v3-locked.json'), '{}');
    chmodSync(locked, 0o000);
    await assert.rejects(removableRunFile(join(locked, 'v3-locked.json'), runs), { code: 'EACCES' });
    assert.equal(await removableRunFile(join(runs, 'gone', 'v3-gone.json'), runs), null, 'a folder not there');
  } finally {
    chmodSync(locked, 0o755);
    rmSync(base, { recursive: true, force: true });
  }
});
