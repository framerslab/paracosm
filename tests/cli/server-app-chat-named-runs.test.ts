/**
 * `POST /chat` answers a run it is told by name: the example run, from the
 * record the dashboard's build ships, and a saved run, by its session id.
 *
 * Until this, the route answered a visitor's own live run alone, so the
 * Chat tab had nobody to talk with on a first visit and on a saved run
 * (issue #449). Both kinds of run answer for every visitor on one key, so
 * each conversation is its visitor's own: the agent pool keys an agent by
 * the visitor and by the conversation's id, and an agent the server let go
 * is told the conversation so far from the history the request carries.
 * A person is their id: a part of a name names nobody.
 *
 * The example run is a saved pair run's record kept for tests
 * (tests/fixtures/example-run/chat-example-run.json), read through the
 * server's own option; the session store is empty unless a test fills it.
 * The agent factory is a stub that keeps one session a pool key, as the
 * real pool does, so no model is called.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { waitFor, withVisitors, type RunServerOptions } from './helpers/run-server.js';
import {
  buildChatAgentInstructions,
  chatAgentPoolKey,
  type ChatAgentOptions,
  type ColonistMemoryEntry,
  type ColonistProfile,
} from '../../src/runtime/agents/chat-agents.js';

const RECORD_PATH = fileURLToPath(new URL('../fixtures/example-run/chat-example-run.json', import.meta.url));
const record = JSON.parse(readFileSync(RECORD_PATH, 'utf-8')) as {
  scenarioId: string;
  scenario: string;
  leaders: Array<{ name: string; archetype: string; unit: string }>;
  events: Array<{ type: string; leader: string; data: Record<string, unknown> }>;
};

const ARIA = 'Aria Chen';
const VOSS = 'Dietrich Voss';
const ERIK = 'col-erik-lindqvist';
/** Carlos Fernandez has no reaction of his own under Aria Chen, and died as turn 5 began there. */
const CARLOS = 'col-carlos-fernandez';

interface AgentCall { profile: ColonistProfile; memories: ColonistMemoryEntry[]; opts: ChatAgentOptions; key: string }

/** The question inside what an agent was sent: the route sends it under the records it bears on. */
const askedOf = (sent: string): string => /^You are asked: (.*)$/m.exec(sent)?.[1] ?? sent;
/** The ids of the records an agent was sent with a question. */
const givenOf = (sent: string): string[] => [...sent.matchAll(/^\[(t\d+-[a-z]+-\d+)\]/gm)].map(match => match[1]);

/** A stub agent factory that keeps one session a pool key and records what each session was sent. */
function stubAgents() {
  const calls: AgentCall[] = [];
  const sent = new Map<string, string[]>();
  /** Replies the next sends give, in order, before the stub's own. */
  const replies: string[] = [];
  const chatAgent = async (profile: ColonistProfile, memories: ColonistMemoryEntry[], opts: ChatAgentOptions) => {
    const key = chatAgentPoolKey(profile, opts);
    calls.push({ profile, memories, opts, key });
    const isNew = !sent.has(key);
    if (isNew) sent.set(key, []);
    return {
      isNew,
      model: 'stub-chat',
      session: {
        send: async (message: string) => {
          sent.get(key)!.push(message);
          return { text: replies.shift() ?? `Stub answer ${sent.get(key)!.length} from ${profile.name}.`, usage: {} };
        },
      },
    };
  };
  return { calls, sent, replies, chatAgent, forget: (key: string) => sent.delete(key) };
}

function serverWith(agents: ReturnType<typeof stubAgents>, more: RunServerOptions = {}): RunServerOptions {
  return {
    ...more,
    extra: { chatAgent: agents.chatAgent, chatExampleRunPath: RECORD_PATH, getDigitalTwinWorld: async () => null, ...more.extra },
  };
}

