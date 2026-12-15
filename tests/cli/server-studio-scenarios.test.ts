/**
 * The server's work for Studio's scenario creator: the file a scenario was
 * made from, a visitor's own scenarios, Studio preparations and their
 * delete, saves that need a visitor cookie, knowledge named by reference,
 * the id in a link's redirect, and the digest a run records.
 *
 * Before: the only read of a scenario was Run's display projection, which
 * leaves out the world, the events, the effects and the knowledge; a
 * compile entered the catalog every visitor lists and its id answered 409
 * to its own maker; a save from a request with no cookie went under the one
 * anonymous visitor every such request shares; and a run's file named its
 * scenario's id and name alone.
 *
 * Every test goes through createMarsServer over HTTP with the scenario
 * files under scenarios/, a stub compiler that hands back the JSON it was
 * given with an empty hooks object, and a stub simulation runner, so no
 * model or network is called.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { heldRun, mars, readReplay, settingsBody, waitFor, withVisitors } from './helpers/run-server.js';
import { templateScenario } from './helpers/scenario-template.js';
import { scenarioSourceDigest, scenarioSourceDigestOf } from '../../src/engine/schema/index.js';
import type { ScenarioPackage } from '../../src/engine/types.js';
import type { Visitor } from './helpers/visitor.js';

type Json = Record<string, any>;

function scenarioFile(name: string): Json {
  return JSON.parse(readFileSync(new URL(`../../scenarios/${name}`, import.meta.url), 'utf-8')) as Json;
}

interface SourceAnswer { id: string; kind: string; digest: string; source: Json }
interface MineAnswer {
  visitor: boolean;
  limit: number;
  drafts: number;
  scenarios: Array<{ id: string; name: string; draft: boolean; prepared: boolean; savedAt?: string; preparedAt?: string }>;
}

/** The scenarios the stub compiler was handed, in order. */
function compileStub(handed: Json[]) {
  return async (json: Record<string, unknown>) => {
    handed.push(json as Json);
    return { ...json, hooks: {} } as unknown as ScenarioPackage;
  };
}

/** POST /compile as Studio sends it, read to its end. */
async function prepare(v: Visitor, scenario: Json): Promise<{ status: number; text: string }> {
  const res = await v.post('/compile', { scenario, studio: true, webSearch: false });
  return { status: res.status, text: await res.text() };
}

test('GET /scenario/source answers a built-in\'s own file and its digest; GET /scenario keeps answering Run\'s projection', async () => {
  await withVisitors(async ({ cookied, visitor }) => {
    const v = cookied();
    for (const [id, file] of [['mars-genesis', 'mars.json'], ['lunar-outpost', 'lunar.json'], ['atlas-lab', 'atlas-lab.json'], ['t2d-glp1-protocol', 't2d-glp1-protocol.json'], ['product-first-week', 'product-first-week.json']] as const) {
      const res = await v.get(`/scenario/source?id=${id}`);
      assert.equal(res.status, 200, id);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      const answer = await res.json() as SourceAnswer;
      const parsed = scenarioFile(file);
      assert.deepEqual(answer.source, parsed, `${id}: the source is ${file} as parsed`);
      assert.equal(answer.digest, await scenarioSourceDigest(parsed), `${id}: the digest is the file's`);
    }
    const projection = await v.json<Json>('/scenario?id=mars-genesis');
    assert.equal(projection.id, 'mars-genesis');
    assert.equal(projection.world, undefined, 'the projection still leaves out the world');
    assert.equal(projection.events, undefined, 'the projection still leaves out the events');

    assert.equal((await visitor().get('/scenario/source?id=no-such')).status, 404);
    assert.equal((await visitor().get('/scenario/source')).status, 400);
  });
});

