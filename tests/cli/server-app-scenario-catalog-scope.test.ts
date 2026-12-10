/**
 * What may enter the catalog every visitor reads, and what stays a visitor's own.
 *
 * The catalog holds the built-in scenarios, the curated ones from the
 * scenarios folder and the compiled ones. A compile (POST /compile), a
 * Quickstart compile (POST /api/quickstart/compile-from-seed) and the boot
 * re-compile of saved drafts each wrote the catalog under the id the scenario
 * carried, so any of them could put another scenario in the place of one the
 * catalog already held, for every visitor.
 *
 * Now none of them replaces a catalog entry:
 * - POST /compile answers 409, before its stream starts and before the
 *   compiler is called, for an id the catalog holds, an id boot is still
 *   re-compiling, or an id another visitor holds in memory. Under a new id,
 *   or an id the caller alone stored in memory, it lands in the catalog.
 * - A Quickstart compile whose id is taken lands under the next free id
 *   (`<id>-2`, `<id>-3`).
 * - Boot leaves out a saved draft whose id the catalog already holds.
 *
 * The memory store (POST /scenario/store) keeps a visitor's own scenarios:
 * - GET /scenarios/:id answers for a visitor's own stored scenario.
 * - A stored id that enters the catalog leaves the memory store, so it no
 *   longer counts toward its visitor's 10 or the store's 100.
 * - One address holds at most 20 stored scenarios, whatever visitor ids it
 *   sends, and a stored scenario left unused for the idle time (24 hours by
 *   default) is dropped, so a full store does not stay full until a restart.
 * - On the hosted demo a run opened by its key (`/events?run=<key>`) carries
 *   the brief its visitor compiled to that visitor alone.
 *
 * Every test goes through createMarsServer over HTTP with a scenarios folder
 * of its own that holds scenarios/atlas-lab.json, one cookie jar per visitor,
 * a stub compiler that returns the JSON it is given and a stub simulation
 * runner, so no model or network is called.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atlasLab, mars, readScenario, readReplay, settingsBody, startServer, waitFor, type RunServer } from './helpers/run-server.js';
import type { Visitor } from './helpers/visitor.js';
import { compileScenario } from '../../src/engine/compiler/index.js';
import type { ScenarioPackage } from '../../src/engine/types.js';

/** The limits the server holds the memory store to. */
const PER_VISITOR = 10;
const PER_ADDRESS = 20;

/** A runnable scenario (the one tests/cli/server-app-scenario-store-memory.test.ts stores). */
const oceanStation = {
  id: 'stored-ocean-station',
  version: '1.0.0',
  engineArchetype: 'closed_turn_based_settlement',
  labels: { name: 'Deep Ocean Station', shortName: 'ocean', populationNoun: 'crew members', settlementNoun: 'station', currency: 'credits' },
  theme: { primaryColor: '#2563eb', accentColor: '#38bdf8', cssVariables: {} },
  setup: { defaultTurns: 6, defaultSeed: 321, defaultStartTime: 2048, defaultPopulation: 40, configurableSections: ['leaders'] },
  world: {
    metrics: {
      pressure: { id: 'pressure', label: 'Hull Pressure', unit: 'bar', type: 'number', initial: 1, min: 0, max: 5, category: 'metric' },
      morale: { id: 'morale', label: 'Morale', unit: '%', type: 'number', initial: 0.8, min: 0, max: 1, category: 'metric' },
    },
    capacities: {}, statuses: {}, politics: {}, environment: {},
  },
  departments: [
    { id: 'operations', label: 'Operations', role: 'Operations Lead', icon: 'O', defaultModel: 'gpt-5.4-mini', instructions: 'Coordinate station operations.' },
    { id: 'research', label: 'Research', role: 'Research Lead', icon: 'R', defaultModel: 'gpt-5.4-mini', instructions: 'Run scientific analysis.' },
  ],
  metrics: [{ id: 'pressure', label: 'Hull Pressure', source: 'metrics.pressure', format: 'number' }],
  events: [{ id: 'breach', label: 'Hull Breach', icon: '!', color: '#2563eb' }],
  effects: [{ id: 'ocean-category-effects', type: 'category_outcome', label: 'Ocean Category Effects', categoryDefaults: {} }],
  // Two leaders and two measures: what the scenario source schema asks of a stored or compiled scenario.
  presets: [{
    id: 'default',
    label: 'Default pair',
    leaders: [
      { name: 'Captain Ada Reyes', archetype: 'The Planner', hexaco: {}, instructions: '' },
      { name: 'Captain Sam Okafor', archetype: 'The Improviser', hexaco: {}, instructions: '' },
    ],
  }],
  ui: { headerMetrics: [{ id: 'population', format: 'number' }], tooltipFields: [], reportSections: ['crisis'], departmentIcons: {}, eventRenderers: {}, setupSections: ['leaders'] },
  knowledge: { topics: {}, categoryMapping: {} },
  policies: {
    toolForging: { enabled: true },
    liveSearch: { enabled: false, mode: 'off' },
    bulletin: { enabled: true },
    characterChat: { enabled: true },
    sandbox: { timeoutMs: 10000, memoryMB: 128 },
  },
  hooks: {},
};

