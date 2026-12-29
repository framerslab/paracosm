/**
 * What a run records of a forge, from AgentOS's engine to the forged tool
 * view: the code, each test with what it gave, and the judge's words.
 *
 * Each forge here runs on paracosm's own engine, wrapped as a department is
 * handed it, with the judge answered by the stub transport
 * (tests/runtime/helpers/stub-openai-transport.ts). The trace goes through
 * the run's budget as the orchestrator sends it, then through JSON as the
 * stream does, and the dashboard's reader reads it, so a change of AgentOS's
 * shape fails here and not on the page.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmergentEngine, wrapForgeTool, type CapturedForge } from '../../src/runtime/orchestrator/emergent-setup.js';
import { MAX_RUN_TRACE_BYTES, MAX_STREAM_TRACE_BYTES, forgeTraceBudget, runForgeTrace, traceShareOf } from '../../src/runtime/orchestrator/forge-trace.js';
import { buildResultsPayloadFromEventBuffer } from '../../src/server/server-app.js';
import { artifactOnStream } from '../../src/server/services/run-record.js';
import { StreamEventSchema } from '../../src/engine/schema/index.js';
import { readForgeTrace, traceGlyph, testsInOrder, type ForgeTraceView } from '../../src/dashboard/src/components/forge/forgeTrace.js';
import { withStubOpenAi } from './helpers/stub-openai-transport.js';

const SESSION = 'sess-of-this-server';

const judged = (approved: boolean, more: Record<string, unknown> = {}) => JSON.stringify({
  safety: { passed: true, concerns: [] },
  correctness: { passed: approved, failedTests: approved ? [] : [2] },
  determinism: { likely: true, reasoning: 'It reads its input alone.' },
  bounded: { likely: true, reasoning: 'It has no loop.' },
  confidence: approved ? 0.92 : 0.4,
  approved,
  reasoning: approved ? 'Both fields come back on every test.' : 'The second test throws.',
  ...more,
});

const SCORE_CODE = 'function execute(input) {\n  const score = input.a * 10 + input.b.valueOf();\n  return { score };\n}';

/** Two tests both answer right: AgentOS refuses a request with fewer. */
const TWO_RIGHT = [{ input: { a: 1, b: 1 }, expectedOutput: { score: 11 } }, { input: { a: 2, b: 0 }, expectedOutput: { score: 20 } }];

const request = (code: string, testCases: unknown[], more: Record<string, unknown> = {}) => ({
  name: 'site_score',
  description: 'Scores a site.',
  justification: 'No tool here weighs the two readings.',
  inputSchema: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } }, required: ['a'], additionalProperties: false },
  outputSchema: { type: 'object', properties: { score: { type: 'number' } }, required: ['score'], additionalProperties: false },
  implementation: { mode: 'sandbox', code, allowlist: [] },
  testCases,
  ...more,
});

/** Forges once and answers what the department's capture holds. */
async function forgeOnce(asked: Record<string, unknown>, judge: string): Promise<CapturedForge> {
  const captured: CapturedForge[] = [];
  await withStubOpenAi(() => judge, async () => {
    const { forgeTool } = createEmergentEngine(new Map(), 'openai', 'gpt-4o', {}, undefined, undefined, undefined, 'placeholder-key-for-a-test');
    const tool = wrapForgeTool(forgeTool, `${SESSION}-medical`, SESSION, 'medical', (record) => captured.push(record), {
      author: { provider: 'openai', model: 'the-department-model' },
    });
    await tool.execute(asked, {} as never);
  });
  assert.equal(captured.length, 1, 'one forge is captured');
  return captured[0];
}

/** The forge's trace as the page reads it off the stream. */
function onThePage(record: CapturedForge): ForgeTraceView {
  const sent = JSON.parse(JSON.stringify(forgeTraceBudget()(record.trace))) as { trace: unknown };
  const read = readForgeTrace(sent.trace);
  assert.ok(read, 'the page reads the trace');
  return read;
}

