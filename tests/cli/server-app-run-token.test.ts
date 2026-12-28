/**
 * A tab keeps the run it started, whichever visitor id its browser holds
 * afterwards.
 *
 * A browser that opens the dashboard in two tabs before it holds a
 * `paracosm_visitor` cookie is given an id by each tab's `GET /sim` and keeps
 * the one whose answer came last. A run the first tab started before then is
 * the first id's, and the tab's next stream carries the second: the run was
 * gone from the tab that started it. A Digital Twin started from that tab
 * opened under the second id while the tab's open stream was the first id's,
 * so its progress showed nothing until the run was over.
 *
 * So every run a page starts has a token. `/setup` answers it beside the
 * run's key. A page that starts a Digital Twin makes one and names it in its
 * request, as it does the run's key, since that answer comes only once the
 * run is over. A request that carries it, in the `X-Paracosm-Run-Token`
 * header as `<run key>.<token>`, reaches that run: its stream, its Stop and
 * Clear, its chat and the keys it runs on; and the tab's next launch takes
 * its place. The key alone reaches none of them, nor does a token sent by a
 * page on another site; a token is no allowance; and it ends with its run.
 *
 * Every test goes through createMarsServer over HTTP with stub runners and a
 * stub engine, so no model is called.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request, type IncomingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'node:util';
import { clearPool, getPoolStats } from '../../src/runtime/agents/chat-agents.js';
import type { NormalizedSimulationConfig } from '../../src/cli/sim-config.js';
import type { BroadcastFn } from '../../src/cli/pair-runner.js';
import type { RunArtifact } from '../../src/engine/schema/index.js';
import { openSessionStore } from '../../src/server/stores/session.js';
import { createSqliteRunHistoryStore } from '../../src/server/stores/sqlite-run-history.js';
import { withProviderWire } from './helpers/provider-wire.js';
import {
  VISITOR_COOKIE, heldRun, mars, openStream, readReplay, readScenario, settingsBody, startServer, waitFor, withVisitors,
  type Frame, type Runner, type RunServer, type Stream,
} from './helpers/run-server.js';
import type { Visitor } from './helpers/visitor.js';

/** The header a tab names the run it started in. */
const RUN_TOKEN_HEADER = 'X-Paracosm-Run-Token';
const TWIN_ROUTE = '/api/quickstart/simulate-intervention';
const HOSTED = { PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: 'host-openai-key-of-this-test' };
/** No Digital Twin world, so a server's boot compiles none and calls no model, whatever keys the shell holds. */
const NO_TWIN = { getDigitalTwinWorld: async () => null };

/** What a tab keeps of the run it started. */
interface StartedRun { runKey: string; runToken: string }
interface Answer { status: number; answer: Record<string, unknown> }

/** The headers of a request from the tab that started `run`. */
const fromItsTab = ({ runKey, runToken }: StartedRun): Record<string, string> => ({ [RUN_TOKEN_HEADER]: `${runKey}.${runToken}` });
/** 256 random bits, as the server's tokens and the page's are. */
const newToken = () => randomBytes(32).toString('base64url');
const keysOf = (frames: Frame[]) => frames.filter(f => f.event === 'active_scenario').map(f => f.data.runKey);
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** POSTs as a page does, with the headers given beside the visitor's cookies. */
async function post(v: Visitor, path: string, body: unknown, headers: Record<string, string> = {}): Promise<Answer> {
  const res = await v.get(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: res.status, answer: await res.json() as Record<string, unknown> };
}

/** Starts a run as `v` and returns what its tab keeps of the answer. */
async function start(v: Visitor, body: unknown = settingsBody(mars)): Promise<StartedRun> {
  const { status, answer } = await post(v, '/setup', body);
  assert.equal(status, 200, JSON.stringify(answer));
  return { runKey: String(answer.runKey), runToken: String(answer.runToken) };
}

/** The runs a stream opened by `v` from the tab that started `run` is handed. */
const reached = async (v: Visitor, run: StartedRun) => keysOf(await readReplay(v, '', fromItsTab(run)));

/**
 * A browser that opened the dashboard in two tabs before it held a visitor
 * id. It holds the first tab's; `secondAnswers()` is the second tab's answer
 * arriving, whose id takes the first one's place.
 */
async function openTwoFirstTabs(api: RunServer): Promise<{ browser: Visitor; first: string; second: string; secondAnswers: () => void }> {
  const browser = api.visitor();
  assert.equal((await browser.get('/sim')).status, 200, 'the dashboard build is present (CI builds it before npm test)');
  const first = String(browser.cookies.get(VISITOR_COOKIE));
  // The second tab asked before the first one's answer came, so its request carried no id either.
  const answer = await fetch(`${api.base}/sim`);
  await answer.body?.cancel();
  const cookie = answer.headers.getSetCookie().find(line => line.startsWith(`${VISITOR_COOKIE}=`));
  const second = String(cookie?.split(';', 1)[0].slice(VISITOR_COOKIE.length + 1));
  assert.match(first, /^[0-9a-f-]{36}$/);
  assert.match(second, /^[0-9a-f-]{36}$/);
  assert.notEqual(first, second, 'each answer gives an id of its own');
  return { browser, first, second, secondAnswers: () => { browser.cookies.set(VISITOR_COOKIE, second); } };
}

const TWIN_LEADER = 'Cautious Methodical Evaluator';
const twinBody = {
  subject: { id: 'persona-dana', name: 'Dana Okafor' },
  intervention: { id: 'three-step-setup', name: 'Three-step setup', description: 'First use asks three questions in place of twelve.' },
  options: { maxTurns: 2, seed: 11, costPreset: 'economy' },
};
/** The key and the token a page makes for the Digital Twin it is about to start. */
const newTwin = (): StartedRun => ({ runKey: randomUUID(), runToken: newToken() });

/**
 * A Digital Twin engine that writes one turn, then holds the run until
 * `finish()`. A request waits for its scenario until `compiled` settles;
 * `asked()` counts the times that was asked for, the server's start included.
 */