test('the example run answers on an empty session store, as the person the id names', async () => {
  const agents = stubAgents();
  await withVisitors(async ({ cookied }) => {
    // The helper's server opens a session store of its own in a fresh folder: it holds no run.
    const v = cookied();
    const res = await v.post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, message: 'What happened to you at turn 2?' });
    assert.equal(res.status, 200, await res.clone().text());
    const answer = await res.json() as Record<string, unknown>;
    assert.equal(answer.reply, 'Stub answer 1 from Erik Lindqvist.');
    assert.equal(answer.colonist, 'Erik Lindqvist');
    assert.equal(answer.agentId, ERIK);
    assert.equal(answer.leader, ARIA);
    assert.equal(answer.run, 'example');
    assert.deepEqual(answer.aiAuthorship, { model: 'stub-chat', fields: ['reply'] });

    const call = agents.calls[0];
    assert.equal(call.profile.name, 'Erik Lindqvist');
    assert.equal(call.profile.role, 'Senior Structural Engineer');
    assert.equal(call.opts.leader, ARIA);
    assert.equal(call.opts.runKey, 'chat:example');
    assert.equal(call.opts.runEnded, true);
    assert.equal(call.opts.turns?.length, 6);
    assert.ok(call.memories.some(m => m.type === 'reaction'), 'his own words are among his records');
    assert.ok(call.memories.some(m => m.type === 'crisis' && m.text.includes('Perchlorate in the Water Loop')), "his colony's turn 2 is among his records");
    assert.ok(!call.memories.some(m => m.text.includes('Perchlorate Spike Suspected')), "none of the other colony's turns is");
    assert.equal(call.opts.roster?.length, 53, "Aria Chen's colony lists 53 people");
  }, serverWith(agents));
});

test('a person with no reaction of their own is named and given a role from the roster, and remembers the turns they lived alone', async () => {
  // Under Aria Chen the run holds no words of Carlos Fernandez, and its
  // turn-5 snapshot lists him as dead.
  const agents = stubAgents();
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const res = await v.post('/chat', { run: 'example', agentId: CARLOS, leader: ARIA, message: 'What was turn 6 like?' });
    assert.equal(res.status, 200, await res.clone().text());
    assert.equal((await res.json() as { colonist: string }).colonist, 'Carlos Fernandez');

    const { profile, memories, opts } = agents.calls[0];
    assert.equal(profile.name, 'Carlos Fernandez', 'never his id');
    assert.equal(profile.role, 'Senior Geologist');
    assert.equal(profile.department, 'engineering');
    assert.ok(!memories.some(m => m.type === 'reaction'), 'the run holds no words of his under Aria Chen');
    assert.ok(memories.length > 0, "he answers from the colony's record of his turns");
    // A turn's deaths are taken as the turn begins, before its event: he lived turns 1 to 4.
    assert.deepEqual([...new Set(memories.map(m => m.turn))].sort(), [1, 2, 3, 4], 'the turns he lived, and neither turn 5 nor turn 6');
    assert.deepEqual(opts.lived, { joinedTurn: 1, firstTurn: 1, diedTurn: 5 });
    const told = buildChatAgentInstructions(profile, opts);
    assert.match(told, /You died as Turn 5 began, before its events\./);
    assert.match(told, /Turn 1 to Turn 4/);
    assert.match(told, /did not live Turn 5 or what came after/);
  }, serverWith(agents));
});

test('a person is their id: a part of a name, and an id the run does not hold, name nobody and spend no message', async () => {
  const agents = stubAgents();
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    for (const agentId of ['Erik', 'erik lindqvist', 'col-nobody']) {
      const res = await v.post('/chat', { run: 'example', agentId, leader: ARIA, message: 'Hello?' });
      assert.equal(res.status, 404, `${agentId}: ${await res.clone().text()}`);
      assert.deepEqual(await res.json(), { error: 'That person is not in this run.', code: 'person_not_in_run' });
    }
    // Nova Ito was born in Aria Chen's colony alone: she is not in Dietrich Voss's.
    const bornUnderAria = 'col-born-2065-2189';
    const other = await v.post('/chat', { run: 'example', agentId: bornUnderAria, leader: VOSS, message: 'Hello?' });
    assert.equal(other.status, 404);
    assert.equal((await other.json() as { code: string }).code, 'person_not_in_run');
    const noLeader = await v.post('/chat', { run: 'example', agentId: ERIK, leader: 'Nobody Atall', message: 'Hello?' });
    assert.equal(noLeader.status, 400);
    assert.equal((await noLeader.json() as { code: string }).code, 'bad_leader');

    assert.equal(agents.calls.length, 0, 'no agent is built');
    const limits = await v.json<{ chat: { limit: number; remaining: number } }>('/rate-limit');
    assert.equal(limits.chat.remaining, limits.chat.limit, 'none of the hour\'s messages is spent');
  }, serverWith(agents, { maxSimsPerDay: 5 }));
});

