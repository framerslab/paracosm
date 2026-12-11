/**
 * A compile stops at the part in hand when its signal fires: no further
 * part is written, and the compile rejects with CompileStoppedError. The
 * parts are written side by side, so a stop during the work finds a model
 * call out for each: none of their answers is kept or cached, and no seed
 * is read after it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CompileStoppedError, compileScenario } from '../../../src/engine/compiler/index.js';

const template = () => JSON.parse(readFileSync(new URL('../../../src/engine/schema/template.json', import.meta.url), 'utf-8')) as Record<string, unknown>;

test('a compile whose signal has fired writes no part', async () => {
  const stop = new AbortController();
  stop.abort();
  let calls = 0;
  await assert.rejects(
    compileScenario(template(), { cache: false, signal: stop.signal, generateText: async () => { calls += 1; return 'not a hook'; } }),
    CompileStoppedError,
  );
  assert.equal(calls, 0, 'no model was called');
});

test('a compile with no signal, or one that never fires, prepares as before', async () => {
  const stop = new AbortController();
  const pkg = await compileScenario(template(), { cache: false, signal: stop.signal, generateText: async () => 'not a hook' });
  assert.equal(pkg.id, 'my-scenario');
  assert.equal(typeof pkg.hooks, 'object');
});

/** Every file under `dir`, by its path from it. */
function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true }).filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name));
}

test('a compile stopped while its parts are written keeps and caches none of their answers, and reads no seed', async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'paracosm-compile-stop-'));
  try {
    const stop = new AbortController();
    let calls = 0;
    let seedRead = false;
    await assert.rejects(
      compileScenario(template(), {
        cache: true,
        cacheDir,
        signal: stop.signal,
        seedText: 'A harbour town of 4,000 people.',
        webSearch: false,
        // The stop arrives once every part has a model call out, while the answers are on their way.
        generateText: async () => {
          calls += 1;
          await new Promise(resolve => setTimeout(resolve, 20));
          stop.abort();
          return 'not a hook';
        },
        onProgress: (hook) => {
          if (hook.startsWith('seed')) seedRead = true;
        },
      }),
      CompileStoppedError,
    );
    assert.ok(calls > 0, 'the parts were at work when the stop arrived');
    assert.equal(seedRead, false, 'no seed is read after the stop');
    assert.deepEqual(filesUnder(cacheDir), [], 'nothing a stopped compile wrote is cached');
  } finally {
    rmSync(cacheDir, { recursive: true, force: true });
  }
});
