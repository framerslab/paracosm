/** How the page reads a trace that is cut, partial or no trace at all. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { lastStation, readForgeTrace } from './forgeTrace';
import { codeLine, keptOf, stageSentence, testsSentence, traceOutcomeSentence } from './forgeWords';

const ran = (output: unknown, expectedOutput: unknown) => ({ index: 0, input: {}, expectedOutput, ran: true, result: { success: true, output } });
const readTests = (...tests: unknown[]) => readForgeTrace({ outcome: 'approved', stage: 'approved', tests })!.tests;

test('a value that is no trace reads as none', () => {
  for (const raw of [undefined, null, 'trace', [], {}, { outcome: 'approved' }, { outcome: 'won', stage: 'approved' }]) {
    assert.equal(readForgeTrace(raw), null, JSON.stringify(raw) ?? 'undefined');
  }
  const bare = readForgeTrace({ outcome: 'failed', stage: 'thrown' })!;
  assert.deepEqual([bare.code, bare.steps, bare.tests, bare.judge, bare.runner, bare.station], [null, null, [], null, null, null]);
  assert.equal(lastStation(bare), 'request');
});

test('an answer matches when every field the agent expected came back, whatever else did', () => {
  const [exact, more, rounding, wrong, missing, list] = readTests(
    ran({ a: 1 }, { a: 1 }),
    ran({ a: 1, b: 2 }, { a: 1 }),
    ran({ a: 0.1 + 0.2 }, { a: 0.3 }),
    ran({ a: 1, b: 2 }, { a: 1, b: 3 }),
    ran({ b: 2 }, { a: 1 }),
    ran({ a: [1, 2] }, { a: [1] }),
  );
  assert.deepEqual([exact, more, rounding].map((one) => one.result), ['matched', 'matched', 'matched']);
  assert.deepEqual([wrong, missing, list].map((one) => one.result), ['different', 'different', 'different']);
  assert.deepEqual(wrong.got?.lines.filter((line) => line.differs).map((line) => line.key), ['b'], 'only the field that differs is marked');
});

test('a test with no expected answer, or one cut at its cap, only says that it ran', () => {
  const cut = { $trace: 'cut', bytes: 9_000, head: '{"a":' };
  const [none, empty, long] = readTests(ran({ a: 1 }, undefined), ran({ a: 1 }, {}), ran(cut, { a: 1 }));
  assert.deepEqual([none.result, empty.result, long.result], ['ran', 'ran', 'ran']);
  assert.equal(empty.expected, null);
  assert.equal(keptOf(long.got!.cut!), 'The first 5 of about 9,000 characters were kept.');
  assert.equal(keptOf({ kept: 5, total: null }), 'The first 5 characters were kept.');
});

test('a value JSON cannot write is named by its kind, and an empty object is itself', () => {
  const [odd] = readTests(ran({ f: { $trace: 'unserializable', kind: 'function' }, n: null, e: {} }, undefined));
  assert.deepEqual(odd.got?.lines.map((line) => line.text), ['(function)', 'null', '{}']);
});

test('how the tests went is said in one sentence', () => {
  const [match, other, thrown] = readTests(ran(1, 1), ran(1, 2), { index: 2, input: {}, ran: true, result: { success: false, error: 'no' } });
  const [idle] = readTests({ index: 0, input: {}, ran: false });
  const [only] = readTests(ran(1, undefined));
  assert.equal(testsSentence([match, match]), '2 of 2 tests gave the answer the agent expected.');
  assert.equal(testsSentence([match, other]), '1 of 2 tests gave the answer the agent expected.');
  assert.equal(testsSentence([match, other, thrown]), '1 of 3 tests ended with an error.');
  assert.equal(testsSentence([match]), 'The test gave the answer the agent expected.');
  assert.equal(testsSentence([other]), 'The test ran and gave another answer than the agent expected.');
  assert.equal(testsSentence([idle, idle]), 'No test ran.');
  assert.equal(testsSentence([only, match]), '2 of 2 tests ran.');
  assert.equal(testsSentence([]), 'The request held no tests.');
});

test('every outcome has its sentence, and a stage the page does not know is named by its code', () => {
  const said = (outcome: string, stage: string, more: Record<string, unknown> = {}) =>
    traceOutcomeSentence(readForgeTrace({ outcome, stage, ...more })!);
  assert.equal(said('approved', 'approved'), 'Passed. The judge approved it.');
  assert.equal(said('rejected', 'judge_rejected'), 'Rejected by the judge.');
  assert.equal(said('rejected', 'judge_rejected', { judgeDetail: { judgeError: 'llm_call_failed' } }), "Not judged. The judge's call failed, so the tool was not used.");
  assert.equal(said('refused', 'code_validation'), 'Refused. The code failed its check before it ran.');
  assert.equal(said('failed', 'thrown'), 'Failed. An error stopped the forge.');
  assert.equal(stageSentence('a_new_stage'), 'It stopped at a step this page does not know: a_new_stage.');
  assert.equal(codeLine(1, null), '1 line');
  assert.equal(codeLine(24, { name: 'paracosm-quickjs-wasm', isolates: true }), '24 lines, ran isolated in QuickJS');
});