test("two visitors who ask the same person keep conversations of their own, and a visitor's two conversations are two", async () => {
  const agents = stubAgents();
  await withVisitors(async ({ cookied }) => {
    const first = cookied();
    const second = cookied();
    const ask = (v: typeof first, message: string, conversation: string) =>
      v.post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, message, conversation });

    assert.equal((await ask(first, 'Remember the word harbour.', 'conv-a')).status, 200);
    assert.equal((await ask(second, 'What word did I give you?', 'conv-b')).status, 200);
    assert.equal((await ask(first, 'And what was the word?', 'conv-a')).status, 200);
    // The same visitor, a new conversation: what Clear leaves the cleared one out of reach with.
    assert.equal((await ask(first, 'A fresh start.', 'conv-c')).status, 200);

    const [a1, b1, a2, c1] = agents.calls;
    assert.notEqual(a1.key, b1.key, 'each visitor talks to an agent of their own');
    assert.equal(a1.key, a2.key, "a visitor's conversation goes on with the same agent");
    assert.notEqual(a1.key, c1.key, 'a new conversation id is a new agent');
    assert.deepEqual(agents.sent.get(a1.key)!.map(askedOf), ['Remember the word harbour.', 'And what was the word?']);
    assert.deepEqual(agents.sent.get(b1.key)!.map(askedOf), ['What word did I give you?']);
    assert.ok(!agents.sent.get(b1.key)![0].includes('harbour'), "the second visitor's agent was sent none of the first's words");
    assert.deepEqual(agents.sent.get(c1.key)!.map(askedOf), ['A fresh start.']);
  }, serverWith(agents));
});

test('callers that send no cookie never share an agent, whatever conversation id each sends', async () => {
  const agents = stubAgents();
  await withVisitors(async ({ visitor }) => {
    const first = visitor();
    const second = visitor();
    const ask = (v: typeof first, message: string) =>
      v.post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, message, conversation: 'the-same-label' });
    assert.equal((await ask(first, 'Remember the word harbour.')).status, 200);
    assert.equal((await ask(second, 'What word did I give you?')).status, 200);
    assert.equal((await ask(first, 'And again?')).status, 200);
    const keys = agents.calls.map(call => call.key);
    assert.equal(new Set(keys).size, 3, 'each request of a caller with no cookie is an agent of its own');
    for (const key of keys) assert.equal(agents.sent.get(key)!.length, 1);
    assert.deepEqual(agents.sent.get(keys[1])!.map(askedOf), ['What word did I give you?']);
  }, serverWith(agents));
});

test('a conversation the server let go is told what was said so far, from the history the request carries', async () => {
  const agents = stubAgents();
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const first = 'What happened to you at turn 2?';
    const one = await v.post('/chat', {
      run: 'example', agentId: ERIK, leader: ARIA, conversation: 'conv-kept', message: first,
      history: [{ role: 'user', content: first }],
    });
    const reply = (await one.json() as { reply: string }).reply;
    const key = agents.calls[0].key;
    assert.deepEqual(agents.sent.get(key)!.map(askedOf), [first], 'a first message goes with its records and no earlier word');
    assert.ok(!agents.sent.get(key)![0].includes('Visitor:'));

    agents.forget(key);
    const followUp = 'And who was with you?';
    const two = await v.post('/chat', {
      run: 'example', agentId: ERIK, leader: ARIA, conversation: 'conv-kept', message: followUp,
      history: [{ role: 'user', content: first }, { role: 'assistant', content: reply }, { role: 'user', content: followUp }],
    });
    assert.equal(two.status, 200, await two.clone().text());
    const [rebuilt] = agents.sent.get(key)!;
    assert.ok(rebuilt.includes(`Visitor: ${first}`), 'the earlier question');
    assert.ok(rebuilt.includes(`Erik Lindqvist: ${reply}`), 'the earlier answer, under his name');
    assert.equal(askedOf(rebuilt), followUp, 'then the new message');
    assert.ok(rebuilt.indexOf(`Visitor: ${first}`) < rebuilt.indexOf(`You are asked: ${followUp}`), 'the conversation so far comes first');
    assert.equal(rebuilt.split(followUp).length, 2, 'the new message is said once');

    // The agent is held again: the next message goes as it was typed.
    const three = await v.post('/chat', {
      run: 'example', agentId: ERIK, leader: ARIA, conversation: 'conv-kept', message: 'Thank you.',
      history: [{ role: 'user', content: first }, { role: 'assistant', content: reply }],
    });
    assert.equal(three.status, 200);
    assert.equal(askedOf(agents.sent.get(key)![1]), 'Thank you.');
    assert.ok(!agents.sent.get(key)![1].includes('Visitor:'), 'an agent that is held is told no history again');
  }, serverWith(agents));
});