test('an approved forge keeps its code, its tests with their answers, and the judge\'s words', async () => {
  const record = await forgeOnce(request(SCORE_CODE, [
    { input: { a: 3, b: 4 }, expectedOutput: { score: 34 } },
    { input: { a: 1, b: 2 }, expectedOutput: { score: 99 } },
    { input: { a: 2, b: 0 } },
  ]), judged(true));
  assert.equal(record.approved, true, `the forge is approved (read ${JSON.stringify(record.errorReason ?? null)})`);
  const trace = onThePage(record);

  assert.equal(trace.outcome, 'approved');
  assert.equal(trace.stage, 'approved');
  assert.equal(traceGlyph(trace), 'passed');
  assert.equal(trace.code?.text, SCORE_CODE, 'the code is the code that ran');
  assert.deepEqual(trace.runner, { name: 'paracosm-quickjs-wasm', isolates: true });
  assert.deepEqual(trace.granted, []);
  assert.equal(trace.author, 'the-department-model');
  assert.equal(trace.justification?.text, 'No tool here weighs the two readings.');

  assert.deepEqual(trace.tests.map((one) => one.result), ['matched', 'different', 'ran']);
  const different = trace.tests[1];
  assert.deepEqual(different.input?.lines.map((line) => `${line.key}: ${line.text}`), ['a: 1', 'b: 2']);
  assert.deepEqual(different.expected?.lines, [{ key: 'score', text: '99', differs: false }]);
  assert.deepEqual(different.got?.lines, [{ key: 'score', text: '12', differs: true }]);
  assert.equal(trace.tests[2].expected, null, 'a test the agent gave no answer for says so');

  assert.equal(trace.judge?.reasoning?.text, 'Both fields come back on every test.');
  assert.equal(trace.judge?.confidence, 0.92);
  assert.equal(trace.judge?.model, 'gpt-4o');
  assert.deepEqual(trace.judge?.checks?.map((check) => [check.id, check.passed]), [
    ['safe', true], ['correct', true], ['repeatable', true], ['finishes', true],
  ]);
});

test('a rejected forge keeps the test that threw and what the judge held against it', async () => {
  const trace = onThePage(await forgeOnce(request(SCORE_CODE, [
    { input: { a: 3, b: 4 }, expectedOutput: { score: 34 } },
    { input: { a: 3 }, expectedOutput: { score: 30 } },
  ]), judged(false)));
  assert.equal(trace.outcome, 'rejected');
  assert.equal(trace.station, 'judge');
  assert.equal(traceGlyph(trace), 'rejected');
  const [first] = testsInOrder(trace.tests);
  assert.equal(first.n, 2, 'the test that threw comes first');
  assert.equal(first.result, 'threw');
  assert.match(first.error ?? '', /\S/, 'its message is kept');
  assert.equal(trace.judge?.confidence, 0.4, "the judge's own confidence, on a rejection too");
  assert.deepEqual(trace.judge?.checks?.find((check) => check.id === 'correct')?.words, ['Tests the judge marked failed: 2 (its own numbering)']);
});

test('a judge whose reply cannot be read is told apart from a judge\'s no', async () => {
  const trace = onThePage(await forgeOnce(request(SCORE_CODE, TWO_RIGHT), 'I would rather not say.'));
  assert.equal(trace.judge?.error, 'reply_unparsable');
  assert.equal(traceGlyph(trace), 'notJudged');
  assert.equal(trace.judge?.reasoning, null);
});

test('a request refused before the engine keeps the code and the tests as they arrived', async () => {
  const trace = onThePage(await forgeOnce(request(SCORE_CODE, TWO_RIGHT.slice(0, 1)), judged(true)));
  assert.deepEqual([trace.outcome, trace.stage, trace.station], ['refused', 'shape_check', 'request']);
  assert.equal(trace.code?.text, SCORE_CODE);
  assert.deepEqual(trace.tests.map((one) => one.result), ['notRun']);
});

test('code this server refuses is kept with the reason, at Code, with no test run', async () => {
  const trace = onThePage(await forgeOnce(
    request('async function execute(input) { return { score: 1 }; }', TWO_RIGHT), judged(true)));
  assert.equal(trace.outcome, 'refused');
  assert.equal(trace.station, 'code');
  assert.match(trace.reason?.text ?? '', /synchronous/);
  assert.match(trace.code?.text ?? '', /async function/);
  assert.deepEqual(trace.tests.map((one) => one.result), ['notRun', 'notRun']);
});