test('a save or a Studio preparation with no visitor cookie answers 403 no_visitor and keeps nothing', async () => {
  const handed: Json[] = [];
  await withVisitors(async ({ visitor }) => {
    for (const round of [1, 2]) {
      const anonymous = visitor();
      const stored = await anonymous.post('/scenario/store', { scenario: templateScenario('cookieless-draft'), saveToDisk: false });
      assert.equal(stored.status, 403, `store ${round}`);
      assert.equal(((await stored.json()) as { error: string }).error, 'no_visitor');
      const mine = await anonymous.json<MineAnswer>('/scenarios/mine');
      assert.equal(mine.visitor, false);
      assert.deepEqual(mine.scenarios, [], `round ${round}: nothing of the first request is found`);
      assert.equal((await anonymous.get('/scenario/source?id=cookieless-draft')).status, 404);

      const prepared = await anonymous.post('/compile', { scenario: templateScenario('cookieless-prepared'), studio: true, webSearch: false });
      assert.equal(prepared.status, 403, `Studio preparation ${round}`);
      assert.equal(((await prepared.json()) as { error: string }).error, 'no_visitor');
    }
    assert.equal(handed.length, 0, 'nothing was compiled');
  }, { compileScenario: compileStub(handed) });
});

test('a Studio preparation is listed to its maker alone, opened by anyone who names it, prepared again by its maker, and taken from everyone else', async () => {
  const handed: Json[] = [];
  await withVisitors(async ({ cookied }) => {
    const maker = cookied();
    const other = cookied();
    const id = 'harbour-evacuation';
    const first = templateScenario(id);
    first.labels.name = 'Harbour Evacuation';

    const one = await prepare(maker, first);
    assert.equal(one.status, 200);
    assert.match(one.text, /event: complete/);

    const listedTo = async (v: Visitor) => (await v.json<{ scenarios: Array<{ id: string }> }>('/scenarios')).scenarios.some(row => row.id === id);
    assert.equal(await listedTo(maker), true, "the maker's list holds it");
    assert.equal(await listedTo(other), false, "another visitor's list does not");
    const opened = await other.get(`/scenario?id=${id}`);
    assert.equal(opened.status, 200, 'another visitor who names it opens it');
    assert.equal(((await opened.json()) as Json).labels.name, 'Harbour Evacuation');
    assert.equal((await other.post('/scenario/switch', { id })).status, 200, 'and picks it');

    const source = await other.json<SourceAnswer>(`/scenario/source?id=${id}`);
    assert.equal(source.kind, 'studio');
    assert.deepEqual(source.source, first, 'its source is the file as sent');
    assert.equal(source.digest, await scenarioSourceDigest(first));

    // The maker saves a draft beside it and prepares the same id again.
    const edited = { ...first, labels: { ...first.labels, name: 'Harbour Evacuation, second draft' } };
    assert.equal((await maker.post('/scenario/store', { scenario: edited, saveToDisk: false })).status, 200);
    assert.equal((await maker.json<SourceAnswer>(`/scenario/source?id=${id}`)).kind, 'draft', "the maker reads their own draft");
    const two = await prepare(maker, edited);
    assert.equal(two.status, 200, 'no 409 for its own maker');
    assert.match(two.text, /event: complete/);
    assert.equal(((await other.json<Json>(`/scenario?id=${id}`)).labels.name), 'Harbour Evacuation, second draft');

    // Another visitor's store or compile of the id is refused.
    assert.equal((await other.post('/scenario/store', { scenario: templateScenario(id), saveToDisk: false })).status, 409);
    assert.equal((await other.post('/compile', { scenario: templateScenario(id), webSearch: false })).status, 409);
    assert.equal((await prepare(other, templateScenario(id))).status, 409);
    assert.equal(handed.length, 2, 'two preparations compiled');

    const mine = await maker.json<MineAnswer>('/scenarios/mine');
    assert.equal(mine.visitor, true);
    assert.equal(mine.limit, 10);
    const row = mine.scenarios.find(entry => entry.id === id);
    assert.ok(row, "the maker's own list holds it");
    assert.equal(row.draft, true);
    assert.equal(row.prepared, true);
    assert.deepEqual((await other.json<MineAnswer>('/scenarios/mine')).scenarios, []);
  }, { compileScenario: compileStub(handed) });
});

