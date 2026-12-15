/**
 * A compile on a model on this machine searches the web only when its
 * caller turns search on, whichever dashboard route compiles it.
 *
 * Every test sets a search key (SERPER_API_KEY), so a search would be sent,
 * and refuses and counts each one: the offline guard
 * (tests/runtime/helpers/offline-guard.ts) takes every connection but the
 * ones to the test's own server and the stub Ollama, and the provider wire
 * (tests/cli/helpers/provider-wire.ts) answers OpenAI and gives any other
 * host a 404. The compile is the real one: the stub model answers a brief's
 * extraction with search queries, which is what a compile then searches for.
 *
 * - The Quickstart brief (POST /api/quickstart/compile-from-seed with
 *   `ground: true`, as the Run tab posts it) on Ollama sends none, and
 *   reports its grounding step as skipped from its first answer on.
 * - POST /compile with a seed on Ollama sends none unless the request says
 *   `webSearch: true`.
 * - On OpenAI both search as before.
 * - On the hosted demo a compile that names Ollama runs on OpenAI and
 *   searches on the host's keys, so it counts toward the day's compiles and
 *   is refused from another site: the provider the compile runs on decides,
 *   never the one the request names.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { compileScenario } from '../../src/engine/compiler/index.js';
import type { CompileOptions } from '../../src/engine/compiler/types.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { loadCompilerFixture, isDraftRequest, isExtractionRequest } from '../engine/compiler/helpers/stub-model-compile.js';
import { installOfflineGuard } from '../runtime/helpers/offline-guard.js';
import type { StubRequest } from '../runtime/helpers/stub-openai-transport.js';
import { startStubOllama, type StubOllama } from '../runtime/helpers/stub-ollama-server.js';
import { newStepLog, stepReply } from '../runtime/helpers/stub-ollama-steps.js';
import { modelCalls, setHostKeys, withProviderWire, type WireCall } from './helpers/provider-wire.js';
import { waitFor, withVisitors } from './helpers/run-server.js';
import { templateScenario } from './helpers/scenario-template.js';
import type { Visitor } from './helpers/visitor.js';

/** The model the requests name, as Ollama tags it. */
const MODEL = 'qwen2.5:7b';

/** The brief each compile reads. */
const BRIEF = 'A research station on a frozen moon loses its supply ship and must ration power, air and food through the long night. '.repeat(3);

/** What the stub model says to search for. */
const QUERIES = ['ice moon station power rationing', 'closed loop life support'];

/** The one search host a Serper key reaches. */
const SERPER = 'google.serper.dev';

const SEARCH_KEYS = ['SERPER_API_KEY', 'TAVILY_API_KEY', 'FIRECRAWL_API_KEY', 'BRAVE_API_KEY', 'COHERE_API_KEY'] as const;