test('the run\'s copy names no agent, session, correlation or tool id of this server', async () => {
  const record = await forgeOnce(request(SCORE_CODE, TWO_RIGHT), judged(true));
  assert.ok(record.trace, 'the capture holds the trace');
  assert.equal(JSON.stringify(record.trace).includes(SESSION), true, "AgentOS's own trace names the session");
  const sent = JSON.stringify(runForgeTrace(record.trace));
  assert.equal(sent.includes(SESSION), false, "the run's copy does not");
  for (const id of ['agentId', 'sessionId', 'correlationId', 'toolId']) {
    assert.equal(id in runForgeTrace(record.trace), false, `it holds no ${id}`);
  }
});

test('a trace past its size, or past the run\'s, is left out with its size, and the next one is still tried', async () => {
  const { trace } = await forgeOnce(request(SCORE_CODE, TWO_RIGHT), judged(true));
  assert.ok(trace);
  const bytes = Buffer.byteLength(JSON.stringify(runForgeTrace(trace)));
  const tooLarge = forgeTraceBudget({ traceBytes: bytes - 1 })(trace);
  assert.deepEqual([tooLarge.trace, tooLarge.traceBytes, tooLarge.forgeOutcome, tooLarge.stage], [null, bytes, 'approved', 'approved']);

  const run = forgeTraceBudget({ runBytes: bytes * 2 });
  assert.ok(run(trace).trace, 'the first fits');
  assert.ok(run({ ...trace, justification: 'x'.repeat(bytes) }).trace === null, 'one that does not fit is left out');
  assert.ok(run(trace).trace, 'and the next that fits is kept');
  assert.equal(run(trace).trace, null, 'the run is full');
  assert.deepEqual(run(undefined), {}, 'a forge with no trace adds no field');
});

test('the leaders of a large run share its traces, and none takes more than a leader of a small one', () => {
  assert.deepEqual([1, 2, 32].map(traceShareOf), [MAX_RUN_TRACE_BYTES, MAX_RUN_TRACE_BYTES, MAX_RUN_TRACE_BYTES]);
  for (const leaders of [33, 100, 300]) assert.ok(traceShareOf(leaders) * leaders <= MAX_STREAM_TRACE_BYTES, `${leaders} leaders`);
  assert.ok(traceShareOf(300) > 50_000, 'and each of 300 still keeps its ordinary forges');
});

test('a forge_attempt event with its trace fits the stream\'s schema, and the results summary leaves the trace out', async () => {
  const record = await forgeOnce(request(SCORE_CODE, TWO_RIGHT), judged(true));
  const event = JSON.parse(JSON.stringify({
    type: 'forge_attempt', leader: 'Aria Chen', turn: 1, time: 2035,
    data: {
      eventIndex: 0, department: 'medical', name: record.name, description: record.description, mode: record.mode,
      approved: record.approved, confidence: record.confidence, inputFields: ['a', 'b'], outputFields: ['score'],
      timestamp: record.timestamp, ...forgeTraceBudget()(record.trace),
    },
  }));
  const parsed = StreamEventSchema.safeParse(event);
  assert.ok(parsed.success, JSON.stringify(parsed.error?.issues));

  // The run's result frame holds its artifact, whose forges are on the stream already.
  const artifact = artifactOnStream({
    scenarioExtensions: { outputPath: '/srv/runs/a.json', paracosmInternal: { forgeAttempts: [{ name: record.name, ...forgeTraceBudget()(record.trace) }] } },
  } as never);
  assert.deepEqual((artifact.scenarioExtensions as { paracosmInternal: unknown }).paracosmInternal, {
    forgeAttempts: [{ name: 'site_score', forgeId: record.trace?.forgeId, forgeOutcome: 'approved', stage: 'approved' }],
  });
  const summary = buildResultsPayloadFromEventBuffer([
    `event: status\ndata: ${JSON.stringify({ phase: 'parallel', actors: [{ name: 'Aria Chen', archetype: 'The Visionary' }] })}\n\n`,
    `event: sim\ndata: ${JSON.stringify(event)}\n\n`,
    `event: result\ndata: ${JSON.stringify({ leader: 'the-visionary', artifact })}\n\n`,
  ]);
  const text = JSON.stringify(summary);
  assert.ok(text.includes('site_score'), 'the summary lists the forge');
  assert.equal(text.includes('valueOf'), false, 'and none of its code');
  assert.equal(text.includes('Both fields come back'), false, "nor the judge's words");
});