/** The ocean station under another id and name. */
function station(id: string, name = `Station ${id}`) {
  return { ...oceanStation, id, labels: { ...oceanStation.labels, name } };
}

const TOKEN = 'catalog-scope-test-token';
const ADMIN_ENV = { ADMIN_WRITE: 'true', ADMIN_TOKEN: TOKEN };

interface Sandbox {
  api: RunServer;
  /** The server's scenarios folder: scenarios/atlas-lab.json and whatever the test saved. */
  scenarioDir: string;
  /** The id of every scenario the stub compiler was handed, in order. */
  compiles: string[];
}

interface SandboxOptions {
  env?: Record<string, string>;
  files?: string[];
  /** Saved compiled drafts put in `<scenarioDir>/compiled/` before the server starts; a greater age is an older file. */
  drafts?: Array<{ id: string; name: string; ageSeconds: number }>;
  /** Further createMarsServer options. */
  extra?: Record<string, unknown>;
}

/** A server whose scenarios folder is a temporary folder holding scenarios/atlas-lab.json. */
async function withCatalog(body: (box: Sandbox) => Promise<void>, options: SandboxOptions = {}): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), 'paracosm-catalog-scope-'));
  const scenarioDir = join(root, 'scenarios');
  mkdirSync(join(scenarioDir, 'compiled'), { recursive: true });
  for (const file of options.files ?? ['atlas-lab.json']) {
    copyFileSync(fileURLToPath(new URL(`../../scenarios/${file}`, import.meta.url)), join(scenarioDir, file));
  }
  const now = Math.floor(Date.now() / 1000);
  for (const { id, name, ageSeconds } of options.drafts ?? []) {
    // A draft an older compile saved: it names no leaders.
    const { hooks: _hooks, ...draft } = station(id, name);
    const file = join(scenarioDir, 'compiled', `${id}.json`);
    writeFileSync(file, JSON.stringify({ ...draft, presets: [], _persistMeta: { compiledAt: '2026-11-02T00:00:00.000Z', seedText: null } }));
    utimesSync(file, now - ageSeconds, now - ageSeconds);
  }
  const compiles: string[] = [];
  const api = await startServer({
    env: options.env,
    scenarioDir,
    // The compiler's answer is the JSON it was given, which every test sends runnable.
    compileScenario: async scenarioJson => {
      compiles.push(String(scenarioJson.id));
      return { ...scenarioJson, hooks: {} } as unknown as ScenarioPackage;
    },
    extra: options.extra,
  });
  try {
    await body({ api, scenarioDir, compiles });
  } finally {
    await api.close();
    rmSync(api.appDir, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
}

interface CatalogEntry {
  id: string;
  name: string;
  source: string;
  departments: number;
  turns?: number;
  leaders?: string[];
  summary?: string;
  fictionNote?: string;
}

async function catalog(v: Visitor): Promise<CatalogEntry[]> {
  return (await v.json<{ scenarios: CatalogEntry[] }>('/scenarios')).scenarios;
}

async function entry(v: Visitor, id: string): Promise<CatalogEntry | undefined> {
  return (await catalog(v)).find(e => e.id === id);
}

async function storedIds(v: Visitor): Promise<string[]> {
  return (await v.json<{ memoryScenarios: string[] }>('/admin-config')).memoryScenarios;
}

function store(v: Visitor, scenario: unknown): Promise<Response> {
  return v.post('/scenario/store', { scenario, saveToDisk: false });
}

/** POST /compile, as the editor sends it. */
function compile(v: Visitor, scenario: unknown): Promise<Response> {
  return v.post('/compile', { scenario, webSearch: false });
}

async function errorOf(res: Response): Promise<string> {
  return ((await res.json()) as { error: string }).error;
}

/** A seed long enough for the Quickstart compile (200 characters at least) that carries `marker`. */
function seed(marker: string): string {
  return `${marker}: a settlement brief written for the catalog scope tests. `.repeat(5);
}

/** Starts a Quickstart compile and polls it to the end, as the page does. */
async function quickstartCompile(v: Visitor, seedText: string): Promise<string> {
  const started = await v.post('/api/quickstart/compile-from-seed', { seedText });
  assert.ok(started.status === 202 || started.status === 200, `compile-from-seed: ${started.status}`);
  const { jobId } = await started.json() as { jobId: string };
  return waitFor(async () => {
    const res = await v.post('/api/quickstart/compile-from-seed/status', { jobId });
    const body = await res.json() as { status: string; scenarioId?: string; error?: string };
    assert.notEqual(body.status, 'error', `the compile failed: ${body.error}`);
    return body.status === 'done' ? body.scenarioId : null;
  }, 'the Quickstart compile to finish', 5000);
}

test('catalog facts follow the resolved visitor row', async () => {
  const summaries = {
    'lunar.json': "A crew at the Moon's south pole. Two commanders decide how hard to push.",
    'submarine.json': 'A research station on the sea floor. Two captains weigh discovery against safety.',
    'mars.json': 'Two leaders decide how a Mars colony uses its people and supplies.',
    'atlas-lab.json': 'Two lab directors decide whether a new model is ready to release.',
    'corporate-quarterly.json': 'Two executives decide when to hire, cut costs and ship products.',
    'dual-superintelligence-council.json': 'A council weighs whether to expand the work of two AI systems or keep them under tighter control.',
    't2d-glp1-protocol.json': 'Two fictional doctors follow one patient over two years.',
  };
  const files = Object.keys(summaries);

  await withCatalog(async ({ api }) => {
    const a = api.cookied();
    const b = api.cookied();
    await waitFor(() => entry(a, 'sparse-station'), 'the compiled row');
    const twinFile = 't2d-glp1-protocol.json';
    const twinDraft = JSON.parse(readFileSync(new URL(`../../scenarios/${twinFile}`, import.meta.url), 'utf8'));
    assert.equal(await entry(a, twinDraft.id), undefined, 'the uncompiled Digital Twin stays out of the catalog');
    const twin = await compileScenario(twinDraft, { cache: false, generateText: async () => 'not a hook' });
    assert.equal((await store(a, twin)).status, 200);
    assert.equal(await entry(b, twin.id), undefined, 'the compiled copy is visible to its visitor alone');

    const shared = await catalog(a);
    for (const [file, summary] of Object.entries(summaries)) {
      const row = shared.find(e => e.id === readScenario(file).id);
      assert.ok(row, file);
      assert.equal(row.summary, summary, file);
    }
    const lunar = readScenario('lunar.json');
    const lunarRow = shared.find(e => e.id === lunar.id);
    assert.ok(lunarRow);
    assert.equal(lunarRow.turns, 8);
    assert.equal(lunarRow.departments, 5);
    const ocean = readScenario('submarine.json');
    assert.equal(shared.find(row => row.id === ocean.id)?.departments, 5);
    assert.deepEqual(lunarRow.leaders, lunar.presets[0].leaders.map(leader => leader.name));
    assert.equal(shared.find(row => row.id === 'corporate-quarterly')?.fictionNote, 'Fiction. Not financial advice.');
    assert.equal(shared.find(row => row.id === 't2d-glp1-protocol')?.fictionNote, 'Fiction. Not medical advice.');
    const old = shared.find(row => row.id === 'sparse-station');
    assert.ok(old);
    assert.equal(old.source, 'compiled');
    assert.deepEqual(old.leaders, []);
    assert.equal(Object.hasOwn(old, 'summary'), false);
    assert.equal(Object.hasOwn(old, 'fictionNote'), false);

    const id = 'two-visitor-station';
    const first = lunar.presets[0].leaders[0];
    const variants = [
      { visitor: a, name: 'Northern station', summary: 'Northern crew.', fictionNote: 'A fictional station.', turns: 4, leaders: ['North One', 'North Two'] },
      { visitor: b, name: 'Southern station', summary: undefined, fictionNote: 'Another fictional station.', turns: 7, leaders: ['South One', 'South Two', 'South Three'] },
    ];
    for (const row of variants) {
      const own = station(id, row.name);
      const response = await store(row.visitor, {
        ...own,
        labels: { ...own.labels, summary: row.summary, fictionNote: row.fictionNote },
        setup: { ...own.setup, defaultTurns: row.turns },
        presets: [{ leaders: row.leaders.map(name => ({ ...first, name })) }],
      });
      assert.equal(response.status, 200);
    }
    // A summary that is not text, or a leader with no name, is refused by
    // the scenario source schema and changes nothing either visitor sees.
    const malformed = station(id, 'Malformed station');
    const refused = await store(b, {
      ...malformed,
      labels: { ...malformed.labels, summary: 123 },
      presets: [{ leaders: [{ ...first, name: 'South One' }, { ...first, name: 0 }] }],
    });
    assert.equal(refused.status, 422);
    assert.deepEqual(
      ((await refused.json()) as { problems: Array<{ path: string }> }).problems.map(p => p.path).sort(),
      ['labels.summary', 'presets.0.leaders.1.name'],
    );
    assert.equal((await a.post('/scenario/switch', { id })).status, 200);
    for (const expected of variants) {
      const response = await expected.visitor.get('/scenarios');
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.headers.get('vary'), 'Cookie');
      const answer = await response.json() as { scenarios: CatalogEntry[]; active: string };
      assert.equal(answer.active, expected.visitor === a ? id : mars.id);
      const own = answer.scenarios.filter(row => row.id === id);
      assert.equal(own.length, 1);
      assert.equal(own[0].source, 'memory');
      assert.equal(own[0].name, expected.name);
      assert.equal(own[0].turns, expected.turns);
      assert.deepEqual(own[0].leaders, expected.leaders);
      assert.equal(own[0].fictionNote, expected.fictionNote);
      if (typeof expected.summary === 'string') assert.equal(own[0].summary, expected.summary);
      else assert.equal(Object.hasOwn(own[0], 'summary'), false);
    }

    // An older compile wrote the first preset's leaders as `actors`; Start runs them, so the row names them.
    const legacy = station('legacy-actors-station', 'Legacy station');
    assert.equal((await store(a, {
      ...legacy,
      presets: [{ id: 'legacy', label: 'Legacy', actors: [{ ...first, name: 'Legacy One' }, { ...first, name: 'Legacy Two' }] }],
    })).status, 200);
    assert.deepEqual((await entry(a, 'legacy-actors-station'))?.leaders, ['Legacy One', 'Legacy Two']);
  }, {
    files,
    env: { PARACOSM_HOSTED_DEMO: 'true', PARACOSM_PLATFORM_API: '' },
    drafts: [{ id: 'sparse-station', name: 'Sparse Station', ageSeconds: 10 }],
  });

  for (const PARACOSM_PLATFORM_API of ['', 'true']) {
    await withCatalog(async ({ api }) => {
      const v = api.cookied();
      assert.equal((await store(v, oceanStation)).status, 200);
      const rows = await catalog(v);
      assert.ok(rows.some(row => row.id === oceanStation.id));
      assert.ok(rows.some(row => row.id === mars.id));
      for (const row of rows) {
        for (const field of ['turns', 'leaders', 'summary', 'fictionNote']) {
          assert.equal(Object.hasOwn(row, field), false, `${row.id}: ${field}`);
        }
      }
    }, { files, env: { PARACOSM_HOSTED_DEMO: '', PARACOSM_PLATFORM_API } });
  }
});