function heldTwin(compiled: Promise<void> = Promise.resolve()): { extra: Record<string, unknown>; finish: () => void; asked: () => number } {
  let finish = () => {};
  const finished = new Promise<void>(resolve => { finish = resolve; });
  let asked = 0;
  const scenario = readScenario('t2d-glp1-protocol.json');
  const intervene = async ({ onEvent }: { onEvent?: (event: unknown) => void }) => {
    onEvent?.({ type: 'turn_start', leader: TWIN_LEADER, data: { turn: 1, time: 1, title: 'Week 4 labs' } });
    await finished;
    return { metadata: { runId: 'twin-1' } };
  };
  const getDigitalTwinWorld = async () => {
    asked += 1;
    await compiled;
    return { scenario, intervene };
  };
  return { extra: { getDigitalTwinWorld }, finish: () => finish(), asked: () => asked };
}

/** One person's reaction under each leader, then whatever `runner` does: a run Chat can answer for. */
const withPeople = (runner: Runner): Runner => async (config, broadcast, scenario, signal) => {
  for (const actor of config.actors) {
    broadcast('sim', {
      type: 'agent_reactions',
      leader: actor.name,
      data: { turn: 1, time: 1, reactions: [{ agentId: 'col-lena-ortiz', name: 'Lena Ortiz', role: 'Botanist', department: 'agriculture', age: 34, mood: 'hopeful', quote: 'We kept the greenhouse running.' }] },
    }, actor.name);
  }
  await runner(config, broadcast, scenario, signal);
};
/** A chat agent that calls no model and answers every message alike; `runs` collects the key of the run each was built from. */
function stubChat() {
  const runs: unknown[] = [];
  const chatAgent = async (_profile: unknown, _memories: unknown, options: { runKey?: string }) => {
    runs.push(options.runKey);
    return { session: { send: async () => ({ text: 'The year was long.', usage: {} }) }, isNew: true };
  };
  return { runs, chatAgent };
}
/** A chat agent that is not ready until `build()`: `waits()` says a question waits for it, and `sent` holds what it was asked. */
function heldChat() {
  let build = () => {};
  const building = new Promise<void>(resolve => { build = resolve; });
  let waits = false;
  const sent: string[] = [];
  const chatAgent = async () => {
    waits = true;
    await building;
    return { session: { send: async (message: string) => { sent.push(message); return { text: 'The year was long.', usage: {} }; } }, isNew: true };
  };
  return { chatAgent, sent, waits: () => waits, build: () => build() };
}
const asksLena = (runKey: string) => ({ agentId: 'col-lena-ortiz', message: 'How was the year?', runKey });
/** A question on the example run, which answers for every visitor. */
const asksErik = { run: 'example', agentId: 'col-erik-lindqvist', leader: 'Aria Chen', message: 'What happened?' };
const chatExampleRunPath = fileURLToPath(new URL('../../src/dashboard/src/landing/chat-example-run.json', import.meta.url));
/** A run whose people can be asked, over as soon as it starts. */
const shortRun = withPeople(async (_config, broadcast) => broadcast('complete', {}));

test("a tab that reloads under a newer visitor id is handed the run it started, and follows it to its end", async () => {
  const held = heldRun();
  await withVisitors(async api => {
    const { browser, first, secondAnswers } = await openTwoFirstTabs(api);
    const run = await start(browser);
    await waitFor(() => held.runs[0], 'the run');
    secondAnswers();

    const reloaded = await openStream(browser, '', fromItsTab(run));
    try {
      assert.deepEqual(keysOf(reloaded.frames), [run.runKey]);
      assert.equal(reloaded.frames[0].data.runKey, run.runKey, 'the stream says which run it follows');
      held.runs[0].release();
      await reloaded.next(f => f.event === 'complete', "the run's end");
    } finally {
      reloaded.close();
    }
    // The run stays the first id's: nothing moved it to the id the browser holds now.
    assert.deepEqual(keysOf(await readReplay(api.visitor({ [VISITOR_COOKIE]: first }))), [run.runKey]);
    assert.deepEqual(keysOf(await readReplay(browser)), []);
  }, { runner: held.runner, extra: NO_TWIN });
});

test("a Digital Twin started under a newer visitor id than its tab's stream reaches that stream while it runs", async () => {
  const twin = heldTwin();
  await withVisitors(async api => {
    const { browser, second, secondAnswers } = await openTwoFirstTabs(api);
    const run = newTwin();
    const tab = await openStream(browser, '', fromItsTab(run));
    secondAnswers();
    const answer = browser.post(TWIN_ROUTE, { ...twinBody, ...run });
    try {
      const opening = await tab.next(f => f.event === 'active_scenario', "the twin's opening");
      assert.equal(opening.data.runKey, run.runKey);
      const turn = await tab.next(f => f.event === 'sim', "the twin's first turn");
      assert.equal(turn.data.leader, TWIN_LEADER);
      assert.equal(tab.live().some(f => f.event === 'complete'), false, 'the twin runs on while its events arrive');
      twin.finish();
      await tab.next(f => f.event === 'complete', "the twin's end");
    } finally {
      twin.finish();
      await answer.catch(() => undefined);
      tab.close();
    }
    const text = await (await answer).text();
    assert.equal((JSON.parse(text) as { visitorId?: string }).visitorId, second, 'the twin opened under the newer id');
    assert.equal(text.includes(run.runToken), false, 'its answer does not repeat the token');
  }, { extra: twin.extra });
});

test('under a newer visitor id the tab that started a run stops it, clears it and talks with its people', async () => {
  const held = heldRun();
  const { runs: asked, chatAgent } = stubChat();
  await withVisitors(async ({ cookied }) => {
    const running = await start(cookied());
    await waitFor(() => held.runs[0], 'the run to stop');
    const newer = cookied();
    assert.deepEqual(await post(newer, '/clear', { runKey: running.runKey, stop: true }, fromItsTab(running)),
      { status: 200, answer: { cleared: true, runKey: running.runKey } });
    assert.equal(held.runs[0].signal?.reason, 'user_aborted');

    const finished = await start(cookied());
    await waitFor(() => held.runs[1], 'the run to finish');
    held.runs[1].release();
    await waitFor(() => held.runs[1].settled, 'its end');
    const chat = await post(newer, '/chat', asksLena(finished.runKey), fromItsTab(finished));
    assert.equal(chat.status, 200, JSON.stringify(chat.answer));
    assert.deepEqual(asked, [finished.runKey], 'its people answer from that run');
    assert.deepEqual(await post(newer, '/clear', { runKey: finished.runKey }, fromItsTab(finished)),
      { status: 200, answer: { cleared: true, runKey: finished.runKey } });
    assert.deepEqual(await reached(newer, finished), []);
  }, { runner: withPeople(held.runner), extra: { ...NO_TWIN, chatAgent } });
});

