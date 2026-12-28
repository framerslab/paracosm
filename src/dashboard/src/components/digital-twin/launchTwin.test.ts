/**
 * The start of a digital twin, for Start on the Digital twin tab and for a
 * baseline alike: one request a start, told to the page before it goes out,
 * and what the band says above Start when no run comes of it.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { RunArtifact } from '../../../../engine/schema/index.js';
import type { TwinLaunch } from '../quickstart/first-screen/effectiveLaunch.js';
import { launchTwin, twinFailure, type TwinPage, type TwinRunToStart } from './launchTwin.js';

const RESET = Date.UTC(2026, 11, 29);
const artifact = { metadata: { runId: 'twin-1' }, subject: { id: 's', name: 'Maria Chen' } } as unknown as RunArtifact;
const run: TwinRunToStart = {
  request: { subject: { id: 's', name: 'Maria Chen' }, baselineOf: 'saved-1', options: { maxTurns: 2, seed: 11, costPreset: 'economy' } },
  watch: { subject: { id: 's', name: 'Maria Chen' }, intervention: { id: '', name: 'No change', description: '' } },
};
const hosted = () => ({ adminConfig: { status: 'ready' as const, hostedDemo: true } });

/** A page's window as the launch reads it: no saved key, no choice in Settings, on this computer. */
function pageWindow(): EventTarget {
  const store = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  return Object.assign(new EventTarget(), {
    isSecureContext: true, location: { protocol: 'http:', hostname: 'localhost' }, sessionStorage: store, localStorage: store,
  });
}
const globals = globalThis as { window?: unknown; fetch: typeof fetch };
const [windowBefore, fetchBefore] = [globals.window, globals.fetch];
before(() => { globals.window = pageWindow(); });
after(() => {
  if (windowBefore === undefined) delete globals.window; else globals.window = windowBefore;
  globals.fetch = fetchBefore;
});

/** A page that notes what it is told, in order; `error` is its answer to a failure, and `lost` what a run it follows after a lost answer came to. */
function page(answers: { error?: boolean; lost?: string | null } = {}) {
  const told: string[] = [];
  const launches: TwinLaunch[] = [];
  const handlers: TwinPage = {
    onRunStart: ({ runKey }) => { told.push(`start ${runKey}`); },
    onLaunch: (launch) => { told.push(`launch ${launch.runKey}`); launches.push(launch); },
    onResult: (_artifact, runKey, acknowledged) => { told.push(`result ${runKey} ${acknowledged}`); },
    onError: (message, runKey, refused) => { told.push(`error ${runKey} ${refused ? 'refused' : 'failed'}: ${message}`); return answers.error; },
    onAnswerLost: (runKey) => { told.push(`lost ${runKey}`); return answers.lost === undefined ? null : Promise.resolve(answers.lost); },
  };
  return { told, launches, handlers };
}

/** Answers each request with `answer` and keeps what it was sent. */
function serverAnswers(answer: () => Promise<Response>): Array<{ url: string; body: Record<string, unknown> }> {
  const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
  globals.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    return answer();
  }) as typeof fetch;
  return sent;
}
const json = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

test('one start posts one run, under a key and a token of its own the page was told first', async () => {
  const sent = serverAnswers(json(200, { artifact, durationMs: 1, runKey: 'named-by-the-server' }));
  const { told, launches, handlers } = page();
  assert.equal(await launchTwin(run, handlers, hosted), null);
  assert.equal(sent.length, 1);
  const { runKey, runToken, ...asked } = sent[0].body;
  assert.equal(sent[0].url, '/api/quickstart/simulate-intervention');
  assert.deepEqual(asked, run.request, 'the request is the run\'s own, with nothing added for a visitor who holds no key');
  assert.match(String(runToken), /^\S{16,}$/);
  assert.deepEqual(told, [`start ${runKey}`, `launch ${runKey}`, `result ${runKey} named-by-the-server`]);
  assert.deepEqual(launches, [{ runKey, payer: 'host' }]);

  // Another start is another run.
  await launchTwin(run, handlers, hosted);
  assert.notEqual(sent[1].body.runKey, runKey);
});

