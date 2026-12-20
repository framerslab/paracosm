/**
 * The staff channel of the hosted demo hears of each example run published
 * for the first time.
 *
 * - On the hosted demo with `PARACOSM_STAFF_POSTS_WEBHOOK_URL` set, the first
 *   check records the example runs already published and sends nothing.
 * - A run an admin pins after that is told in one message, with its replay
 *   link, tagging nobody; a visitor's own saved run is not told. At most one
 *   message goes out an hour, and a run is never told twice, after a restart
 *   too.
 * - A message links ten runs at most; runs past ten go out with the next
 *   message, so every run is told with its link.
 * - A message Discord refuses throws nothing and is logged by its kind alone,
 *   never with the webhook address, and its runs go out with the next one.
 * - Without the setting the server sends nothing and keeps no record.
 *
 * Every test goes through createMarsServer over HTTP with a stub runner, a
 * stub Discord and a stub clock, so no model and no network is called.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openSessionStore, type SessionStore } from '../../src/server/stores/session.js';
import {
  heldRun, mars, readReplay, settingsBody, startServer, waitFor, withVisitors,
  type Frame, type HeldLaunch, type RunServer,
} from './helpers/run-server.js';
import type { Visitor } from './helpers/visitor.js';

const TOKEN = 'staff-posts-test-admin-token';
const WEBHOOK = 'https://discord.com/api/webhooks/1234567890/staff-posts-test-webhook-token';
const HOSTED = { PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: 'host-openai-key-of-this-test', ADMIN_WRITE: 'true', ADMIN_TOKEN: TOKEN };
const HOUR = 60 * 60_000;
const SITE = 'https://paracosm.agentos.sh';

/**
 * A finished run is titled by a model call, and the server's boot compiles
 * the Digital Twin world; these stand in for both, so no model is called
 * whatever keys the shell holds.
 */
const NO_MODEL = { generateText: async () => ({ text: 'A saved run' }), getDigitalTwinWorld: async () => null };

const memoryStore = (): SessionStore => openSessionStore(':memory:', 10, { databaseOptions: { type: 'memory' } });

interface Sent { url: string; body: { content: string; allowed_mentions?: unknown } }

/** Stands in for Discord: keeps each message and answers with `status`. */
function discordStub() {
  const sent: Sent[] = [];
  let status = 204;
  const fetch = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)) as Sent['body'] });
    return new Response(null, { status });
  };
  return { sent, fetch, answer: (next: number) => { status = next; } };
}

/** The outcomes of the server's checks, in order, and a wait for the next one of a kind. */
function checks() {
  const seen: string[] = [];
  return {
    seen,
    onCheck: (outcome: string) => { seen.push(outcome); },
    /** Waits until `outcome` has been seen after the first `from` checks. */
    after: (from: number, outcome: string, what: string) => waitFor(() => seen.slice(from).includes(outcome), what, 5000),
  };
}

const oneTurn = () => ({ ...settingsBody(mars), turns: 1 });
const savedFrame = (frames: Frame[]) => frames.find(f => f.event === 'sim_saved');

/** Runs one turn as `v`, lets it finish and waits for its own save. */
async function runOnce(v: Visitor, held: { runs: HeldLaunch[] }, index: number): Promise<void> {
  const res = await v.post('/setup', oneTurn());
  assert.equal(res.status, 200, await res.text());
  const run = await waitFor(() => held.runs[index], `run ${index}`);
  run.release();
  await waitFor(() => run.settled, `run ${index} to finish`);
  const saved = await waitFor(async () => savedFrame(await readReplay(v)), `run ${index}'s save`);
  assert.equal(saved.data.status, 'saved', JSON.stringify(saved.data));
}

/** An admin pins their current run as an example every visitor may open, and gets its id. */
async function pin(admin: Visitor): Promise<string> {
  const res = await admin.get('/admin/sessions/save', { method: 'POST' });
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json() as { id: string }).id;
}

const replayLink = (id: string) => `${SITE}/sim?replay=${id}&tab=sim`;