test('DELETE /scenarios/mine deletes the visitor\'s own draft and preparation and nothing another visitor keeps', async () => {
  const handed: Json[] = [];
  await withVisitors(async ({ cookied, visitor }) => {
    const a = cookied();
    const b = cookied();
    const id = 'shared-draft-id';
    assert.equal((await a.post('/scenario/store', { scenario: templateScenario(id), saveToDisk: false })).status, 200);
    assert.equal((await b.post('/scenario/store', { scenario: templateScenario(id), saveToDisk: false })).status, 200);

    assert.equal((await visitor().get(`/scenarios/mine?id=${id}`, { method: 'DELETE' })).status, 403, 'no cookie, no delete');
    const deleted = await a.get(`/scenarios/mine?id=${id}`, { method: 'DELETE' });
    assert.equal(deleted.status, 200);
    assert.deepEqual(await deleted.json(), { deleted: id, draft: true, prepared: false });
    assert.equal((await a.json<MineAnswer>('/scenarios/mine')).scenarios.length, 0);
    assert.deepEqual((await b.json<MineAnswer>('/scenarios/mine')).scenarios.map(row => row.id), [id], "the other visitor's draft of the same id survives");
    assert.equal((await a.get(`/scenarios/mine?id=${id}`, { method: 'DELETE' })).status, 404, 'nothing left to delete');

    const preparedId = 'prepared-then-deleted';
    assert.equal((await prepare(a, templateScenario(preparedId))).status, 200);
    assert.equal((await b.get(`/scenario?id=${preparedId}`)).status, 200);
    assert.equal((await b.get(`/scenarios/mine?id=${preparedId}`, { method: 'DELETE' })).status, 404, "another visitor cannot delete it");
    const gone = await a.get(`/scenarios/mine?id=${preparedId}`, { method: 'DELETE' });
    assert.equal(gone.status, 200);
    assert.deepEqual(await gone.json(), { deleted: preparedId, draft: false, prepared: true });
    assert.equal((await b.get(`/scenario?id=${preparedId}`)).status, 404, 'the preparation is gone for everyone');
  }, { compileScenario: compileStub(handed) });
});

test('a Studio preparation of a file that names its knowledge by reference compiles with that bundle and keeps the file as sent', async () => {
  const handed: Json[] = [];
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    for (const [file, knowledgeFile] of [['mars.json', 'mars-knowledge.json'], ['lunar.json', 'lunar-knowledge.json']] as const) {
      const copy = { ...scenarioFile(file) };
      copy.id = `${copy.id}-copy`;
      copy.labels = { ...copy.labels, name: `${copy.labels.name} copy` };
      assert.equal(copy.knowledgeRef, knowledgeFile);
      const res = await prepare(v, copy);
      assert.equal(res.status, 200, res.text);
      const sent = handed[handed.length - 1];
      assert.equal(sent.knowledgeRef, undefined, `${file}: the compiler is not handed the reference`);
      assert.deepEqual(Object.keys(sent.knowledge.topics).sort(), Object.keys(scenarioFile(knowledgeFile).topics).sort(), `${file}: the compiler holds the topics of ${knowledgeFile}`);
      const source = await v.json<SourceAnswer>(`/scenario/source?id=${copy.id}`);
      assert.equal(source.source.knowledgeRef, knowledgeFile, `${file}: the source keeps its reference`);
      assert.equal(source.source.knowledge, undefined);
    }

    // Any compile of such a file is given the bundle, a Studio preparation or not.
    const plain = { ...scenarioFile('mars.json'), id: 'mars-genesis-plain-compile' };
    const compiled = await v.post('/compile', { scenario: plain, webSearch: false });
    assert.equal(compiled.status, 200);
    assert.match(await compiled.text(), /event: complete/);
    const sent = handed[handed.length - 1];
    assert.equal(sent.id, 'mars-genesis-plain-compile');
    assert.equal(sent.knowledgeRef, undefined);
    assert.deepEqual(sent.knowledge.categoryMapping, scenarioFile('mars-knowledge.json').categoryMapping, 'the kinds of event keep their topics');
  }, { compileScenario: compileStub(handed) });
});

test('the redirect of a scenario link carries pick= with the id beside its Set-Cookie', async () => {
  await withVisitors(async ({ visitor }) => {
    const picked = await visitor().get('/sim/scenario/atlas-lab', { redirect: 'manual' });
    assert.equal(picked.status, 302);
    assert.equal(picked.headers.get('location'), '/sim?tab=quickstart&pick=atlas-lab');
    assert.match(picked.headers.getSetCookie().join('\n'), /paracosm_scenario=atlas-lab;/);
    const unknown = await visitor().get('/sim/scenario/no-such-scenario', { redirect: 'manual' });
    assert.equal(unknown.headers.get('location'), '/sim?tab=quickstart', 'an id no scenario has is not carried');
  });
});