test('Clear on the Chat tab and Forget my keys reach the run the tab started under a newer visitor id', async t => {
  t.after(() => clearPool());
  const key = 'visitor-model-key-fixture';
  const { events } = JSON.parse(readFileSync(new URL('../fixtures/mars-pair-chat-2026-11-11.json', import.meta.url), 'utf-8')) as {
    events: Array<{ type: string; leader: string; data: Record<string, unknown> }>;
  };
  await withProviderWire(async () => {
    await withVisitors(async ({ cookied }) => {
      const older = cookied();
      const run = await start(older, { ...settingsBody(mars), apiKey: key });
      const newer = cookied();
      await waitFor(async () => (await readReplay(newer, '', fromItsTab(run))).some(f => f.event === 'complete'), "the run's end, by its token");
      const talk = async (on: StartedRun) => {
        const chat = await post(newer, '/chat', {
          agentId: 'col-bruno-morales', leader: 'Aria Chen', message: 'What happened?', runKey: on.runKey, conversation: 'a-talk', apiKey: key,
        }, fromItsTab(on));
        assert.equal(chat.status, 200, JSON.stringify(chat.answer));
      };
      await talk(run);
      assert.equal(getPoolStats().active, 1);
      assert.deepEqual((await post(newer, '/chat/forget', { conversation: 'a-talk' }, fromItsTab(run))).answer, { dropped: 1 });
      assert.equal(getPoolStats().active, 0, 'no agent holds what was said');

      const own = await start(newer);
      await waitFor(async () => (await readReplay(newer)).some(f => f.event === 'complete'), "the newer id's own run to end");
      await talk(run);
      await talk(own);
      assert.equal(getPoolStats().active, 2, 'the conversation is on both runs');
      assert.deepEqual((await post(newer, '/chat/forget', { conversation: 'a-talk' }, fromItsTab(run))).answer, { dropped: 2 });
      assert.equal(getPoolStats().active, 0, "the token leaves out none of the newer id's own");
      assert.equal((await post(newer, '/clear', { runKey: own.runKey })).answer.cleared, true);

      await talk(run);
      const example = await post(older, '/chat', { ...asksErik, apiKey: key });
      assert.equal(example.status, 200, JSON.stringify(example.answer));
      assert.equal(getPoolStats().active, 2, 'the older id had an agent on the example run too');
      assert.deepEqual((await post(newer, '/forget-keys', {}, fromItsTab(run))).answer, { runConfigsDropped: 1, chatAgentsDropped: 2 });
      assert.equal(getPoolStats().active, 0, 'no agent holds the key');
      assert.deepEqual(await reached(newer, run), [], 'nor does the run');
    }, {
      runner: async (_config, broadcast) => {
        for (const event of events) broadcast('sim', event, event.leader);
        broadcast('complete', {});
      },
      extra: { ...NO_TWIN, generateText: async () => ({ text: 'A saved run' }), chatExampleRunPath },
    });
  }, () => 'The engineering team kept the power on.');
});

for (const [control, path, body, code] of [
  ['Clear on the Chat tab', '/chat/forget', { conversation: 'a-talk' }, 'conversation_cleared'],
  ['Forget my keys', '/forget-keys', {}, 'keys_forgotten'],
] as const) {
  for (const asker of ['before the visitor id changed', 'with no visitor id'] as const) {
    test(`${control} reaches a question the tab asked ${asker}, while its agent is being built`, async () => {
      const chat = heldChat();
      await withVisitors(async ({ cookied, visitor }) => {
        const older = cookied();
        const run = await start(older);
        const newer = cookied();
        await waitFor(async () => (await readReplay(newer, '', fromItsTab(run))).some(f => f.event === 'complete'), "the run's end, by its token");
        const asks = asker === 'with no visitor id' ? visitor() : older;
        const answer = post(asks, '/chat', { ...asksLena(run.runKey), conversation: 'a-talk', apiKey: 'visitor-model-key-fixture' }, fromItsTab(run));
        try {
          await waitFor(chat.waits, 'the question to reach its agent');
          assert.equal((await post(newer, path, body, fromItsTab(run))).status, 200);
        } finally {
          chat.build();
        }
        const { status, answer: told } = await answer;
        assert.deepEqual([status, told.code], [409, code]);
        assert.deepEqual(chat.sent, [], 'its agent is sent nothing');
      }, { runner: shortRun, extra: { ...NO_TWIN, chatAgent: chat.chatAgent } });
    });
  }
}

test("Clear on the Chat tab, by a run's token, leaves a question on another run alone", async () => {
  const chat = heldChat();
  await withVisitors(async ({ cookied }) => {
    const older = cookied();
    const run = await start(older);
    const newer = cookied();
    const answer = post(older, '/chat', { ...asksErik, conversation: 'a-talk' });
    try {
      await waitFor(chat.waits, 'the question to reach its agent');
      assert.equal((await post(newer, '/chat/forget', { conversation: 'a-talk' }, fromItsTab(run))).status, 200);
    } finally {
      chat.build();
    }
    const { status, answer: told } = await answer;
    assert.equal(status, 200, JSON.stringify(told));
  }, { runner: shortRun, extra: { ...NO_TWIN, chatAgent: chat.chatAgent, chatExampleRunPath } });
});

