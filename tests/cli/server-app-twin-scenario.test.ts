/**
 * The digital twin's worked example (Dana Okafor and a three-step setup, in
 * README.md, docs/HTTP_API.md and the digital twin API page) runs in a world
 * whose measures fit a person trying a product change, not in the clinic's.
 *
 * A twin request that names no scenario runs in the world the server
 * compiles from scenarios/t2d-glp1-protocol.json, whose measures are HbA1c,
 * glucose, weight and the rest of a patient's. The example's request names
 * `product-first-week`, the bundled scenario of one person's first week with
 * a tool, which the server lifts from scenarios/ at boot with no model call.
 *
 * These tests hold that the example names the scenario, that the scenario
 * lifts for one person with a person's measures, and that the route runs a
 * request naming it in that world, never in the default twin world.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createMarsServer } from '../../src/server/server-app.js';
import { createNoopRunHistoryStore } from '../../src/server/stores/run-history.js';
import { loadDiskCustomScenarios } from '../../src/cli/custom-scenarios.js';
import { WorldModel } from '../../src/runtime/world-model/index.js';
import { TWIN_REQUEST, TWIN_SCENARIO_ID, TWIN_TAB_HREF } from '../../src/server/digital-twin-example.js';
import type { RunArtifact } from '../../src/engine/schema/index.js';

const root = resolve(import.meta.dirname, '..', '..');
const scenariosDir = join(root, 'scenarios');

/** Words of a clinical measure: none may name a measure of the example's world. */
const CLINICAL = /hba1c|a1c|glucose|bmi|weight|mortality|cardio|side.?effect|dose|patient|clinic|lab draw/i;

/** The measures of one person's first week with a tool, as scenarios/product-first-week.json declares them. */
const MEASURES = [
  'setupDone', 'minutesToFirstResult', 'sessionsPerWeek', 'minutesPerSession', 'returnsNextDay',
  'confidence', 'frustration', 'sessionsCutShort', 'quitRisk',
];

test('the worked example names the bundled scenario of a person trying a product, and the page opens the tab on it', () => {
  assert.equal(TWIN_SCENARIO_ID, 'product-first-week');
  const body = JSON.parse(TWIN_REQUEST) as { scenarioId?: string; subject: { id: string }; intervention: { id: string } };
  assert.equal(body.scenarioId, TWIN_SCENARIO_ID, 'the request names the scenario it runs in');
  assert.equal(body.subject.id, 'persona-dana');
  assert.equal(body.intervention.id, 'three-step-setup');
  assert.equal(TWIN_TAB_HREF, '/sim?tab=quickstart&make=twin&twin=product-first-week');
  const draft = JSON.parse(readFileSync(join(scenariosDir, `${TWIN_SCENARIO_ID}.json`), 'utf-8')) as { id: string };
  assert.equal(draft.id, TWIN_SCENARIO_ID, 'the file holds the id the example names');
  // The Digital twin tab's worked example names the same scenario, so the page's key fills it and its run names it.
  const card = readFileSync(join(root, 'src', 'dashboard', 'src', 'components', 'digital-twin', 'InterventionDemoCard.tsx'), 'utf-8');
  assert.match(card, new RegExp(`scenario: \\{ id: '${TWIN_SCENARIO_ID}', name: 'First Week With a Tool'`), 'the tab\'s worked example is drawn from the scenario');
});

test('scenarios/product-first-week.json lifts with no model call, for one person over a week, with measures of a person trying a product', () => {
  const sc = loadDiskCustomScenarios(scenariosDir).get(TWIN_SCENARIO_ID)?.scenario;
  assert.ok(sc, 'the disk loader lifts the scenario into the catalog');
  assert.ok(sc.hooks, 'its data-driven hooks are built');
  assert.equal(sc.setup.defaultPopulation, 1, 'one person');
  assert.equal(sc.setup.defaultTurns, 4);
  assert.equal(sc.setup.defaultTimePerTurn, 2);
  assert.equal(sc.labels.timeUnitNoun, 'day', 'four turns of two days span the change\'s seven days');
  const metrics = Array.isArray(sc.metrics) ? sc.metrics : [];
  assert.deepEqual(metrics.map((m) => m.id), MEASURES);
  for (const m of metrics) {
    assert.doesNotMatch(`${m.id} ${m.label}`, CLINICAL, `${m.id} is not a clinical measure`);
  }
  const world = sc.world as { metrics: Record<string, { label: string }> };
  for (const [id, m] of Object.entries(world.metrics)) {
    assert.doesNotMatch(`${id} ${m.label}`, CLINICAL, `the world's ${id} is not a clinical measure`);
  }
  assert.doesNotThrow(() => WorldModel.fromScenario(sc));
});

test('a twin request that names product-first-week runs in that scenario\'s world, not the default twin world', async (t) => {
  const ranIn: string[] = [];
  t.mock.method(WorldModel.prototype, 'intervene', async function (this: WorldModel) {
    ranIn.push(this.scenario.id);
    return { metadata: { runId: 'twin-first-week', mode: 'turn-loop' }, finalState: { metrics: {} } } as unknown as RunArtifact;
  });
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-twin-scenario-'));
  const server = createMarsServer({
    env: { ...process.env, APP_DIR: appDir, PARACOSM_HOSTED_DEMO: '' },
    maxSimsPerDay: 0,
    runHistoryStore: createNoopRunHistoryStore(),
    // The server warms its default twin world at boot; this request must not run in it.
    getDigitalTwinWorld: async () => null,
  });
  try {
    server.listen(0);
    await once(server, 'listening');
    const { port } = server.address() as { port: number };
    const res = await fetch(`http://127.0.0.1:${port}/api/quickstart/simulate-intervention`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: TWIN_REQUEST,
    });
    assert.equal(res.status, 200, await res.clone().text());
    assert.deepEqual(ranIn, [TWIN_SCENARIO_ID], 'the run is in the scenario the request names');
  } finally {
    if (server.listening) {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    }
    rmSync(appDir, { recursive: true, force: true });
  }
});