test('a run of a Studio preparation records the digest GET /scenario/source answers', async () => {
  const handed: Json[] = [];
  await withVisitors(async ({ cookied, launches }) => {
    const v = cookied();
    const id = 'digest-recording-station';
    assert.equal((await prepare(v, templateScenario(id))).status, 200);
    const { digest } = await v.json<SourceAnswer>(`/scenario/source?id=${id}`);
    const run = await v.post('/setup', { ...settingsBody(mars), scenarioId: id });
    assert.equal(run.status, 200, await run.text());
    const launch = await waitFor(() => launches[0], 'the run');
    assert.equal(launch.scenario?.id, id);
    assert.equal(scenarioSourceDigestOf(launch.scenario as object), digest);

    // A built-in's run records its file's digest.
    const marsRun = await cookied().post('/setup', settingsBody(mars));
    assert.equal(marsRun.status, 200);
    const marsLaunch = await waitFor(() => launches[1], "the built-in's run");
    assert.equal(scenarioSourceDigestOf(marsLaunch.scenario as object), await scenarioSourceDigest(scenarioFile('mars.json')));
  }, { compileScenario: compileStub(handed) });
});

test('a run starts at once: the digest is read without a wait', async () => {
  await withVisitors(async ({ cookied, launches }) => {
    const run = await cookied().post('/setup', settingsBody(mars));
    assert.equal(run.status, 200);
    // The runner was called before the answer went out.
    assert.equal(launches.length, 1);
    assert.match(String(scenarioSourceDigestOf(launches[0].scenario as object)), /^sha256:[0-9a-f]{64}$/);
  });
});

test('the id of a scenario file the package ships is no visitor\'s to compile or prepare, so its row opens the shipped file for everyone', async () => {
  const handed: Json[] = [];
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const other = cookied();
    // T2D + GLP-1 Care is in no catalog: its row in the start list opens its file.
    const id = 't2d-glp1-protocol';
    assert.equal((await prepare(v, templateScenario(id))).status, 409);
    assert.equal((await v.post('/compile', { scenario: templateScenario(id), webSearch: false })).status, 409);
    assert.equal(handed.length, 0, 'nothing was compiled');
    // A visitor's own stored copy under the id is theirs alone.
    assert.equal((await v.post('/scenario/store', { scenario: templateScenario(id), saveToDisk: false })).status, 200);
    assert.equal((await v.json<SourceAnswer>(`/scenario/source?id=${id}`)).kind, 'draft');
    // Studio's row of the built-in asks for the file every visitor sees, past the visitor's own draft.
    assert.deepEqual((await v.json<SourceAnswer>(`/scenario/source?id=${id}&shipped=1`)).source, scenarioFile('t2d-glp1-protocol.json'));
    assert.deepEqual((await other.json<SourceAnswer>(`/scenario/source?id=${id}`)).source, scenarioFile('t2d-glp1-protocol.json'));
  }, { compileScenario: compileStub(handed) });
});

test('an id a visitor is preparing in Studio is theirs until it is done: another visitor\'s store and compile of it answer 409', async () => {
  const handed: Json[] = [];
  let finish = () => {};
  const finished = new Promise<void>(resolve => { finish = resolve; });
  await withVisitors(async ({ cookied }) => {
    const maker = cookied();
    const other = cookied();
    const id = 'held-while-preparing';
    const first = prepare(maker, templateScenario(id));
    await waitFor(() => handed.length === 1, 'the preparation to start');
    assert.equal((await other.post('/scenario/store', { scenario: templateScenario(id), saveToDisk: false })).status, 409, 'a store');
    assert.equal((await other.post('/compile', { scenario: templateScenario(id), webSearch: false })).status, 409, 'a compile');
    finish();
    const done = await first;
    assert.equal(done.status, 200);
    assert.match(done.text, /event: complete/, 'the preparation keeps its id');
    assert.equal(handed.length, 1, 'only the maker\'s preparation compiled');
    assert.deepEqual((await other.json<MineAnswer>('/scenarios/mine')).scenarios, []);
  }, {
    compileScenario: async (json: Record<string, unknown>) => {
      handed.push(json as Json);
      await finished;
      return { ...json, hooks: {} } as unknown as ScenarioPackage;
    },
  });
});