test("a run's key, a wrong token and another run's token reach nothing of another visitor's run", async () => {
  const held = heldRun();
  await withVisitors(async ({ cookied }) => {
    const run = await start(cookied());
    await waitFor(() => held.runs[0], 'the run');
    const other = await start(cookied());
    await waitFor(() => held.runs[1], 'the other run');
    assert.deepEqual(await reached(cookied(), run), [run.runKey], 'its own token reaches the run');

    const claims: Array<[string, Record<string, string>]> = [
      ['the key, with no header', {}],
      ['the key alone', { [RUN_TOKEN_HEADER]: run.runKey }],
      ['an empty token', fromItsTab({ runKey: run.runKey, runToken: '' })],
      ['a token made up', fromItsTab({ runKey: run.runKey, runToken: newToken() })],
      ["another run's token", fromItsTab({ runKey: run.runKey, runToken: other.runToken })],
      ['its token less a letter', fromItsTab({ runKey: run.runKey, runToken: run.runToken.slice(0, -1) })],
      ['its token and no key', { [RUN_TOKEN_HEADER]: run.runToken }],
      ["its token under another run's key", fromItsTab({ runKey: other.runKey, runToken: run.runToken })],
    ];
    const streams: Array<[string, Stream]> = [];
    try {
      for (const [name, headers] of claims) {
        const stranger = cookied();
        const stream = await openStream(stranger, '', headers);
        streams.push([name, stream]);
        assert.equal(stream.frames[0].data.runKey, null, `${name}: a stream of no run`);
        for (const body of [{ runKey: run.runKey }, { runKey: run.runKey, stop: true }]) {
          assert.deepEqual(await post(stranger, '/clear', body, headers), { status: 403, answer: { error: 'Not your run' } }, name);
        }
        assert.deepEqual(await post(stranger, '/chat', asksLena(run.runKey), headers),
          { status: 403, answer: { error: 'Not your run', code: 'not_your_run' } }, name);
        assert.deepEqual(await post(stranger, '/forget-keys', {}, headers), { status: 200, answer: { runConfigsDropped: 0, chatAgentsDropped: 0 } }, name);
      }
      assert.deepEqual(held.runs.map(r => r.signal?.aborted), [false, false], 'nothing stopped either run');
      held.runs[0].release();
      held.runs[1].release();
      await waitFor(() => held.runs.every(r => r.settled), 'both runs to finish');
      await sleep(50);
      for (const [name, stream] of streams) assert.deepEqual(stream.live(), [], `${name}: no frame of either run`);
    } finally {
      for (const [, stream] of streams) stream.close();
    }
  }, { runner: withPeople(held.runner), extra: NO_TWIN });
});

test('a Digital Twin is reached by its own token alone, whoever waits for its key', async () => {
  const twin = heldTwin();
  await withVisitors(async ({ cookied }) => {
    const run = newTwin();
    // Someone who learnt the key before the run opened waits for it with a token of their own.
    const waiting = await openStream(cookied(), '', fromItsTab({ runKey: run.runKey, runToken: newToken() }));
    const answer = cookied().post(TWIN_ROUTE, { ...twinBody, ...run });
    try {
      await waitFor(async () => (await reached(cookied(), run)).length === 1, 'the twin, by its token');
      const stranger = cookied();
      const guess = fromItsTab({ runKey: run.runKey, runToken: newToken() });
      assert.deepEqual(await post(stranger, '/clear', { runKey: run.runKey }, guess), { status: 403, answer: { error: 'Not your run' } });
      assert.deepEqual(waiting.live(), []);
    } finally {
      twin.finish();
      await answer.catch(() => undefined);
      waiting.close();
    }
  }, { extra: twin.extra });
});

test('a Digital Twin whose scenario still compiles is stopped by its token under a newer visitor id, and by nothing less', async () => {
  let compiled = () => {};
  const twin = heldTwin(new Promise<void>(resolve => { compiled = resolve; }));
  await withVisitors(async ({ cookied }) => {
    const run = newTwin();
    const atStart = twin.asked();
    const answer = post(cookied(), TWIN_ROUTE, { ...twinBody, ...run });
    try {
      await waitFor(() => twin.asked() > atStart, 'the twin to wait for its scenario');
      const newer = cookied();
      const stop = (headers: Record<string, string>) => post(newer, '/clear', { runKey: run.runKey, stop: true }, headers);
      const lesser: Array<Record<string, string>> = [{}, fromItsTab({ ...run, runToken: newToken() })];
      for (const claim of lesser) {
        assert.deepEqual((await stop(claim)).answer, { cleared: false, reason: 'no_run' });
      }
      assert.deepEqual((await stop(fromItsTab(run))).answer, { cleared: true, runKey: run.runKey });
      const { status, answer: told } = await answer;
      assert.deepEqual([status, told.code], [409, 'run_left']);
      compiled();
      assert.deepEqual(await reached(newer, run), [], 'it opens no run once its scenario is ready');
    } finally {
      compiled();
      twin.finish();
      await answer.catch(() => undefined);
    }
  }, { extra: twin.extra });
});