test('each example run an admin publishes is told once, at most one message an hour, and none published before', async () => {
  const store = memoryStore();
  const before = await store.saveSession([], { scenarioName: 'Published before the staff channel' }, { pinned: true });
  const discord = discordStub();
  const seen = checks();
  let clock = Date.parse('2026-12-20T12:00:00.000Z');
  const held = heldRun();
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-staff-posts-'));
  const extra = {
    ...NO_MODEL,
    sessionStore: store,
    staffPosts: { fetch: discord.fetch, firstCheckMs: 0, checkEveryMs: 20, now: () => clock, onCheck: seen.onCheck },
  };
  const env = { ...HOSTED, PARACOSM_STAFF_POSTS_WEBHOOK_URL: WEBHOOK };
  let server: RunServer | null = null;
  try {
    server = await startServer({ appDir, runner: held.runner, env, extra });
    await seen.after(0, 'first-run', 'the first check');
    assert.equal(discord.sent.length, 0, 'the first check sends nothing');

    const admin = server.cookied({ 'X-Admin-Token': TOKEN });
    await runOnce(admin, held, 0);
    const first = await pin(admin);
    const mark = seen.seen.length;
    await seen.after(mark, 'waiting', 'a check within the hour of the first');
    assert.equal(discord.sent.length, 0, 'nothing goes out within the hour of the last message');

    clock += HOUR;
    const message = await waitFor(() => discord.sent[0], 'the message of the first example run', 5000);
    assert.equal(message.url, WEBHOOK);
    assert.match(message.body.content, /^\*\*New example run\*\*\n/);
    assert.ok(message.body.content.includes(replayLink(first)), message.body.content);
    assert.ok(!message.body.content.includes(before.id), 'a run published before the first check is not told');
    assert.deepEqual(message.body.allowed_mentions, { parse: [] }, 'the message tags nobody');

    // A second example within the hour waits for the hour to end, and then is told alone.
    await runOnce(admin, held, 1);
    const second = await pin(admin);
    const mark2 = seen.seen.length;
    await seen.after(mark2, 'waiting', 'a check within the hour of the last message');
    assert.equal(discord.sent.length, 1);
    clock += HOUR;
    const next = await waitFor(() => discord.sent[1], 'the message of the second example run', 5000);
    assert.ok(next.body.content.includes(replayLink(second)), next.body.content);
    assert.ok(!next.body.content.includes(first), 'a run told already is not told again');

    clock += 3 * HOUR;
    const mark3 = seen.seen.length;
    await seen.after(mark3, 'none', 'a check with nothing new');
    assert.equal(discord.sent.length, 2, 'nothing is told twice');
    const told = discord.sent.flatMap(s => [...s.body.content.matchAll(/sim\?replay=([^&)\s]+)/g)].map(m => m[1]));
    assert.deepEqual(told, [first, second], "each example once; the admin's own saved runs, which are not examples, are not told");

    await server.close();
    server = null;

    // After a restart the record holds: nothing is told again, and the check is not a first one.
    clock += HOUR;
    const restarted = checks();
    server = await startServer({ appDir, runner: held.runner, env, extra: { ...extra, staffPosts: { ...extra.staffPosts, onCheck: restarted.onCheck } } });
    await waitFor(() => restarted.seen.length >= 3, 'three checks after the restart', 5000);
    assert.equal(restarted.seen[0], 'none', 'the record of what was told outlives the process');
    assert.equal(discord.sent.length, 2);
  } finally {
    await server?.close();
    rmSync(appDir, { recursive: true, force: true });
  }
});