test('a maker\'s delete waits only for a run in flight, and the id stays theirs to prepare again', async () => {
  const handed: Json[] = [];
  const held = heldRun();
  await withVisitors(async ({ cookied }) => {
    const maker = cookied();
    const other = cookied();
    const id = 'deleted-then-prepared-again';
    assert.equal((await prepare(maker, templateScenario(id))).status, 200);
    const run = await maker.post('/setup', { ...settingsBody(mars), scenarioId: id });
    assert.equal(run.status, 200, await run.text());
    const launch = await waitFor(() => held.runs[0], 'the run');
    assert.equal((await maker.get(`/scenarios/mine?id=${id}`, { method: 'DELETE' })).status, 409, 'a run in flight holds the delete');

    launch.release();
    await waitFor(() => launch.settled, 'the run to end');
    // The finished run stays held for its visitor; it does not hold the delete.
    const gone = await waitFor(async () => {
      const res = await maker.get(`/scenarios/mine?id=${id}`, { method: 'DELETE' });
      return res.status === 200 ? res : null;
    }, 'the delete once the run ended');
    assert.deepEqual(await gone.json(), { deleted: id, draft: false, prepared: true });

    assert.equal((await other.post('/compile', { scenario: templateScenario(id), webSearch: false })).status, 409, 'the id is no one else\'s for the month');
    assert.equal((await prepare(other, templateScenario(id))).status, 409);
    const again = await prepare(maker, templateScenario(id));
    assert.equal(again.status, 200, 'its maker prepares it again');
    assert.match(again.text, /event: complete/);
  }, { compileScenario: compileStub(handed), runner: held.runner });
});

test('a compile whose request is cut is told to stop and is not kept', async () => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  let handedSignal: AbortSignal | undefined;
  let started!: () => void;
  const compiling = new Promise<void>((resolve) => { started = resolve; });
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const id = 'stopped-preparation';
    const cut = new AbortController();
    // Stop in Studio's creator ends the request while the compile is at work.
    const request = v.get('/compile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario: templateScenario(id), studio: true, webSearch: false }),
      signal: cut.signal,
    }).then(res => res.text()).catch(() => undefined);
    await compiling;
    cut.abort();
    await request;
    await waitFor(() => handedSignal?.aborted, 'the compile to be told to stop');
    release();
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal((await v.get(`/scenario?id=${id}`)).status, 404, 'what was compiled is not kept');
    assert.deepEqual((await v.json<MineAnswer>('/scenarios/mine')).scenarios, []);
    // The id is free again: its maker prepares it afresh, and this time it is kept.
    assert.equal((await prepare(v, templateScenario(id))).status, 200);
    assert.equal((await v.get(`/scenario?id=${id}`)).status, 200);
  }, {
    compileScenario: async (json, options) => {
      const signal = (options as { signal?: AbortSignal }).signal;
      if (handedSignal === undefined) {
        handedSignal = signal;
        started();
        await held;
      }
      return { ...json, hooks: {} } as unknown as ScenarioPackage;
    },
  });
});

test('a run\'s first frame names the digest of the scenario source it plays, as GET /scenario/source answers it', async () => {
  const handed: Json[] = [];
  const held = heldRun();
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const id = 'first-frame-digest';
    assert.equal((await prepare(v, templateScenario(id))).status, 200);
    const { digest } = await v.json<SourceAnswer>(`/scenario/source?id=${id}`);
    const run = await v.post('/setup', { ...settingsBody(mars), scenarioId: id });
    assert.equal(run.status, 200, await run.text());
    await waitFor(() => held.runs[0], 'the run');
    const replay = await readReplay(v);
    assert.equal(replay[0]?.event, 'active_scenario');
    assert.equal(replay[0].data.id, id);
    assert.equal(replay[0].data.sourceDigest, digest);
  }, { compileScenario: compileStub(handed), runner: held.runner });
});