const TWIN_ENDS: Array<{ who: string; ends: boolean; onDemoWith?: Record<string, string>; ask: (older: Visitor, newer: Visitor, run: StartedRun) => Promise<Answer> }> = [
  { who: 'Forget my keys under its visitor id ends', ends: true, ask: older => post(older, '/forget-keys', {}) },
  { who: 'Forget my keys with its token under a newer visitor id ends', ends: true, ask: (_older, newer, run) => post(newer, '/forget-keys', {}, fromItsTab(run)) },
  { who: 'a run its tab starts under a newer visitor id ends', ends: true, ask: (_older, newer, run) => post(newer, '/setup', settingsBody(mars), fromItsTab(run)) },
  { who: "another visitor's Forget my keys leaves", ends: false, ask: (_older, newer) => post(newer, '/forget-keys', {}) },
  { who: 'taking another key away leaves', ends: false, ask: older => post(older, '/forget-keys', { keys: ['anthropicKey', 'tavilyKey'] }) },
  // The hosted demo runs a request that brings two keys on one of them: the other is no key of its run.
  { who: 'on the demo, taking away the key it would not run on leaves', ends: false, onDemoWith: { anthropicKey: 'visitor-other-key-fixture' }, ask: older => post(older, '/forget-keys', { keys: ['anthropicKey'] }) },
  { who: 'on the demo, taking away the key it would run on ends', ends: true, onDemoWith: { anthropicKey: 'visitor-other-key-fixture' }, ask: older => post(older, '/forget-keys', { keys: ['apiKey'] }) },
];
for (const { who, ask, ends, onDemoWith } of TWIN_ENDS) {
  test(`${who} a Digital Twin whose scenario still compiles`, async () => {
    let compiled = () => {};
    const twin = heldTwin(new Promise<void>(resolve => { compiled = resolve; }));
    await withVisitors(async ({ cookied }) => {
      const run = newTwin();
      const older = cookied();
      const atStart = twin.asked();
      // On the visitor's own key, which the run would keep and its people would answer on.
      const answer = post(older, TWIN_ROUTE, { ...twinBody, ...run, apiKey: 'visitor-model-key-fixture', ...onDemoWith });
      try {
        await waitFor(() => twin.asked() > atStart, 'the twin to wait for its scenario');
        assert.equal((await ask(older, cookied(), run)).status, 200);
      } finally {
        // Its scenario is ready: a twin nobody ended opens its run now, and ends it.
        twin.finish();
        compiled();
      }
      const { status, answer: told } = await answer;
      assert.deepEqual([status, told.code], ends ? [409, 'run_left'] : [200, undefined], JSON.stringify(told));
      assert.deepEqual(await reached(cookied(), run), ends ? [] : [run.runKey]);
    }, { extra: twin.extra, runner: shortRun, ...(onDemoWith ? { env: HOSTED } : {}) });
  });
}

test("Forget my keys with a run's token leaves the Digital Twin another tab of its visitor's waits for", async () => {
  let compiled = () => {};
  const twin = heldTwin(new Promise<void>(resolve => { compiled = resolve; }));
  await withVisitors(async ({ cookied }) => {
    const older = cookied();
    const run = await start(older, { ...settingsBody(mars), apiKey: 'visitor-model-key-fixture' });
    const waiting = newTwin();
    const atStart = twin.asked();
    const answer = post(older, TWIN_ROUTE, { ...twinBody, ...waiting, apiKey: 'visitor-model-key-fixture' });
    try {
      await waitFor(() => twin.asked() > atStart, 'the twin to wait for its scenario');
      assert.equal((await post(cookied(), '/forget-keys', {}, fromItsTab(run))).status, 200);
      assert.deepEqual(await reached(cookied(), run), [], 'the run the token is of is gone');
    } finally {
      twin.finish();
      compiled();
    }
    assert.equal((await answer).status, 200);
    assert.deepEqual(await reached(cookied(), waiting), [waiting.runKey]);
  }, { extra: twin.extra, runner: shortRun });
});

test('a Digital Twin request whose token is too short or not one opens no run', async () => {
  const scenario = readScenario('t2d-glp1-protocol.json');
  let engines = 0;
  const intervene = async () => { engines += 1; return { metadata: { runId: 'twin-1' } }; };
  await withVisitors(async ({ cookied }) => {
    for (const runToken of ['short', 'a'.repeat(42), `${'a'.repeat(42)}!`, 'a'.repeat(129), 7]) {
      const refused = await post(cookied(), TWIN_ROUTE, { ...twinBody, runKey: randomUUID(), runToken });
      assert.equal(refused.status, 400, String(runToken));
    }
    assert.equal(engines, 0);
    assert.equal((await post(cookied(), TWIN_ROUTE, { ...twinBody, ...newTwin() })).status, 200);
  }, { extra: { getDigitalTwinWorld: async () => ({ scenario, intervene }) } });
});

