/**
 * The stages a compiling brief lists. A compile that searches nothing (a
 * brief on a model on this computer, a server with no search key) says so in
 * place of the stage that names a search, from the first status that reports
 * it; one that searched keeps the stage's own words.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import type { CompileStatus } from './compile-poll.js';
import { compileStages } from './compile-stages.js';

/** A status with these steps, in order. */
const after = (...steps: Array<[step: string, status: string]>): CompileStatus => ({
  steps: steps.map(([step, status], index) => ({ sequence: index + 1, step, status })),
});
const labels = (status: CompileStatus) => compileStages(status).stages.map(stage => stage.label);

const SEARCHING = ['Draft the world', 'Ground it in sources', 'Write the departments and the events'];
const NOT_SEARCHING = ['Draft the world', 'No web search for this brief', 'Write the departments and the events'];

test('before the server reports a step, the three stages wait and none is current', () => {
  const { stages, current } = compileStages({});
  assert.deepEqual(stages.map(stage => stage.label), SEARCHING);
  assert.deepEqual(stages.map(stage => stage.state), [undefined, undefined, undefined]);
  assert.equal(current, -1);
});

test('a brief whose search is skipped at its start never names one, and counts on from the draft', () => {
  const status = after(['grounding', 'skipped'], ['draft', 'generating']);
  assert.deepEqual(labels(status), NOT_SEARCHING);
  assert.deepEqual(compileStages(status).stages.map(stage => stage.state), ['generating', 'skipped', undefined]);
  assert.equal(compileStages(status).current, 0);
});

test('a brief that is searched for keeps the stage\u2019s words, its grounding done or skipped after a search', () => {
  assert.deepEqual(labels(after(['draft', 'done'], ['grounding', 'generating'])), SEARCHING);
  assert.deepEqual(labels(after(['draft', 'done'], ['grounding', 'done'])), SEARCHING);
  const seedSearched: CompileStatus = {
    ...after(['draft', 'done'], ['grounding', 'skipped']),
    searches: [{ sequence: 9, status: 'done', query: 'orchard frost' }],
  };
  assert.deepEqual(labels(seedSearched), SEARCHING);
  // A search the server reports as skipped names no query, and is no search.
  assert.deepEqual(labels({ ...after(['grounding', 'skipped']), searches: [{ sequence: 9, status: 'skipped' }] }), NOT_SEARCHING);
});