test('a run keeps the name and the version it started with when its scenario is renamed while it plays', async () => {
  const handed: Json[] = [];
  const held = heldRun();
  let played: ScenarioPackage | undefined;
  const token = 'rename-mid-run-token';
  // The server's own scenario folder, so a file it writes stays with this test.
  const scenarioDir = mkdtempSync(join(tmpdir(), 'paracosm-rename-mid-run-'));
  try {
    await withVisitors(async ({ cookied, base }) => {
      const v = cookied();
      const id = 'renamed-mid-run';
      // A compile of a file outside Studio: a Studio preparation takes no rename.
      const compiled = await v.post('/compile', { scenario: templateScenario(id), webSearch: false });
      assert.equal(compiled.status, 200);
      assert.match(await compiled.text(), /event: complete/);
      const before = await v.json<SourceAnswer>(`/scenario/source?id=${id}`);
      const run = await v.post('/setup', { ...settingsBody(mars), scenarioId: id });
      assert.equal(run.status, 200, await run.text());
      await waitFor(() => held.runs[0], 'the run');
      const name = played!.labels.name;

      const renamed = await fetch(`${base}/scenarios/${id}/rename`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token },
        body: JSON.stringify({ name: 'Another name' }),
      });
      assert.equal(renamed.status, 200, await renamed.text());
      const after = await v.json<SourceAnswer>(`/scenario/source?id=${id}`);
      assert.notEqual(after.digest, before.digest, 'the rename is a new version');
      assert.equal((after.source.labels as Json).name, 'Another name', 'the file answered carries the new name');
      assert.ok(readdirSync(scenarioDir, { recursive: true }).map(String).some(file => file.includes(id)), 'the new name holds after a restart');

      // The run in hand: its file reads the name and the digest of the scenario it was given.
      assert.equal(played!.labels.name, name);
      assert.equal(scenarioSourceDigestOf(played!), before.digest);
      assert.equal((await readReplay(v))[0].data.sourceDigest, before.digest);
    }, {
      env: { ADMIN_WRITE: 'true', ADMIN_TOKEN: token },
      scenarioDir,
      compileScenario: compileStub(handed),
      runner: (config, broadcast, scenario, signal) => {
        played = scenario;
        return held.runner(config, broadcast, scenario, signal);
      },
    });
  } finally {
    rmSync(scenarioDir, { recursive: true, force: true });
  }
});

test('a scenario prepared in Studio takes no rename: its name is its file\'s, and nothing is written to disk', async () => {
  const token = 'rename-studio-token';
  const scenarioDir = mkdtempSync(join(tmpdir(), 'paracosm-rename-studio-'));
  try {
    await withVisitors(async ({ cookied, base }) => {
      const v = cookied();
      const id = 'prepared-not-renamed';
      assert.equal((await prepare(v, templateScenario(id))).status, 200);
      const before = await v.json<SourceAnswer>(`/scenario/source?id=${id}`);
      const renamed = await fetch(`${base}/scenarios/${id}/rename`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token },
        body: JSON.stringify({ name: 'Another name' }),
      });
      assert.equal(renamed.status, 400);
      const refusal = await renamed.json() as { error: string; message: string };
      assert.equal(refusal.error, 'cannot_rename_studio_preparation');
      assert.equal(refusal.message, 'A scenario prepared in Studio takes its name from its file. Change its title in Studio, and Run prepares it again.');
      const after = await v.json<SourceAnswer>(`/scenario/source?id=${id}`);
      assert.equal(after.digest, before.digest);
      assert.equal((after.source.labels as Json).name, (before.source.labels as Json).name);
      assert.deepEqual(readdirSync(scenarioDir, { recursive: true }).map(String).filter(file => file.includes(id)), []);
    }, { env: { ADMIN_WRITE: 'true', ADMIN_TOKEN: token }, scenarioDir, compileScenario: compileStub([]) });
  } finally {
    rmSync(scenarioDir, { recursive: true, force: true });
  }
});

test('the maker\'s list says whether a preparation read a brief or a link besides its file', async () => {
  const handed: Json[] = [];
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    for (const [id, seed] of [['from-its-file', {}], ['from-a-brief', { seedText: 'A harbour town floods every spring.' }], ['from-a-blank', { seedText: '  ' }]] as const) {
      const res = await v.post('/compile', { scenario: templateScenario(id), studio: true, webSearch: false, ...seed });
      assert.match(await res.text(), /event: complete/);
    }
    const rows = (await v.json<{ scenarios: Array<{ id: string; grounded?: boolean }> }>('/scenarios/mine')).scenarios;
    assert.deepEqual(Object.fromEntries(rows.map(row => [row.id, row.grounded])), { 'from-its-file': undefined, 'from-a-brief': true, 'from-a-blank': undefined });
  }, { compileScenario: compileStub(handed) });
});

