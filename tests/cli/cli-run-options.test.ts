import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCliRunOptions } from '../../src/cli/cli-run-options.js';

test('parseCliRunOptions preserves backward-compatible positional turns and new flags', () => {
  const options = parseCliRunOptions([
    '5',
    '--live',
    '--seed', '123',
    '--start-time', '2044',
    '--provider', 'anthropic',
    '--commander-model', 'claude-sonnet-5-5',
    '--department-model', 'claude-haiku-5-5',
    '--judge-model', 'claude-sonnet-5-5',
  ]);

  assert.equal(options.maxTurns, 5);
  assert.equal(options.liveSearch, true);
  assert.equal(options.seed, 123);
  assert.equal(options.startTime, 2044);
  assert.equal(options.provider, 'anthropic');
  assert.equal(options.models?.commander, 'claude-sonnet-5-5');
  assert.equal(options.models?.departments, 'claude-haiku-5-5');
  assert.equal(options.models?.judge, 'claude-sonnet-5-5');
});

test('parseCliRunOptions defaults cleanly when optional flags are omitted', () => {
  const options = parseCliRunOptions([]);

  assert.equal(options.maxTurns, undefined);
  assert.equal(options.liveSearch, false);
  assert.equal(options.provider, undefined);
});