test("the hour's free messages come with every answer, and GET /rate-limit reads them without spending one", async () => {
  const agents = stubAgents();
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const before = await v.json<{ chat: { limit: number; remaining: number; resetAt: number } }>('/rate-limit');
    assert.deepEqual({ limit: before.chat.limit, remaining: before.chat.remaining }, { limit: 3, remaining: 3 });
    assert.ok(before.chat.resetAt > Date.now());
    assert.equal((await v.json<{ chat: { remaining: number } }>('/rate-limit')).chat.remaining, 3, 'a read spends none');

    const ask = () => v.post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, conversation: 'conv-limit', message: 'Hello.' });
    const one = await (await ask()).json() as { limit: number; remaining: number; resetAt: number };
    assert.deepEqual({ limit: one.limit, remaining: one.remaining }, { limit: 3, remaining: 2 });
    assert.ok(one.resetAt >= before.chat.resetAt, 'the hour it counts in');
    assert.equal((await v.json<{ chat: { remaining: number } }>('/rate-limit')).chat.remaining, 2);
    await ask();
    await ask();
    const refused = await ask();
    assert.equal(refused.status, 429);
    const refusal = await refused.json() as { code: string; limit: number; remaining: number; resetAt: number };
    assert.deepEqual({ code: refusal.code, limit: refusal.limit, remaining: refusal.remaining }, { code: 'limit_visitor', limit: 3, remaining: 0 });
    const after = await v.json<{ chat: { remaining: number; scope?: string } }>('/rate-limit');
    assert.deepEqual({ remaining: after.chat.remaining, scope: after.chat.scope }, { remaining: 0, scope: 'address' });
  }, serverWith(agents, { maxSimsPerDay: 5, env: { CHAT_RATE_LIMIT: '3' } }));
});

test('a saved run answers by its session id, and a run the store does not hold answers that it is gone', async () => {
  const agents = stubAgents();
  const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const frames = [
    sse('active_scenario', { id: record.scenarioId, name: record.scenario, settlementNoun: 'colony', populationNoun: 'colonists', runKey: 'run-of-the-saved-session', kind: 'pair' }),
    sse('status', { phase: 'parallel', actors: record.leaders }),
    ...record.events.map(event => sse('sim', event)),
    sse('complete', { timestamp: '2026-11-18T18:14:23.123Z' }),
  ];
  const SAVED = 'saved-run-of-this-test';
  const store = { held: true, failing: false, reads: 0 };
  const sessionStore = {
    getSession: async (id: string) => {
      if (store.failing) throw new Error('the session store cannot be read');
      store.reads += 1;
      return id === SAVED && store.held
        ? { meta: { id: SAVED, createdAt: 0 }, events: frames.map((frame, i) => ({ ts: i, sse: frame })), owner: null }
        : null;
    },
    listSessions: async () => [],
    existingIds: async (ids: readonly string[]) => {
      if (store.failing) throw new Error('the session store cannot be read');
      return new Set(ids.filter(id => id === SAVED && store.held));
    },
    count: async () => 0,
  };
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const res = await v.post('/chat', { run: SAVED, agentId: ERIK, leader: VOSS, message: 'How did it go under Dietrich Voss?' });
    assert.equal(res.status, 200, await res.clone().text());
    assert.equal((await res.json() as { run: string }).run, SAVED);
    const { profile, memories, opts } = agents.calls[0];
    assert.equal(profile.name, 'Erik Lindqvist');
    assert.equal(opts.leader, VOSS);
    assert.equal(opts.runKey, `chat:saved:${SAVED}`);
    assert.equal(opts.runEnded, true);
    assert.ok(memories.some(m => m.text.includes('Perchlorate Spike Suspected')), "Dietrich Voss's colony's turns");
    assert.equal(opts.roster?.length, 55);

    const gone = await v.post('/chat', { run: 'no-such-saved-run', agentId: ERIK, message: 'Hello?' });
    assert.equal(gone.status, 404);
    assert.deepEqual(await gone.json(), { error: 'This saved run is gone from the server.', code: 'run_gone' });

    const both = await v.post('/chat', { run: SAVED, runKey: 'some-live-run', agentId: ERIK, message: 'Hello?' });
    assert.equal(both.status, 400);
    for (const [bad, code] of [
      [{ run: 'not a run id!' }, 'bad_run'], [{ run: 'example', conversation: 'has spaces' }, 'bad_conversation'], [{ run: 7 }, 'bad_run'],
    ] as const) {
      const res400 = await v.post('/chat', { agentId: ERIK, message: 'Hello?', ...bad });
      assert.equal(res400.status, 400, JSON.stringify(bad));
      assert.equal((await res400.json() as { code: string }).code, code);
    }

    // The run is read from the store once and kept: a second question reads no session again.
    const again = await v.post('/chat', { run: SAVED, agentId: ERIK, leader: VOSS, message: 'And then?' });
    assert.equal(again.status, 200);
    assert.equal(store.reads, 2, 'one read for the saved run, one for the run the store does not hold');

    // A store that cannot be read is a failure to try again, never a run that is gone.
    store.failing = true;
    const outage = await v.post('/chat', { run: SAVED, agentId: ERIK, leader: VOSS, message: 'Still there?' });
    assert.equal(outage.status, 500);
    assert.notEqual((await outage.json() as { code?: string }).code, 'run_gone');
    store.failing = false;
    assert.equal((await v.post('/chat', { run: SAVED, agentId: ERIK, leader: VOSS, message: 'Back?' })).status, 200);

    // A run the store lets go answers no more, though the server had read it.
    store.held = false;
    const let_go = await v.post('/chat', { run: SAVED, agentId: ERIK, leader: VOSS, message: 'Anyone?' });
    assert.equal(let_go.status, 404);
    assert.equal((await let_go.json() as { code: string }).code, 'run_gone');
  }, serverWith(agents, { extra: { sessionStore } }));
});