test('a start with no run comes back as the sentence for above Start, and the page is told whether the server refused it', async () => {
  const cases: Array<[() => Promise<Response>, string, 'refused' | 'failed']> = [
    [json(503, { error: 'The server is running 3 runs, its most.', runsInFlight: 3, maxRuns: 3 }), 'Every run slot on the server is in use. Press Start again in a minute.', 'refused'],
    [json(404, { error: "Scenario 'my-clinic' not found." }), "Scenario 'my-clinic' not found.", 'refused'],
    [json(200, { error: 'The run did not open. Try again.' }), 'The run did not open. Try again.', 'refused'],
    [async () => new Response('Server error', { status: 500 }), 'The run did not start. Press Start again.', 'refused'],
    // Neither of these was refused: one got no answer, and the server had opened the other.
    [async () => { throw new TypeError('Failed to fetch'); }, 'Could not reach the server. Check your connection and press Start again.', 'failed'],
    [json(500, { error: 'Intervention run failed: the engine stopped' }), 'Intervention run failed: the engine stopped', 'failed'],
    [json(500, { error: 'The run with no change failed: the engine stopped' }), 'The run with no change failed: the engine stopped', 'failed'],
  ];
  for (const [answer, words, how] of cases) {
    serverAnswers(answer);
    const { told, handlers } = page();
    assert.equal((await launchTwin(run, handlers, hosted))?.words, words);
    assert.match(String(told.at(-1)), new RegExp(`^error \\S+ ${how}: `), words);
    assert.ok(told.at(-1)?.endsWith(words), told.join(' | '));
  }
});

test('a second baseline of one first run is refused with the one there is: saved, by its id, or under way', async () => {
  for (const [answer, baseline] of [
    [json(409, { error: 'It is saved already.', code: 'baseline_exists', savedId: 'saved-2' }), { savedId: 'saved-2' }],
    [json(409, { error: 'It is under way already.', code: 'baseline_running', runKey: 'run-2' }), { savedId: null }],
    [json(409, { error: 'It played on other models.', code: 'baseline_unlike', differs: 'provider' }), undefined],
  ] as const) {
    serverAnswers(answer);
    const { told, handlers } = page();
    assert.deepEqual((await launchTwin(run, handlers, hosted))?.baseline, baseline);
    assert.match(String(told.at(-1)), /^error \S+ refused: /);
  }
});

test('the failure of a run the page has left says nothing, and a lost answer of one it follows is no failure', async () => {
  serverAnswers(json(500, { error: 'Intervention run failed: the engine stopped' }));
  assert.equal(await launchTwin(run, page({ error: false }).handlers, hosted), null);
  serverAnswers(async () => { throw new TypeError('network changed'); });
  const followed = page({ lost: null });
  assert.equal(await launchTwin(run, followed.handlers, hosted), null);
  assert.equal(followed.told.some(line => line.startsWith('error ')), false, followed.told.join(' | '));
  // One that failed on its stream says so above Start: the page has told the visitor already.
  const failedThere = page({ lost: 'Intervention run failed: the engine stopped' });
  assert.equal((await launchTwin(run, failedThere.handlers, hosted))?.words, 'Intervention run failed: the engine stopped');
  assert.equal(failedThere.told.some(line => line.startsWith('error ')), false, failedThere.told.join(' | '));
});

test('at the day\'s limit a free twin is told when the runs come back, and no failure of one asks for a key', () => {
  const limit = twinFailure({ status: 429, body: { error: 'To start a run now, add your own API key in Settings.', remaining: 0, resetAt: RESET, scope: 'demo' } }, 'host', true);
  assert.deepEqual([limit.kind, limit.resetAt, limit.scope], ['limit', RESET, 'demo']);
  assert.match(limit.words, /^The demo’s free runs for today are used up\. They return at /);
  const noHostKey = twinFailure({ status: 503, body: { error: 'This demo runs on OpenAI and has no OpenAI key. Add your own OpenAI or Anthropic key in Settings to run.' } }, 'host', true);
  assert.equal(noHostKey.words, 'The server is busy. Press Start again in a moment.');
  for (const { words } of [limit, noHostKey]) assert.doesNotMatch(words, /key/i);

  // On a server of one's own the server's sentence says what to do.
  const stopped = twinFailure({ status: 503, body: { error: 'Ollama is not running. Start it, then try again.' } }, 'server', true);
  assert.equal(stopped.words, 'Ollama is not running. Start it, then try again.');
  assert.equal(twinFailure({ status: 401 }, 'own', true).kind, 'key_refused');
  assert.equal(twinFailure({ networkError: true }, 'host', false).kind, 'offline');
  const failedThere = twinFailure({ status: 500, body: { error: 'Intervention run failed: the engine stopped' } }, 'host', false);
  assert.equal(failedThere.words, 'Intervention run failed: the engine stopped', 'an answer that came is said, also on a page that is offline since');
});