test('a compile under the id of a built-in or a curated scenario is refused before it starts and changes nothing anyone sees or runs', async () => {
  await withCatalog(async ({ api, scenarioDir, compiles }) => {
    const a = api.cookied();
    const b = api.cookied();
    const cookieless = api.visitor();
    for (const [who, author] of [['a visitor', a], ['a caller with no cookie', cookieless]] as const) {
      for (const id of [mars.id, atlasLab.id]) {
        const res = await compile(author, station(id, 'Replaced'));
        assert.equal(res.status, 409, `${who} compiling ${id}: ${res.status}`);
        assert.match(res.headers.get('content-type') ?? '', /application\/json/, 'the refusal is JSON, not a stream');
        assert.match(await errorOf(res), new RegExp(`"${id}" is taken on this server`));
      }
    }
    assert.deepEqual(compiles, [], 'no refused compile reached the compiler');

    for (const [who, reader] of [['A', a], ['B', b], ['a caller with no cookie', cookieless]] as const) {
      const entries = await catalog(reader);
      assert.equal(entries.find(e => e.id === mars.id)?.name, 'Mars Genesis', `${who}'s catalog`);
      assert.equal(entries.find(e => e.id === mars.id)?.source, 'builtin', `${who}'s catalog`);
      assert.equal(entries.find(e => e.id === atlasLab.id)?.name, 'Atlas Lab', `${who}'s catalog`);
      assert.equal(entries.find(e => e.id === atlasLab.id)?.source, 'disk', `${who}'s catalog`);
      assert.equal(entries.filter(e => e.name === 'Replaced').length, 0, `${who}'s catalog`);
    }

    // A built-in stays a built-in: it takes no rename and nothing is saved under its id.
    // A rename takes the admin credential first, so a visitor's is refused
    // before the built-in check, and the admin's is refused by it.
    const visitorRename = await a.post(`/scenarios/${mars.id}/rename`, { name: 'Renamed' });
    assert.equal(visitorRename.status, 401, 'a rename without the admin credential');
    const rename = await fetch(`${api.base}/scenarios/${mars.id}/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Token': TOKEN },
      body: JSON.stringify({ name: 'Renamed' }),
    });
    assert.equal(rename.status, 400);
    assert.equal(await errorOf(rename), 'cannot_rename_non_compiled');
    assert.equal(existsSync(join(scenarioDir, 'compiled', `${mars.id}.json`)), false, 'no compiled draft saved under the built-in id');

    // B runs the built-in by its id and gets the built-in.
    const run = await b.post('/setup', settingsBody(mars));
    assert.equal(run.status, 200);
    assert.equal((await waitFor(() => api.launches[0], "B's run")).scenario?.labels.name, 'Mars Genesis');
  }, { env: ADMIN_ENV });
});

test('at boot a saved compiled draft under the id of a built-in or a curated scenario is left out, and that scenario stays', async () => {
  await withCatalog(async ({ api, compiles }) => {
    const reader = api.cookied();
    // Boot compiles newest first, so the kept draft, the oldest, lands last.
    await waitFor(async () => (await entry(reader, 'kept-station')) ?? null, 'the kept draft to load', 5000);
    const entries = await catalog(reader);
    assert.equal(entries.find(e => e.id === mars.id)?.name, 'Mars Genesis');
    assert.equal(entries.find(e => e.id === mars.id)?.source, 'builtin');
    assert.equal(entries.find(e => e.id === atlasLab.id)?.name, 'Atlas Lab');
    assert.equal(entries.find(e => e.id === atlasLab.id)?.source, 'disk');
    assert.equal(entries.find(e => e.id === 'kept-station')?.name, 'Kept Station');
    assert.equal(entries.find(e => e.id === 'kept-station')?.source, 'compiled');
    assert.deepEqual(compiles, ['kept-station'], 'the drafts left out were not compiled');
  }, {
    drafts: [
      { id: mars.id, name: 'Replaced Mars', ageSeconds: 10 },
      { id: atlasLab.id, name: 'Replaced Atlas', ageSeconds: 20 },
      { id: 'kept-station', name: 'Kept Station', ageSeconds: 30 },
    ],
  });
});

test('a Quickstart compile whose id is taken lands under an id of its own and replaces nothing', async () => {
  const compiled: Record<string, { id: string; name: string }> = {
    'scope-marker-mars': { id: mars.id, name: 'Seeded Mars' },
    'scope-marker-tide-one': { id: 'tidal-station', name: 'Tidal One' },
    'scope-marker-tide-two': { id: 'tidal-station', name: 'Tidal Two' },
  };
  await withCatalog(async ({ api, scenarioDir }) => {
    const a = api.cookied();
    const b = api.cookied();

    // The compiled scenario carries a built-in's id.
    const seeded = await quickstartCompile(a, seed('scope-marker-mars'));
    assert.equal(seeded, `${mars.id}-2`);
    assert.equal((await entry(b, mars.id))?.name, 'Mars Genesis');
    assert.equal((await entry(b, mars.id))?.source, 'builtin');
    assert.equal((await entry(b, seeded))?.name, 'Seeded Mars');
    assert.equal((await entry(b, seeded))?.source, 'compiled');
    assert.equal((await a.json<{ id: string }>('/scenario')).id, seeded, 'the compiled scenario is its visitor\'s pick');
    assert.equal(existsSync(join(scenarioDir, 'compiled', `${mars.id}.json`)), false, 'nothing saved under the built-in id');
    assert.equal(existsSync(join(scenarioDir, 'compiled', `${seeded}.json`)), true, 'the compiled draft is saved under its own id');

    // Two visitors' compiles carry one id: the second takes the next free id.
    assert.equal(await quickstartCompile(a, seed('scope-marker-tide-one')), 'tidal-station');
    assert.equal(await quickstartCompile(b, seed('scope-marker-tide-two')), 'tidal-station-2');
    assert.equal((await entry(a, 'tidal-station'))?.name, 'Tidal One');
    assert.equal((await entry(a, 'tidal-station-2'))?.name, 'Tidal Two');
    const run = await a.post('/setup', { ...settingsBody(mars), scenarioId: 'tidal-station' });
    assert.equal(run.status, 200);
    assert.equal((await waitFor(() => api.launches[0], "A's run")).scenario?.labels.name, 'Tidal One');

    // The same brief again is the same scenario, under the id it already has.
    assert.equal(await quickstartCompile(b, seed('scope-marker-tide-one')), 'tidal-station');
    assert.equal((await catalog(b)).filter(e => e.id.startsWith('tidal-station')).length, 2);
  }, {
    extra: {
      compileFromSeed: async (input: { seedText: string }) => {
        const marker = Object.keys(compiled).find(key => input.seedText.includes(key));
        assert.ok(marker, 'a seed of this test');
        return station(compiled[marker].id, compiled[marker].name) as unknown as ScenarioPackage;
      },
    },
  });
});

test('a Quickstart compile whose long id is taken lands under an id the Quickstart routes still take', async () => {
  // A Quickstart compile takes a draft id of up to 64 characters, and the
  // routes the page calls next with the id it landed under (generate-actors,
  // ground-scenario) take a scenarioId of at most 64 characters as well.
  const QUICKSTART_ID_MAX = 64;
  const longId = `${'long-station-'.repeat(4)}abcdefghijkl`;
  assert.equal(longId.length, QUICKSTART_ID_MAX);
  const compiled: Record<string, string> = {
    'scope-long-one': 'Long One',
    'scope-long-two': 'Long Two',
    'scope-long-three': 'Long Three',
  };
  await withCatalog(async ({ api }) => {
    const a = api.cookied();
    const b = api.cookied();
    assert.equal(await quickstartCompile(a, seed('scope-long-one')), longId);

    const landed: string[] = [];
    for (const [v, marker] of [[b, 'scope-long-two'], [a, 'scope-long-three']] as const) {
      const id = await quickstartCompile(v, seed(marker));
      assert.ok(id.length <= QUICKSTART_ID_MAX, `${id} is ${id.length} characters`);
      assert.match(id, /^[a-z0-9-]+$/);
      assert.equal((await entry(v, id))?.name, compiled[marker]);
      assert.equal((await v.json<{ name: string }>(`/scenarios/${id}`)).name, compiled[marker]);
      landed.push(id);
    }
    assert.equal(new Set([longId, ...landed]).size, 3, 'each compile has an id of its own');
    assert.equal((await entry(b, longId))?.name, 'Long One');
  }, {
    extra: {
      compileFromSeed: async (input: { seedText: string }) => {
        const marker = Object.keys(compiled).find(key => input.seedText.includes(key));
        assert.ok(marker, 'a seed of this test');
        return station(longId, compiled[marker]) as unknown as ScenarioPackage;
      },
    },
  });
});

test("a compile under an id another visitor's compile or stored scenario already uses is refused, and what that visitor runs stays", async () => {
  await withCatalog(async ({ api, compiles }) => {
    const a = api.cookied();
    const b = api.cookied();

    // A new id lands in the catalog for every visitor.
    const first = await compile(a, station('tide-station', 'Compiled by A'));
    assert.equal(first.status, 200);
    assert.match(await first.text(), /event: complete/);
    assert.equal((await entry(b, 'tide-station'))?.name, 'Compiled by A');
    assert.equal((await entry(b, 'tide-station'))?.source, 'compiled');

    // Another visitor's compile under that id is refused; so is its author's second one.
    for (const [who, author] of [['B', b], ['A', a]] as const) {
      const again = await compile(author, station('tide-station', `Recompiled by ${who}`));
      assert.equal(again.status, 409, `${who} compiling tide-station again: ${again.status}`);
      assert.match(await errorOf(again), /"tide-station" is taken on this server/);
    }
    assert.equal((await entry(a, 'tide-station'))?.name, 'Compiled by A');
    const aRun = await a.post('/setup', { ...settingsBody(mars), scenarioId: 'tide-station' });
    assert.equal(aRun.status, 200);
    assert.equal((await waitFor(() => api.launches[0], "A's run")).scenario?.labels.name, 'Compiled by A');

    // An id another visitor holds in memory is taken too.
    assert.equal((await store(b, station('reef-station', "B's Reef"))).status, 200);
    const overStored = await compile(a, station('reef-station', "A's Reef"));
    assert.equal(overStored.status, 409);
    assert.match(await errorOf(overStored), /"reef-station" is taken on this server/);
    assert.equal(await entry(a, 'reef-station'), undefined, "A's catalog");
    const bRun = await b.post('/setup', { ...settingsBody(mars), scenarioId: 'reef-station' });
    assert.equal(bRun.status, 200);
    assert.equal((await waitFor(() => api.launches[1], "B's run")).scenario?.labels.name, "B's Reef");

    // The visitor who stored it can compile it: it leaves their memory store for the catalog.
    const own = await compile(b, station('reef-station', "B's Compiled Reef"));
    assert.equal(own.status, 200);
    assert.match(await own.text(), /event: complete/);
    assert.equal((await entry(a, 'reef-station'))?.name, "B's Compiled Reef");
    assert.equal((await entry(a, 'reef-station'))?.source, 'compiled');
    assert.deepEqual(await storedIds(b), []);
    assert.deepEqual(compiles, ['tide-station', 'reef-station'], 'no refused compile reached the compiler');
  });
});

test('a visitor reads the detail of a scenario they stored, and no one else does', async () => {
  await withCatalog(async ({ api }) => {
    const a = api.cookied();
    const b = api.cookied();
    assert.equal((await store(a, oceanStation)).status, 200);
    assert.equal((await entry(a, oceanStation.id))?.source, 'memory');

    const own = await a.get(`/scenarios/${oceanStation.id}`);
    assert.equal(own.status, 200);
    assert.equal(own.headers.get('cache-control'), 'no-store');
    assert.equal(own.headers.get('vary'), 'Cookie');
    const detail = await own.json() as { id: string; name: string; source: string; departments: Array<{ id: string }> };
    assert.equal(detail.id, oceanStation.id);
    assert.equal(detail.name, 'Deep Ocean Station');
    assert.equal(detail.source, 'memory');
    assert.deepEqual(detail.departments.map(d => d.id), ['operations', 'research']);

    assert.equal((await b.get(`/scenarios/${oceanStation.id}`)).status, 404);
    assert.equal((await api.visitor().get(`/scenarios/${oceanStation.id}`)).status, 404);
    // A catalog scenario still answers for everyone.
    assert.equal((await b.json<{ source: string }>(`/scenarios/${atlasLab.id}`)).source, 'disk');
  });
});

test('a stored id that enters the shared catalog leaves the memory store and no longer counts', async () => {
  await withCatalog(async ({ api }) => {
    const a = api.cookied();
    const admin = api.visitor({}, { 'X-Admin-Token': TOKEN });
    for (let i = 0; i < PER_VISITOR; i += 1) {
      assert.equal((await store(a, station(`a-s${i}`))).status, 200, `store ${i}`);
    }
    assert.equal((await store(a, station('a-one-more'))).status, 507);

    // The admin saves a scenario to disk under an id A stored.
    const saved = await admin.post('/scenario/store', { scenario: station('a-s0', 'Curated'), saveToDisk: true });
    assert.equal(saved.status, 200);
    assert.equal((await entry(a, 'a-s0'))?.name, 'Curated');
    assert.equal((await entry(a, 'a-s0'))?.source, 'disk');
    assert.equal((await storedIds(a)).includes('a-s0'), false);
    assert.equal((await storedIds(a)).length, PER_VISITOR - 1);
    assert.equal((await store(a, station('a-new-1'))).status, 200, 'the freed place takes a new scenario');

    // A compiles one of their own stored ids.
    const compiled = await compile(a, station('a-s1', 'Compiled'));
    assert.equal(compiled.status, 200);
    assert.match(await compiled.text(), /event: complete/);
    assert.equal((await entry(a, 'a-s1'))?.source, 'compiled');
    assert.equal((await storedIds(a)).includes('a-s1'), false);
    assert.equal((await store(a, station('a-new-2'))).status, 200, 'the freed place takes a new scenario');

    // The count is exact: A holds 10 again.
    assert.equal((await storedIds(a)).length, PER_VISITOR);
    assert.equal((await store(a, station('a-new-3'))).status, 507);
  }, { env: ADMIN_ENV });
});

test('one address holds at most 20 stored scenarios, whatever visitor ids it sends', async () => {
  await withCatalog(async ({ api }) => {
    // Three visitor ids from one address.
    const [first, second, third] = [api.cookied(), api.cookied(), api.cookied()];
    for (const [v, who] of [[first, 'v0'], [second, 'v1']] as const) {
      for (let i = 0; i < PER_VISITOR; i += 1) {
        assert.equal((await store(v, station(`${who}-s${i}`))).status, 200, `${who} store ${i}`);
      }
    }
    const pastAddress = await store(third, station('v2-s0'));
    assert.equal(pastAddress.status, 507);
    assert.match(await errorOf(pastAddress), new RegExp(`at most ${PER_ADDRESS} scenarios in memory for one address`));
    assert.deepEqual(await storedIds(third), []);
    // Storing over an id of their own still works for a visitor at that address.
    assert.equal((await store(first, station('v0-s3', 'Renamed'))).status, 200);
    assert.equal((await entry(first, 'v0-s3'))?.name, 'Renamed');

    // A visitor at another address is not held out.
    const elsewhere = api.cookied({ 'x-forwarded-for': '203.0.113.7' });
    assert.equal((await store(elsewhere, station('elsewhere-s0'))).status, 200);
    assert.deepEqual(await storedIds(elsewhere), ['elsewhere-s0']);
  }, { env: { PARACOSM_CLIENT_IP_HEADER: 'x-forwarded-for' } });
});

test('a stored scenario left unused for the idle time is dropped, and one in use is kept', async () => {
  const IDLE_MS = 2000;
  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
  await withCatalog(async ({ api }) => {
    const a = api.cookied();
    for (let i = 0; i < PER_VISITOR; i += 1) {
      assert.equal((await store(a, station(`idle-s${i}`))).status, 200, `store ${i}`);
    }
    assert.equal((await store(a, station('idle-one-more'))).status, 507);

    // A reads one of them by its id after 1.2 s; 1.5 s later the other nine
    // are past the idle time and the one A read is not.
    await sleep(1200);
    assert.equal((await a.json<{ id: string }>('/scenario?id=idle-s4')).id, 'idle-s4');
    await sleep(1500);
    assert.equal((await store(a, station('idle-one-more'))).status, 200, 'the dropped scenarios made room');
    assert.deepEqual((await storedIds(a)).sort(), ['idle-one-more', 'idle-s4']);
    assert.equal((await a.get('/scenario?id=idle-s0')).status, 404);
  }, { extra: { memoryScenarioIdleMs: IDLE_MS } });
});

test("on the hosted demo a run's stream opened by its key carries the brief its visitor compiled to that visitor alone", async () => {
  await withCatalog(async ({ api }) => {
    const a = api.cookied();
    const id = await quickstartCompile(a, seed('scope-marker-brief-stream'));
    const run = await a.post('/setup', { ...settingsBody(mars), scenarioId: id });
    assert.equal(run.status, 200, await run.clone().text());
    const { runKey } = await run.json() as { runKey: string };
    const openingOf = async (v: string | Visitor) =>
      (await readReplay(v, `?run=${encodeURIComponent(runKey)}`)).find(f => f.event === 'active_scenario')?.data;
    assert.match(String((await openingOf(a))?.seedText), /scope-marker-brief-stream/, 'the visitor who compiled it reads their brief');
    for (const b of [api.cookied(), api.base]) {
      const opening = await openingOf(b);
      assert.equal(opening?.id, id, "the run's opening frame");
      assert.equal(opening?.seedText ?? null, null, 'another caller reads no brief');
    }
  }, {
    env: { PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: 'host-openai-key-of-this-test' },
    extra: {
      compileFromSeed: async () => station('brief-stream-station', 'Brief Stream') as unknown as ScenarioPackage,
    },
  });
});