test('someone who died is told the people of the turns they lived, never those who came after', async () => {
  // Under Aria Chen, Liam Nkomo is dead from turn 2, and Juno Osei is first listed at turn 5.
  const agents = stubAgents();
  await withVisitors(async ({ cookied }) => {
    const res = await cookied().post('/chat', { run: 'example', agentId: 'col-liam-nkomo', leader: ARIA, message: 'Who was with you?' });
    assert.equal(res.status, 200, await res.clone().text());
    const { opts, memories } = agents.calls[0];
    assert.deepEqual(opts.lived, { joinedTurn: 1, firstTurn: 1, diedTurn: 2 });
    assert.deepEqual([...new Set(memories.map(m => m.turn))], [1], 'he remembers turn 1 alone');
    const names = (opts.roster ?? []).map(entry => entry.name);
    assert.ok(names.includes('Liam Nkomo'), 'he is on the roster he is told');
    assert.ok(names.includes('Erik Lindqvist'), 'with the people of turn 1');
    assert.ok(!names.includes('Juno Osei'), 'and nobody first listed after he died');
    assert.equal(names.length, 30, 'the 30 people the colony began with');
  }, serverWith(agents));
});

test('an agent still being built when the visitor forgets their keys is sent nothing', async () => {
  let built!: () => void;
  const building = new Promise<void>(resolve => { built = resolve; });
  let started = 0;
  const sent: string[] = [];
  const chatAgent = async () => {
    started += 1;
    await building;
    return { isNew: true, model: 'stub-chat', session: { send: async (message: string) => { sent.push(message); return { text: 'An answer.', usage: {} }; } } };
  };
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const other = cookied();
    const asking = v.post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, conversation: 'conv-forgotten', message: 'What happened?', apiKey: 'visitor-model-key-fixture' });
    // One of the same visitor's on the server's own key, which nobody takes away.
    const onServerKey = v.post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, conversation: 'conv-server-key', message: 'Who was there?' });
    await waitFor(() => started === 2, 'both agents to be asked for', 10_000);
    assert.equal((await v.post('/forget-keys', {})).status, 200);
    built();
    const res = await asking;
    assert.equal(res.status, 409, await res.clone().text());
    assert.equal((await res.json() as { code: string }).code, 'keys_forgotten');
    assert.equal((await onServerKey).status, 200, "a question on the server's own key is answered");
    assert.equal(sent.length, 1, 'the agent built with the forgotten key was sent nothing');
    assert.match(sent[0], /Who was there\?/);

    // A request that begins after the keys were forgotten, and another visitor's, are answered.
    assert.equal((await v.post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, message: 'And now?' })).status, 200);
    assert.equal((await other.post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, message: 'And me?' })).status, 200);
    assert.equal(sent.length, 3);
  }, serverWith(stubAgents(), { extra: { chatAgent: chatAgent as unknown as ReturnType<typeof stubAgents>['chatAgent'] } }));
});