test('eleven example runs published within the hour: ten go out with their links, the eleventh with the next message', async () => {
  const store = memoryStore();
  const discord = discordStub();
  const seen = checks();
  let clock = Date.parse('2026-12-20T12:00:00.000Z');
  await withVisitors(async () => {
    await seen.after(0, 'first-run', 'the first check');
    // Pinned as an admin save pins: straight into the store the check reads.
    const ids: string[] = [];
    for (let i = 1; i <= 11; i++) {
      ids.push((await store.saveSession([], { scenarioName: `Example ${i}` }, { pinned: true })).id);
    }
    clock += HOUR;
    const first = await waitFor(() => discord.sent[0], 'the first message', 5000);
    const linked = (content: string) => [...content.matchAll(/sim\?replay=([^&)\s]+)/g)].map(m => m[1]);
    assert.deepEqual(linked(first.body.content), ids.slice(0, 10), first.body.content);
    clock += HOUR;
    const next = await waitFor(() => discord.sent[1], 'the message with the eleventh', 5000);
    assert.deepEqual(linked(next.body.content), [ids[10]], next.body.content);
    clock += HOUR;
    const mark = seen.seen.length;
    await seen.after(mark, 'none', 'a check with nothing new');
    assert.equal(discord.sent.length, 2);
  }, {
    env: { ...HOSTED, PARACOSM_STAFF_POSTS_WEBHOOK_URL: WEBHOOK },
    extra: { ...NO_MODEL, sessionStore: store, staffPosts: { fetch: discord.fetch, firstCheckMs: 0, checkEveryMs: 20, now: () => clock, onCheck: seen.onCheck } },
  });
});

test('a message Discord refuses throws nothing, is logged by its kind alone, and goes out with the next', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const discord = discordStub();
  const seen = checks();
  let clock = Date.parse('2026-12-20T12:00:00.000Z');
  const held = heldRun();
  await withVisitors(async (server) => {
    await seen.after(0, 'first-run', 'the first check');
    const admin = server.cookied({ 'X-Admin-Token': TOKEN });
    await runOnce(admin, held, 0);
    const id = await pin(admin);

    discord.answer(500);
    clock += HOUR;
    await seen.after(0, 'refused', 'the refused message');
    assert.equal(discord.sent.length, 1);
    const lines = warn.mock.calls.map(call => call.arguments.map(String).join(' ')).filter(line => line.includes('[staff-feed]'));
    assert.ok(lines.some(line => line.includes('HTTP 500')), `the refusal is logged by its kind: ${JSON.stringify(lines)}`);
    for (const line of lines) {
      // The address holds both its path and its token: a line with neither holds no address.
      assert.ok(!line.includes('staff-posts-test-webhook-token') && !line.includes('/api/webhooks/'), `no webhook address in the log: ${line}`);
    }
    assert.equal((await fetch(`${server.base}/health`)).status, 200, 'the server goes on answering');

    discord.answer(204);
    clock += HOUR;
    const again = await waitFor(() => discord.sent[1], 'the next message', 5000);
    assert.ok(again.body.content.includes(replayLink(id)), 'the refused run goes out with the next message');
  }, {
    runner: held.runner,
    env: { ...HOSTED, PARACOSM_STAFF_POSTS_WEBHOOK_URL: WEBHOOK },
    extra: { ...NO_MODEL, sessionStore: memoryStore(), staffPosts: { fetch: discord.fetch, firstCheckMs: 0, checkEveryMs: 20, now: () => clock, onCheck: seen.onCheck } },
  });
});

test('without the webhook setting the server sends nothing and keeps no record', async () => {
  const discord = discordStub();
  const seen = checks();
  const held = heldRun();
  await withVisitors(async (server) => {
    const admin = server.cookied({ 'X-Admin-Token': TOKEN });
    await runOnce(admin, held, 0);
    await pin(admin);
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.deepEqual(seen.seen, [], 'no check runs');
    assert.equal(discord.sent.length, 0);
    assert.equal(existsSync(join(server.appDir, 'data', 'staff-feed.db')), false, 'no record is opened');
  }, {
    runner: held.runner,
    env: { ...HOSTED, PARACOSM_STAFF_POSTS_WEBHOOK_URL: '' },
    extra: { ...NO_MODEL, sessionStore: memoryStore(), staffPosts: { fetch: discord.fetch, firstCheckMs: 0, checkEveryMs: 20, onCheck: seen.onCheck } },
  });
});
