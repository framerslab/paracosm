/**
 * A compile stops at the part in hand when its signal fires: no further
 * part is written, and the compile rejects with CompileStoppedError.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