test("an answer that began before the hour turned carries the new hour's figures", async t => {
  let answer!: () => void;
  const answering = new Promise<void>(resolve => { answer = resolve; });
  let asked = false;
  const chatAgent = async () => ({
    isNew: true,
    model: 'stub-chat',
    session: { send: async () => { asked = true; await answering; return { text: 'An answer.', usage: {} }; } },
  });
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  try {
    await withVisitors(async ({ cookied }) => {
      const v = cookied();
      const before = await v.json<{ chat: { limit: number; remaining: number; resetAt: number } }>('/rate-limit');
      assert.equal(before.chat.remaining, 3);
      const asking = v.post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, message: 'What happened?' });
      while (!asked) await new Promise(resolve => setImmediate(resolve));
      // The message is counted in this hour; the hour turns while the model writes.
      t.mock.timers.setTime(before.chat.resetAt + 1_000);
      answer();
      const figures = await (await asking).json() as { limit: number; remaining: number; resetAt: number };
      assert.ok(figures.resetAt > before.chat.resetAt, 'the hour the figures are of is the new one');
      assert.deepEqual({ limit: figures.limit, remaining: figures.remaining }, { limit: 3, remaining: 3 }, 'none of the new hour is spent');
    }, serverWith(stubAgents(), { maxSimsPerDay: 5, env: { CHAT_RATE_LIMIT: '3' }, extra: { chatAgent: chatAgent as unknown as ReturnType<typeof stubAgents>['chatAgent'] } }));
  } finally {
    t.mock.timers.reset();
  }
});

test('the record is served to the page, and a copy that ships none says so', async () => {
  const agents = stubAgents();
  await withVisitors(async ({ base }) => {
    const res = await fetch(`${base}/chat-example-run.json`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^application\/json/);
    const served = await res.json() as typeof record;
    assert.equal(served.scenario, 'Mars Genesis');
    assert.deepEqual(served.leaders.map(leader => leader.name), [ARIA, VOSS]);
    assert.equal(served.events.length, record.events.length);
  }, serverWith(agents));

  await withVisitors(async ({ base, cookied }) => {
    assert.equal((await fetch(`${base}/chat-example-run.json`)).status, 404);
    const res = await cookied().post('/chat', { run: 'example', agentId: ERIK, message: 'Hello?' });
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'No example run ships with this copy.', code: 'no_example_run' });
  }, serverWith(agents, { extra: { chatExampleRunPath: `${RECORD_PATH}.absent` } }));
});

test('an answer says which of the records the model was given it drew on, and never one it was not given', async () => {
  const agents = stubAgents();
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const ask = (message: string) => v.post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, conversation: 'conv-sources', message });

    // The model names one record it was given, one of his records it was not given, and an id that is no record.
    agents.replies.push('We ran the full cycle anyway. It failed.\nDrew on: [t2-crisis-1], [t5-reaction-1], [t99-crisis-1]');
    const first = await (await ask('What happened to you at turn 2?')).json() as {
      reply: string; seconds: number; sources: Array<{ id: string; turn: number; year: number; kind: string; title: string; words: string; named: boolean }>;
    };
    assert.equal(first.reply, 'We ran the full cycle anyway. It failed.', 'the line that names the records leaves the answer');
    const sentFirst = agents.sent.get(agents.calls[0].key)![0];
    assert.deepEqual(givenOf(sentFirst), ['t2-crisis-1', 't2-department-1', 't2-department-2', 't2-department-3', 't2-decision-1']);
    assert.deepEqual(first.sources.map(source => source.id), givenOf(sentFirst), 'every record given, and no other');
    assert.deepEqual(first.sources.filter(source => source.named).map(source => source.id), ['t2-crisis-1']);
    assert.deepEqual(
      { turn: first.sources[0].turn, year: first.sources[0].year, kind: first.sources[0].kind, title: first.sources[0].title },
      { turn: 2, year: 2043, kind: 'crisis', title: 'Perchlorate in the Water Loop: Quiet Poison, Slow Fallout' },
    );
    assert.equal(typeof first.seconds, 'number');

    // Another question is given other records, and its answer holds those alone.
    agents.replies.push('The dose curve held.\nDrew on: [t5-reaction-1], [t2-crisis-1]');
    const second = await (await ask('What happened to you at turn 5?')).json() as typeof first;
    const sentSecond = agents.sent.get(agents.calls[0].key)![1];
    assert.deepEqual(second.sources.map(source => source.id), givenOf(sentSecond));
    assert.ok(second.sources.every(source => source.turn === 5));
    assert.deepEqual(second.sources.filter(source => source.named).map(source => source.id), ['t5-reaction-1']);

    // A reply that names nothing: every record given, none named.
    agents.replies.push('I would rather not say.');
    const third = await (await ask('What happened to you at turn 3?')).json() as typeof first;
    assert.equal(third.reply, 'I would rather not say.');
    assert.equal(third.sources.length, 5);
    assert.ok(third.sources.every(source => !source.named));
  }, serverWith(agents));
});