/** Sets the Serper key alone among the search keys; returns the function that puts the earlier values back. */
function setSearchKey(): () => void {
  const before = new Map(SEARCH_KEYS.map(name => [name, process.env[name]]));
  for (const name of SEARCH_KEYS) delete process.env[name];
  process.env.SERPER_API_KEY = 'serper-not-a-real-key-for-a-test';
  return () => {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}

/** The stub model: a draft, an extraction that asks for two searches, and every other compile step. */
function compileReply(request: StubRequest): string {
  if (isDraftRequest(request)) return JSON.stringify(loadCompilerFixture('draft-orchard-with-tables.json'));
  if (isExtractionRequest(request)) {
    return JSON.stringify({ ...(loadCompilerFixture('extraction-orchard.json') as object), searchQueries: QUERIES });
  }
  return stepReply(request, newStepLog());
}

/** A request to OpenAI, read as the stub model reads one. */
const asStubRequest = (call: WireCall): StubRequest => ({
  url: call.url, path: call.path, model: call.model ?? '', system: call.system, lastUser: call.lastUser, text: call.text, body: {},
});

interface Dashboard {
  visitor: Visitor;
  stub: StubOllama;
  /** The fields that put a request on the stub Ollama. */
  onOllama: { provider: 'ollama'; model: string; baseUrl: string };
  /** The host of every request sent to neither this machine nor a model provider: each one refused. */
  searched: () => string[];
  /** Every model call sent to a hosted provider. */
  hosted: () => WireCall[];
}

/** A dashboard on this computer with a search key and an OpenAI key in its environment, compiling for real on stub models. */
async function onDashboard(run: (dashboard: Dashboard) => Promise<void>): Promise<void> {
  const restoreKeys = setHostKeys({ OPENAI_API_KEY: 'sk-not-a-real-key-for-a-test' });
  const restoreSearch = setSearchKey();
  const stub = await startStubOllama({ models: [MODEL], reply: compileReply });
  try {
    await withVisitors(async server => {
      const guard = installOfflineGuard([Number(new URL(server.base).port), stub.port]);
      try {
        await withProviderWire(calls => run({
          visitor: server.cookied(),
          stub,
          onOllama: { provider: 'ollama', model: MODEL, baseUrl: stub.url },
          searched: () => [
            ...guard.blocked.map(target => target.replace(/:\d+$/, '')),
            ...calls.filter(call => call.provider === 'other').map(call => new URL(call.url).hostname),
          ],
          hosted: () => modelCalls(calls),
        }), call => compileReply(asStubRequest(call)));
      } finally {
        guard.restore();
      }
    }, {
      // The real compiler, with no disk cache: a brief read before is read again.
      compileScenario: (json, options) => compileScenario(json, { ...options, cache: false } as CompileOptions),
      extra: { getDigitalTwinWorld: async () => null },
    });
  } finally {
    await stub.close();
    restoreSearch();
    restoreKeys();
  }
}

interface BriefJob {
  status: string;
  error?: string;
  steps: Array<{ step: string; status: string }>;
  searches: Array<{ path: string; status: string; query?: string }>;
}

/** Compiles the brief as the Run tab does, and answers its finished job. */
async function compileBrief(visitor: Visitor, routing: Record<string, string> = {}): Promise<BriefJob> {
  const started = await visitor.post('/api/quickstart/compile-from-seed', {
    seedText: BRIEF, readBeforeLoad: true, ground: true, ...routing,
  });
  assert.equal(started.status, 202, await started.clone().text());
  const { jobId } = await started.json() as { jobId: string };
  return waitFor(async () => {
    const answer = await visitor.post('/api/quickstart/compile-from-seed/status', { jobId, readBeforeLoad: true });
    const job = await answer.json() as BriefJob;
    assert.notEqual(job.status, 'error', job.error);
    return job.status === 'done' ? job : null;
  }, 'the brief to compile', 60_000);
}

/** Compiles a scenario with the brief as its seed through POST /compile, to its end. */
async function compileSeeded(visitor: Visitor, id: string, body: Record<string, unknown> = {}): Promise<void> {
  const answer = await visitor.post('/compile', { scenario: templateScenario(id), seedText: BRIEF, ...body });
  assert.equal(answer.status, 200, await answer.clone().text());
  const stream = await answer.text();
  assert.match(stream, /^event: complete$/m, `the compile completed\n${stream.slice(-2000)}`);
}

test('a Quickstart brief on Ollama sends no search with a search key set, and reports its grounding step as skipped from the start', async () => {
  await onDashboard(async ({ visitor, stub, onOllama, searched, hosted }) => {
    const job = await compileBrief(visitor, onOllama);
    assert.ok(stub.seen.some(isExtractionRequest), 'the compile read the brief on Ollama and was given queries to search for');
    assert.deepEqual(searched(), [], 'no request left the machine');
    assert.deepEqual(hosted(), [], 'no model call went to a hosted provider');
    assert.deepEqual(job.searches.filter(search => search.query !== undefined), [], 'the job reports no search');
    assert.deepEqual(
      job.steps.filter(step => step.step === 'grounding').map(step => step.status),
      ['skipped'],
      'the grounding step is reported once, as skipped',
    );
    assert.equal(job.steps[0]?.step, 'grounding', 'it is the first step reported, so the progress list never promises a search');
  });
});

test('POST /compile with a seed on Ollama searches the web only when the request turns search on', async () => {
  await onDashboard(async ({ visitor, stub, onOllama, searched, hosted }) => {
    await compileSeeded(visitor, 'seeded-on-ollama', onOllama);
    assert.ok(stub.seen.some(isExtractionRequest), 'the compile read the seed on Ollama and was given queries to search for');
    assert.deepEqual(searched(), [], 'by default no request left the machine');

    await compileSeeded(visitor, 'seeded-on-ollama-off', { ...onOllama, webSearch: false });
    assert.deepEqual(searched(), [], 'turned off, none either');

    // Only `true` turns search on: any other value is refused before the compile starts.
    for (const webSearch of ['false', 'no', 1, {}]) {
      const refused = await visitor.post('/compile', { scenario: templateScenario('seeded-on-ollama-odd'), seedText: BRIEF, ...onOllama, webSearch });
      assert.equal(refused.status, 400, `webSearch ${JSON.stringify(webSearch)}`);
      assert.deepEqual(await refused.json(), { error: 'webSearch is true or false.' });
    }
    assert.deepEqual(searched(), [], 'and none of them searched');

    await compileSeeded(visitor, 'seeded-on-ollama-searched', { ...onOllama, webSearch: true });
    assert.deepEqual(searched(), QUERIES.map(() => SERPER), 'turned on, the compile sends each query');
    assert.deepEqual(hosted(), [], 'no model call went to a hosted provider');
  });
});

test('a Quickstart brief on OpenAI still searches for its seed and grounds the scenario', async () => {
  await onDashboard(async ({ visitor, stub, searched, hosted }) => {
    const job = await compileBrief(visitor);
    assert.ok(hosted().length > 0, 'the compile ran on OpenAI');
    assert.deepEqual(stub.seen, [], 'and not on Ollama');
    assert.deepEqual([...new Set(searched())], [SERPER]);
    const asked = job.searches.filter(search => search.query !== undefined);
    assert.deepEqual([...new Set(asked.map(search => search.path))].sort(), ['grounding', 'seed'], 'both the seed and the grounding step searched');
    assert.deepEqual(job.steps.filter(step => step.step === 'grounding').map(step => step.status), ['generating', 'done']);
  });
});

test('POST /compile with a seed on OpenAI still searches by default', async () => {
  await onDashboard(async ({ visitor, searched, hosted }) => {
    await compileSeeded(visitor, 'seeded-on-openai');
    assert.ok(hosted().length > 0, 'the compile ran on OpenAI');
    assert.deepEqual(searched(), QUERIES.map(() => SERPER));

    await compileSeeded(visitor, 'seeded-on-openai-off', { webSearch: false });
    assert.equal(searched().length, QUERIES.length, 'turned off, it sends none');
  });
});

test('on the hosted demo a seeded compile that names Ollama runs on OpenAI, searches and is counted', async () => {
  const captured: Array<Record<string, unknown>> = [];
  await withVisitors(async ({ cookied }) => {
    const visitor = cookied();
    const left = async () => (await visitor.json<{ compile: { remaining: number } }>('/rate-limit')).compile.remaining;
    const before = await left();
    const body = (id: string) => ({ scenario: templateScenario(id), seedText: BRIEF, apiKey: 'sk-visitor-not-real', provider: 'ollama' });
    const answer = await visitor.post('/compile', body('hosted-names-ollama'));
    assert.equal(answer.status, 200, await answer.clone().text());
    await answer.text();
    assert.deepEqual(captured.map(options => [options.provider, options.webSearch]), [['openai', true]]);
    assert.equal(await left(), before - 1, 'a compile that searches on the host keys counts toward the day');

    const elsewhere = await cookied({ Origin: 'https://elsewhere.example' }).post('/compile', body('hosted-cross-site'));
    assert.equal(elsewhere.status, 403, 'and a page on another site cannot start one');
    assert.equal(captured.length, 1);
  }, {
    maxSimsPerDay: 1,
    env: { PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: 'sk-host-not-real' },
    compileScenario: async (json, options) => {
      captured.push(options);
      return { ...marsScenario, id: String(json.id) };
    },
    extra: { getDigitalTwinWorld: async () => null },
  });
});