test('GET /schema/scenario-source.json answers the scenario source schema as a JSON Schema file', async () => {
  await withVisitors(async ({ visitor }) => {
    const res = await visitor().get('/schema/scenario-source.json');
    assert.equal(res.status, 200);
    assert.match(String(res.headers.get('content-type')), /^application\/schema\+json/);
    assert.equal(res.headers.get('access-control-allow-origin'), '*', 'an editor on another site reads it too');
    const schema = await res.json() as { title?: string; required?: string[] };
    assert.equal(schema.title, 'Paracosm scenario file');
    assert.ok(schema.required?.includes('id'));
    // An editor or a cache that adds a query to the address gets the same file.
    const queried = await visitor().get('/schema/scenario-source.json?v=2');
    assert.equal(queried.status, 200);
    assert.match(String(queried.headers.get('content-type')), /^application\/schema\+json/);
    assert.deepEqual(await queried.json(), schema);
  });
});

/** The `complete` event of a preparation's stream, as JSON. */
function completeOf(text: string): Json {
  const found = /event: complete\ndata: (.*)\n/.exec(text);
  assert.ok(found, `a complete event in ${text.slice(-300)}`);
  return JSON.parse(found[1]) as Json;
}

test('each Studio preparation of an id has a revision of its own, named in its complete event and in its maker\'s list', async () => {
  const handed: Json[] = [];
  await withVisitors(async ({ cookied }) => {
    const maker = cookied();
    const id = 'harbour-revisions';
    const file = templateScenario(id);
    // The same file prepared twice, as two tabs of one browser would with two briefs.
    const first = await maker.post('/compile', { scenario: file, studio: true, webSearch: false, seedText: 'A harbour town floods every spring.' });
    const one = completeOf(await first.text());
    const second = await maker.post('/compile', { scenario: file, studio: true, webSearch: false, seedText: 'A harbour town floods every autumn.' });
    const two = completeOf(await second.text());
    assert.equal(typeof one.revision, 'string');
    assert.equal(typeof two.revision, 'string');
    assert.notEqual(one.revision, two.revision, 'the second preparation of the id is another');
    const row = (await maker.json<{ scenarios: Array<{ id: string; revision?: string }> }>('/scenarios/mine')).scenarios.find(entry => entry.id === id);
    assert.equal(row?.revision, two.revision, 'the list names the preparation the server holds now');
    // A compile that is no Studio preparation names none.
    const plain = await maker.post('/compile', { scenario: templateScenario('harbour-not-studio'), webSearch: false });
    assert.equal(completeOf(await plain.text()).revision, undefined);
  }, { compileScenario: compileStub(handed) });
});

test('a pick that names a preparation\'s revision is refused once the id was prepared again, and the file\'s answer names its revision to its maker', async () => {
  await withVisitors(async ({ cookied }) => {
    const maker = cookied();
    const id = 'harbour-picked';
    const file = templateScenario(id);
    const one = completeOf((await prepare(maker, file)).text);
    const source = () => maker.json<SourceAnswer & { revision?: string }>(`/scenario/source?id=${id}`);
    assert.equal((await source()).revision, one.revision);
    assert.equal((await cookied().json<{ revision?: string }>(`/scenario/source?id=${id}`)).revision, undefined, 'another visitor reads none');
    assert.equal((await maker.post('/scenario/switch', { id, revision: one.revision })).status, 200);

    const two = completeOf((await prepare(maker, file)).text);
    assert.equal((await source()).revision, two.revision);
    const late = await maker.post('/scenario/switch', { id, revision: one.revision });
    assert.equal(late.status, 409);
    assert.equal(late.headers.get('set-cookie'), null, 'nothing is picked');
    assert.equal((await late.json() as { error: string }).error, 'changed');
    assert.equal((await maker.post('/scenario/switch', { id, revision: two.revision })).status, 200);
    // A pick that names no version picks the id as before.
    assert.equal((await maker.post('/scenario/switch', { id })).status, 200);
  }, { compileScenario: compileStub([]) });
});

test('a pick that names a built-in\'s digest is refused for any other digest', async () => {
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const { digest } = await v.json<SourceAnswer>('/scenario/source?id=mars-genesis&shipped=1');
    assert.equal((await v.post('/scenario/switch', { id: 'mars-genesis', digest })).status, 200);
    const other = await v.post('/scenario/switch', { id: 'mars-genesis', digest: `sha256:${'0'.repeat(64)}` });
    assert.equal(other.status, 409);
    assert.equal((await other.json() as { error: string }).error, 'changed');
  });
});