/** A streamed answer's events, in the order they came. */
async function eventsOf(res: Response): Promise<Array<{ event: string; data: any }>> {
  return (await res.text()).split('\n\n').filter(Boolean).map(frame => ({
    event: /^event: (.*)$/m.exec(frame)![1],
    data: JSON.parse(/^data: (.*)$/m.exec(frame)![1]),
  }));
}

/** An agent factory whose session streams its reply in the pieces given, each a part of the model's stream. */
function streamingAgent(parts: Array<{ type: string; text?: string; error?: Error }>) {
  const sent: string[] = [];
  const chatAgent = async () => ({
    isNew: true,
    model: 'stub-chat',
    session: {
      send: async () => {
        throw new Error('a session that streams is not asked for a whole reply');
      },
      stream: (message: string) => {
        sent.push(message);
        return {
          fullStream: (async function* () {
            for (const part of parts) yield part;
          })(),
          text: Promise.resolve(parts.map(part => part.text ?? '').join('')),
          usage: Promise.resolve({ totalTokens: 77, costUSD: 0 }),
          responseModel: Promise.resolve('stub-stream-model'),
        };
      },
    },
  });
  return { sent, chatAgent: chatAgent as unknown as ReturnType<typeof stubAgents>['chatAgent'] };
}

test('an answer asked for as it is written arrives as words and then whole, and the line that names its records is never among the words', async () => {
  // The naming line arrives split across two pieces of the stream.
  const streaming = streamingAgent(['We ran ', 'the full cycle anyway.\nIt failed.', '\n\nDrew', ' on: [t2-crisis-1], [t99-crisis-1]'].map(text => ({ type: 'text', text })));
  await withVisitors(async ({ cookied }) => {
    const res = await cookied().post('/chat', {
      run: 'example', agentId: ERIK, leader: ARIA, conversation: 'conv-stream', message: 'What happened to you at turn 2?', stream: true,
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^text\/event-stream/);
    const events = await eventsOf(res);
    const words = events.filter(entry => entry.event === 'words').map(entry => entry.data.text as string);
    assert.ok(words.length >= 2, 'the words arrive in pieces');
    assert.equal(words.join(''), 'We ran the full cycle anyway.\nIt failed.');
    assert.deepEqual(events.map(entry => entry.event).filter(name => name !== 'words'), ['answer'], 'one last event carries the whole answer');
    const answer = events[events.length - 1].data;
    assert.equal(answer.reply, 'We ran the full cycle anyway.\nIt failed.');
    assert.deepEqual(answer.sources.filter((source: { named: boolean }) => source.named).map((source: { id: string }) => source.id), ['t2-crisis-1']);
    assert.deepEqual(answer.aiAuthorship, { model: 'stub-stream-model', fields: ['reply'] });
    assert.equal(answer.usage.totalTokens, 77);
    assert.equal(typeof answer.seconds, 'number');
    assert.equal(answer.remaining, 29, "the hour's allowance rides the last event");
    assert.equal(askedOf(streaming.sent[0]), 'What happened to you at turn 2?');
  }, serverWith(stubAgents(), { maxSimsPerDay: 5, env: { CHAT_RATE_LIMIT: '30' }, extra: { chatAgent: streaming.chatAgent } }));
});

test('a session that cannot stream sends its whole reply as one piece of words', async () => {
  const agents = stubAgents();
  agents.replies.push('We ran the full cycle anyway.\nDrew on: [t2-crisis-1]');
  await withVisitors(async ({ cookied }) => {
    const res = await cookied().post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, message: 'What happened to you at turn 2?', stream: true });
    const events = await eventsOf(res);
    assert.deepEqual(events.map(entry => entry.event), ['words', 'answer']);
    assert.equal(events[0].data.text, 'We ran the full cycle anyway.');
    assert.equal(events[1].data.reply, 'We ran the full cycle anyway.');
  }, serverWith(agents));
});