/** A request with these headers and no others of a browser's; an event stream is read to the end of its replay. */
function raw(base: string, method: string, path: string, headers: Record<string, string>, body?: unknown): Promise<{ status: number; headers: IncomingHttpHeaders; text: string }> {
  return new Promise((resolve, reject) => {
    const req = request(new URL(path, base), { method, headers, timeout: 5000 }, res => {
      let text = '';
      const done = () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text });
      res.setEncoding('utf8');
      res.on('data', chunk => {
        text += chunk;
        if (text.includes('event: replay_done')) { done(); req.destroy(); }
      });
      res.on('end', done);
      res.on('error', () => undefined);
    });
    req.on('timeout', () => req.destroy(new Error(`${method} ${path}: no answer within 5 s`)));
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test('a token sent by a page on another site reaches no run on the hosted demo', async () => {
  const held = heldRun();
  await withVisitors(async ({ cookied, base }) => {
    const run = await start(cookied());
    await waitFor(() => held.runs[0], 'the run');
    const streamOf = async (site: Record<string, string>) => (await raw(base, 'GET', '/events', { ...fromItsTab(run), ...site })).text;
    assert.ok((await streamOf({ 'Sec-Fetch-Site': 'same-origin' })).includes(run.runKey), "the demo's own page is handed the run");

    for (const [name, site] of Object.entries({
      'another site': { Origin: 'https://elsewhere.example', 'Sec-Fetch-Site': 'cross-site' },
      'a sibling site': { 'Sec-Fetch-Site': 'same-site' },
      'an Origin alone': { Origin: 'https://elsewhere.example' },
    } as Record<string, Record<string, string>>)) {
      assert.equal((await streamOf(site)).includes(run.runKey), false, name);
      for (const [path, body] of [
        ['/clear', { runKey: run.runKey }],
        ['/clear', { runKey: run.runKey, stop: true }],
        ['/chat', asksLena(run.runKey)],
        ['/chat/forget', { conversation: 'a-talk' }],
        ['/forget-keys', {}],
      ] as const) {
        const refused = await raw(base, 'POST', path, { 'Content-Type': 'application/json', ...fromItsTab(run), ...site }, body);
        assert.equal(refused.status, 403, `${path} from ${name}: ${refused.text}`);
      }
    }
    assert.equal(held.runs[0].signal?.aborted, false, 'the run goes on');
    // A browser asks first whether a page on another site may send the header, and is told of others alone.
    const preflight = await raw(base, 'OPTIONS', '/clear', { Origin: 'https://elsewhere.example', 'Access-Control-Request-Headers': RUN_TOKEN_HEADER.toLowerCase() });
    assert.equal(preflight.headers['access-control-allow-headers'], 'Content-Type, X-Admin-Token');
    held.runs[0].release();
  }, { runner: withPeople(held.runner), env: HOSTED, extra: NO_TWIN });
});

test("a token is no allowance: the day's runs, streams and messages count as without it", async t => {
  /** One run in flight, its token shown to work, and what a request that carries it is answered. */
  const withToken = async (options: Parameters<typeof withVisitors>[1], ask: (v: Visitor, headers: Record<string, string>, run: StartedRun) => Promise<void>) => {
    const held = heldRun();
    await withVisitors(async ({ cookied }) => {
      const run = await start(cookied());
      await waitFor(() => held.runs[0], 'the run');
      assert.deepEqual(await reached(cookied(), run), [run.runKey]);
      await ask(cookied(), fromItsTab(run), run);
      held.runs[0].release();
    }, { ...options, runner: withPeople(held.runner), extra: { ...NO_TWIN, ...options?.extra } });
  };
  await t.test("the day's runs", () => withToken({ maxSimsPerDay: 1 }, async (v, headers) => {
    assert.equal((await post(v, '/setup', settingsBody(mars), headers)).status, 429);
  }));
  await t.test('the streams one address holds', () => withToken({ env: { PARACOSM_MAX_STREAMS_PER_ADDRESS: '1' } }, async (v, headers) => {
    // The stream read just before gives its place back once its connection closes.
    const open = await waitFor(async () => {
      const ac = new AbortController();
      const res = await v.get('/events', { headers, signal: ac.signal });
      if (res.status === 200) return ac;
      await res.body?.cancel();
      return null;
    }, 'the one place');
    try {
      const second = await v.get('/events', { headers });
      await second.body?.cancel();
      assert.equal(second.status, 429);
    } finally {
      open.abort();
    }
  }));
  await t.test("the hour's messages", () => withToken({
    maxSimsPerDay: 1, env: { CHAT_RATE_LIMIT: '1' }, extra: { chatAgent: stubChat().chatAgent },
  }, async (v, headers, run) => {
    const statuses = [await post(v, '/chat', asksLena(run.runKey), headers), await post(v, '/chat', asksLena(run.runKey), headers)].map(({ status }) => status);
    assert.deepEqual(statuses, [200, 429]);
  }));
});

test("a tab's next run takes the place of the one it started under an older visitor id, as it opens and not before", async () => {
  // Run again and a fork post /setup and nothing before it.
  // The run the tab started was the older id's: it went on beside the new
  // one, on its key and in its slot, and no request could reach it any more.
  const held = heldRun();
  await withVisitors(async ({ cookied }) => {
    const run = await start(cookied(), { ...settingsBody(mars), apiKey: 'visitor-model-key-fixture' });
    await waitFor(() => held.runs[0], 'the run');
    const newer = cookied();
    const launch = (body: unknown, claim: StartedRun) => post(newer, '/setup', body, fromItsTab(claim));
    assert.equal((await launch(settingsBody(mars), { ...run, runToken: newToken() })).status, 503, 'a token that is not its own lets nothing off');
    assert.equal((await launch({ actors: [] }, run)).status, 400);
    assert.equal(held.runs[0].signal?.aborted, false, 'a refused launch stops nothing');
    assert.deepEqual(await reached(newer, run), [run.runKey]);

    const { status, answer } = await launch(settingsBody(mars), run);
    assert.equal(status, 200, JSON.stringify(answer));
    assert.equal(held.runs[0].signal?.reason, 'another_run_started');
    assert.deepEqual(await reached(newer, run), [], 'the server holds the older run no more, nor its key');
    const next = { runKey: String(answer.runKey), runToken: String(answer.runToken) };
    assert.deepEqual(await reached(newer, next), [next.runKey]);
    await waitFor(() => held.runs[1], 'the next run');
    held.runs[1].release();
  }, { runner: held.runner, maxRuns: 1, extra: NO_TWIN });
});

test('of the runs one visitor stopped or replaces, a launch counts one as settled', async () => {
  const held = heldRun({ untilReleased: true });
  await withVisitors(async ({ cookied }) => {
    const older = [await start(cookied()), await start(cookied()), await start(cookied())];
    await waitFor(() => held.runs.length === 3, 'three runs, the most the server runs');
    const newer = cookied();
    const stop = async (run: StartedRun) => assert.equal((await post(newer, '/clear', { runKey: run.runKey }, fromItsTab(run))).answer.cleared, true);
    await stop(older[0]);
    await start(newer);
    await waitFor(() => held.runs.length === 4, 'the run let in beside the one that settles');
    await stop(older[1]);
    await stop(older[2]);
    const refused = await post(newer, '/setup', settingsBody(mars));
    for (const run of held.runs) run.release();
    assert.equal(refused.status, 503, 'four runs still make model calls');
  }, { runner: held.runner, maxRuns: 3, extra: NO_TWIN });
});

test('a run the tab stopped by its token makes room for the next run it starts, once', async () => {
  // Start while a run is in flight stops that run first. Its last model call
  // is out until its runner settles, and the visitor's next run is let in
  // beside it: also where the run stopped is held for another visitor id.
  const held = heldRun({ untilReleased: true });
  await withVisitors(async ({ cookied }) => {
    const run = await start(cookied());
    await waitFor(() => held.runs[0], 'the run');
    const newer = cookied();
    const launch = async (v: Visitor) => (await post(v, '/setup', settingsBody(mars))).status;
    assert.equal((await post(newer, '/clear', { runKey: run.runKey }, fromItsTab(run))).answer.cleared, true);
    assert.equal(held.runs[0].signal?.aborted, true);
    assert.equal(await launch(cookied()), 503, "another visitor's run finds the slot taken");

    const next = await start(newer);
    await waitFor(() => held.runs[1], 'the next run');
    assert.equal((await post(newer, '/clear', { runKey: next.runKey })).answer.cleared, true);
    assert.equal(await launch(newer), 503, 'two of their runs settle by now');
    for (const settling of held.runs) settling.release();
    await waitFor(() => held.runs.every(r => r.settled), 'both to settle');
    assert.equal(await launch(newer), 200);
    await waitFor(() => held.runs[2], 'the last run');
    held.runs[2].release();
  }, { runner: held.runner, maxRuns: 1, extra: NO_TWIN });
});

test('a token ends with its run: cleared, replaced or let go of', async () => {
  const held = heldRun();
  await withVisitors(async ({ cookied }) => {
    const a = cookied();
    const newer = cookied();
    const cleared = await start(a);
    await waitFor(() => held.runs[0], 'the first run');
    assert.deepEqual(await reached(newer, cleared), [cleared.runKey]);
    assert.equal((await post(a, '/clear', { runKey: cleared.runKey })).answer.cleared, true);
    assert.deepEqual(await reached(newer, cleared), []);
    assert.deepEqual((await post(newer, '/clear', { runKey: cleared.runKey }, fromItsTab(cleared))).answer, { cleared: false, reason: 'not_current' });

    const replaced = await start(a);
    await waitFor(() => held.runs[1], 'the second run');
    const next = await start(a);
    await waitFor(() => held.runs[2], 'the run that replaced it');
    assert.deepEqual(await reached(newer, replaced), [], "a replaced run's token");
    assert.deepEqual(await reached(newer, { runKey: next.runKey, runToken: replaced.runToken }), [], 'does not reach the run that replaced it');
    assert.deepEqual(await reached(newer, next), [next.runKey]);

    // The server holds one finished run: the next to finish takes its place.
    held.runs[2].release();
    await waitFor(() => held.runs[2].settled, 'its end');
    const later = await start(cookied());
    await waitFor(() => held.runs[3], 'a later run');
    held.runs[3].release();
    await waitFor(() => held.runs[3].settled, 'its end');
    await waitFor(async () => (await reached(newer, next)).length === 0, 'the run let go of');
    assert.deepEqual(await reached(newer, later), [later.runKey]);
  }, { runner: held.runner, maxHeldRuns: 1, extra: NO_TWIN });
});

test('a run read back after a restart is its visitor cookie\'s alone', async () => {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-run-token-restart-'));
  try {
    const held = heldRun();
    const before = await startServer({ appDir, runner: held.runner, extra: NO_TWIN });
    const a = before.cookied();
    let run: StartedRun = { runKey: '', runToken: '' };
    try {
      run = await start(a);
      await waitFor(() => held.runs[0], 'the run');
      held.runs[0].release();
      const file = join(appDir, '.live-runs', `${run.runKey}.json`);
      await waitFor(() => existsSync(file) && readFileSync(file, 'utf-8').includes('event: complete'), 'the run on disk', 3000);
      assert.deepEqual(await reached(before.cookied(), run), [run.runKey]);
    } finally {
      await before.close();
    }
    const after = await startServer({ appDir, extra: NO_TWIN });
    try {
      assert.deepEqual(await reached(after.cookied(), run), []);
      assert.deepEqual(keysOf(await readReplay(after.visitor({ [VISITOR_COOKIE]: String(a.cookies.get(VISITOR_COOKIE)) }))), [run.runKey]);
    } finally {
      await after.close();
    }
  } finally {
    rmSync(appDir, { recursive: true, force: true });
  }
});

test('the token stays out of held run files, saved runs, run records, frames, answers and logs', async t => {
  const logs: string[] = [];
  for (const method of ['debug', 'info', 'log', 'warn', 'error'] as const) {
    t.mock.method(console, method, (...args: unknown[]) => { logs.push(format(...args)); });
  }
  const artifact = JSON.parse(readFileSync(new URL('../fixtures/runArtifact-v0.8-turn-loop.json', import.meta.url), 'utf-8')) as RunArtifact;
  const history = createSqliteRunHistoryStore({ dbPath: ':memory:', databaseOptions: { type: 'memory' } });
  const sessions = openSessionStore(':memory:', 10, { databaseOptions: { type: 'memory' } });
  await withVisitors(async ({ cookied, appDir }) => {
    const a = cookied();
    const setup = await a.post('/setup', { ...settingsBody(mars), turns: 1 });
    assert.equal(setup.status, 200);
    assert.equal(setup.headers.get('cache-control'), 'no-store', 'no cache keeps the answer that holds it');
    const { runKey, runToken } = await setup.json() as StartedRun;
    assert.match(String(runToken), /^[\w-]{43}$/, 'the answer holds 256 bits for the tab');
    const run = { runKey, runToken };
    const newer = cookied();
    const frames = await waitFor(async () => {
      const replay = await readReplay(newer, '', fromItsTab(run));
      return replay.some(f => f.event === 'sim_saved') ? replay : null;
    }, 'the saved run', 5000);
    const saved = (await sessions.listSessions())[0];
    const file = join(appDir, '.live-runs', `${runKey}.json`);
    await waitFor(() => existsSync(file), 'the held run file');
    const results = await a.get('/results');
    // Requests that carry the token and are answered or refused, logged or not.
    const stopped = await post(newer, '/clear', { runKey, stop: true }, fromItsTab(run));
    const texts: Record<string, string> = {
      'held run file': readFileSync(file, 'utf-8'),
      "the tab's stream": JSON.stringify([frames, frames.connected]),
      "the visitor's stream": JSON.stringify(await readReplay(a)),
      results: await results.text(),
      'saved run': JSON.stringify(await sessions.getSession(saved.id)),
      'its replay': await (await a.get(`/sessions/${saved.id}/replay`)).text(),
      'run record': JSON.stringify(await history.getRun(artifact.metadata.runId)),
      'the answer to Stop': JSON.stringify(stopped),
      cookies: JSON.stringify([...a.cookies, ...newer.cookies]),
      logs: logs.join('\n'),
    };
    const digest = createHash('sha256').update(runToken).digest();
    for (const [name, text] of Object.entries(texts)) {
      assert.ok(text.length > 2, `${name} was read`);
      for (const secret of [runToken, digest.toString('hex'), digest.toString('base64'), digest.toString('base64url')]) {
        assert.equal(text.includes(secret), false, `${name} holds neither the token nor its digest`);
      }
    }
  }, {
    extra: {
      ...NO_TWIN,
      runHistoryStore: history,
      sessionStore: sessions,
      generateText: async () => ({ text: 'A saved run' }),
      runPairSimulations: async (
        config: NormalizedSimulationConfig,
        broadcast: BroadcastFn,
        _signal: unknown,
        _scenario: unknown,
        onArtifact: (value: RunArtifact, actor: typeof config.actors[number]) => void | Promise<void>,
      ) => {
        await onArtifact(artifact, config.actors[0]);
        for (const actor of config.actors) {
          broadcast('sim', { type: 'turn_start', leader: actor.name, data: { turn: 1, time: 1, title: 'Turn 1' } }, actor.name);
          broadcast('sim', { type: 'turn_done', leader: actor.name, data: { turn: 1, time: 1 } }, actor.name);
        }
        broadcast('complete', {});
      },
    },
  });
});

test("once the tab's run goes, its stream is handed no other run from the middle, and the next one from its start", async () => {
  // The run went, and the visitor id the stream carries had a run of its own
  // under way, another tab's. Its next frames, with no opening before them,
  // would have drawn on the page as part of what it showed.
  const held = heldRun();
  await withVisitors(async ({ cookied }) => {
    const run = await start(cookied());
    await waitFor(() => held.runs[0], "the tab's run");
    const newer = cookied();
    const elsewhere = await start(newer);
    await waitFor(() => held.runs[1], "another tab's run");
    const tab = await openStream(newer, '', fromItsTab(run));
    try {
      assert.deepEqual(keysOf(tab.frames), [run.runKey], "the tab's own run, not the one its newer id started");
      assert.equal((await post(newer, '/clear', { runKey: run.runKey }, fromItsTab(run))).answer.cleared, true);
      await tab.next(f => f.event === 'run_cleared', 'run_cleared');
      held.runs[1].release();
      await waitFor(() => held.runs[1].settled, "the other tab's run to finish");
      assert.deepEqual(keysOf(await readReplay(newer)), [elsewhere.runKey], 'it was the newer id\'s run throughout');
      await sleep(50);
      const live = tab.live();
      assert.deepEqual(live.slice(live.findIndex(f => f.event === 'run_cleared') + 1), []);

      const next = await start(newer);
      const opening = await tab.next(f => f.event === 'active_scenario', 'the next run');
      assert.equal(opening.data.runKey, next.runKey);
      await tab.next(f => f.event === 'sim', 'its first turns');
    } finally {
      tab.close();
    }
  }, { runner: held.runner, extra: NO_TWIN });
});

test("a stream that waits for its tab's Digital Twin is handed no other run meanwhile", async () => {
  // On a server of one's own a visitor with no run of theirs watches the one
  // the CLI started. A page that launches a twin has emptied its view for it:
  // handed the CLI's run again, or one that another tab opens before the
  // twin's scenario is ready, its progress would count that run's turns.
  const twin = heldTwin();
  const held = heldRun();
  await withVisitors(async ({ visitor, cookied }) => {
    const shared = await start(visitor());
    await waitFor(() => held.runs[0], 'the shared run');
    const v = cookied();
    assert.deepEqual(keysOf(await readReplay(v)), [shared.runKey]);
    const run = newTwin();
    const tab = await openStream(v, '', fromItsTab(run));
    held.runs[0].release();
    await waitFor(() => held.runs[0].settled, 'its end');
    await start(visitor());
    await waitFor(() => held.runs[1], 'the next shared run');
    await start(v);
    await waitFor(() => held.runs[2], "a run of the visitor's from another tab");
    await sleep(50);
    assert.equal(tab.frames[0].data.runKey, null);
    assert.deepEqual(tab.frames.map(f => f.event), ['connected', 'replay_done']);
    const answer = v.post(TWIN_ROUTE, { ...twinBody, ...run });
    try {
      const opening = await tab.next(f => f.event === 'active_scenario', "the twin's opening");
      assert.equal(opening.data.runKey, run.runKey);
    } finally {
      twin.finish();
      await answer.catch(() => undefined);
      tab.close();
    }
  }, { runner: held.runner, extra: twin.extra });
});

test("a visitor's next run takes the stream their Digital Twin was on, from its start", async () => {
  const twin = heldTwin();
  const held = heldRun();
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const run = newTwin();
    const tab = await openStream(v, '', fromItsTab(run));
    const answer = v.post(TWIN_ROUTE, { ...twinBody, ...run });
    try {
      await tab.next(f => f.event === 'active_scenario' && f.data.runKey === run.runKey, "the twin's opening");
      const next = await start(v);
      await tab.next(f => f.event === 'active_scenario' && f.data.runKey === next.runKey, 'the next run');
      await waitFor(() => held.runs[0], 'its runner');
      held.runs[0].release();
      await tab.next(f => f.event === 'complete', "the next run's end");
    } finally {
      twin.finish();
      await answer.catch(() => undefined);
      tab.close();
    }
  }, { runner: held.runner, extra: twin.extra });
});

test('a tab that watches its run under a newer visitor id keeps it going, and the run stops once the tab is gone', async () => {
  const held = heldRun();
  await withVisitors(async ({ cookied }) => {
    const a = cookied();
    const run = await start(a);
    await waitFor(() => held.runs[0], 'the run');
    const before = await openStream(a);
    const reloaded = await openStream(cookied(), '', fromItsTab(run));
    before.close();
    await sleep(200);
    const goesOn = held.runs[0].signal?.aborted === false;
    reloaded.close();
    assert.ok(goesOn, 'the tab still watches it');
    await waitFor(() => held.runs[0].signal?.aborted, 'the run to stop');
    assert.equal(held.runs[0].signal?.reason, 'client_disconnected');
  }, { runner: held.runner, disconnectGraceMs: 50, extra: NO_TWIN });
});