test('a streamed answer that fails after its first words ends on an event that says so, in a fixed sentence', async () => {
  const streaming = streamingAgent([{ type: 'text', text: 'We ran ' }, { type: 'error', error: new Error('the provider hung up') }]);
  await withVisitors(async ({ cookied }) => {
    const res = await cookied().post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, message: 'What happened to you at turn 2?', stream: true });
    assert.equal(res.status, 200, 'the head went out before the model failed');
    const events = await eventsOf(res);
    assert.deepEqual(events.map(entry => entry.event), ['words', 'failed']);
    assert.equal(events[1].data.code, 'failed');
    assert.equal(events[1].data.error, 'The answer could not be finished.', 'a fixed sentence goes out');
    assert.doesNotMatch(JSON.stringify(events[1].data), /provider hung up/, "the provider's own error text stays on the server");
  }, serverWith(stubAgents(), { extra: { chatAgent: streaming.chatAgent } }));
});

test("a key of the visitor's its provider refuses is said as that, written or whole, with the provider's name and none of its words", async () => {
  const refusal = new Error('401 Incorrect API key provided: placeholder-ending-in-w7Qd');
  const refusing = async () => ({ isNew: true, model: 'stub-chat', session: { send: async () => { throw refusal; } } });
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const ask = (more: Record<string, unknown>) => v.post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, message: 'What happened to you at turn 2?', ...more });
    const words = { error: 'The provider refused your API key.', code: 'key_refused', provider: 'anthropic' };

    const whole = await ask({ anthropicKey: 'placeholder-visitor-key' });
    assert.equal(whole.status, 401);
    assert.deepEqual(await whole.json(), words);
    const written = await eventsOf(await ask({ anthropicKey: 'placeholder-visitor-key', stream: true }));
    assert.deepEqual(written, [{ event: 'failed', data: words }]);

    // On the server's own key it is no key of the visitor's.
    const servers = await eventsOf(await ask({ stream: true }));
    assert.equal(servers[0].data.code, 'failed');
  }, serverWith(stubAgents(), { extra: { chatAgent: refusing as unknown as ReturnType<typeof stubAgents>['chatAgent'] } }));
});

test('a streamed reply that holds nothing but the line that names its records ends on failed, not on an empty answer', async () => {
  const streaming = streamingAgent([{ type: 'text', text: 'Drew on: [t2-crisis-1]' }]);
  await withVisitors(async ({ cookied }) => {
    const res = await cookied().post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, message: 'What happened to you at turn 2?', stream: true });
    assert.equal(res.status, 200, 'the head went out before the model wrote');
    const events = await eventsOf(res);
    assert.deepEqual(events.map(entry => entry.event), ['failed'], 'no words and no answer: the line is the route\'s to read');
    assert.deepEqual(events[0].data, { error: 'The answer could not be finished.', code: 'failed' });
  }, serverWith(stubAgents(), { extra: { chatAgent: streaming.chatAgent } }));
});

test('a request refused before the model is asked is answered in JSON with its status, streamed or not', async () => {
  const agents = stubAgents();
  await withVisitors(async ({ cookied }) => {
    const res = await cookied().post('/chat', { run: 'example', agentId: 'col-nobody', leader: ARIA, message: 'Hello?', stream: true });
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type') ?? '', /^application\/json/);
    assert.deepEqual(await res.json(), { error: 'That person is not in this run.', code: 'person_not_in_run' });
    assert.equal(agents.calls.length, 0);
  }, serverWith(agents));
});

test("a hosted demo whose host holds no key refuses a chat on the host's key by name, and spends no message", async () => {
  const agents = stubAgents();
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const res = await v.post('/chat', { run: 'example', agentId: ERIK, leader: ARIA, message: 'What happened to you at turn 2?' });
    assert.equal(res.status, 503);
    const refusal = await res.json() as { error: string; code: string };
    assert.equal(refusal.code, 'host_closed');
    assert.match(refusal.error, /OpenAI/);
    assert.equal(agents.calls.length, 0, 'no agent was built');
    const limits = await v.json<{ chat: { limit: number; remaining: number } }>('/rate-limit');
    assert.equal(limits.chat.remaining, limits.chat.limit, "none of the hour's messages is spent");
  }, serverWith(agents, { maxSimsPerDay: 5, env: { PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '' } }));
});
