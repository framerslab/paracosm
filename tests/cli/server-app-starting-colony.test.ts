import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { join } from 'node:path';
import { MAX_SIMULATION_POPULATION } from '../../src/cli/sim-config.js';
import { SimulationKernel } from '../../src/engine/core/kernel.js';
import { ageInYears } from '../../src/engine/core/time-unit.js';
import { installWatchMedicalScenario } from '../../tests-e2e/support/watch-pair-frames.js';
import { mars, quickstartBody, readReplay, readScenario, waitFor, withVisitors, type Launch } from './helpers/run-server.js';
import type { Visitor } from './helpers/visitor.js';

const hosted = { PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: 'host-openai-key-of-this-test' };

async function opening(visitor: Visitor) {
  const frames = await readReplay(visitor);
  const starts = frames.filter(frame => frame.event === 'active_scenario');
  assert.equal(starts.length, 1);
  const start = starts[0].data.startingColony as {
    scenarioId: string; seed: number; turn: number; time: number;
    agents: Array<{ name: string; department: string; mood: string }>;
    population: number; morale: number; metrics: Record<string, number>;
    births: number; deaths: number; rosterDepartments: string[]; activeDepartments: string[]; capped: boolean;
  };
  assert.ok(start, 'the accepted run records its starting colony once');
  assert.ok(frames.slice(1).every(frame => frame.data.startingColony === undefined));
  return { start, facts: starts[0].data };
}

function expectLaunchRoster(start: Awaited<ReturnType<typeof opening>>['start'], launch: Launch, capped: boolean) {
  const { config, scenario } = launch;
  assert.ok(scenario);
  assert.equal(start.scenarioId, scenario.id);
  assert.equal(start.seed, config.seed);
  assert.equal(start.turn, 0);
  assert.equal(start.time, config.startTime);
  assert.equal(start.births, 0);
  assert.equal(start.deaths, 0);
  assert.equal(start.capped, capped);
  assert.deepEqual(start.activeDepartments, config.activeDepartments);
  for (const leader of config.actors) {
    const kernel = new SimulationKernel(config.seed, leader.name, config.keyPersonnel, {
      scenario,
      startTime: config.startTime,
      initialPopulation: config.initialPopulation,
      startingResources: config.startingResources,
      startingPolitics: config.startingPolitics,
      startingStatuses: config.startingStatuses,
      startingEnvironment: config.startingEnvironment,
    });
    const { agents, metrics } = kernel.getState();
    const kernelRoster = agents.map(agent => ({
      agentId: agent.core.id,
      name: agent.core.name,
      department: agent.core.department,
      role: agent.core.role,
      rank: agent.career.rank,
      alive: agent.health.alive,
      marsborn: agent.core.marsborn,
      psychScore: agent.health.psychScore,
      age: Math.max(0, Math.floor(ageInYears(agent, config.startTime, kernel.yearsPerUnit))),
      generation: agent.core.marsborn ? 1 : 0,
      ...(agent.social.partnerId ? { partnerId: agent.social.partnerId } : {}),
      childrenIds: agent.social.childrenIds,
      featured: agent.narrative.featured,
      mood: 'neutral',
      shortTermMemory: [],
    }));
    assert.deepEqual(start.agents, kernelRoster, leader.name);
    assert.deepEqual(start.metrics, metrics);
    assert.equal(start.population, metrics.population);
    assert.equal(start.morale, metrics.morale);
    assert.deepEqual(new Set(start.rosterDepartments), new Set(agents.map(agent => agent.core.department)));
  }
}

test('both written leaders of each bundled scenario start with the accepted roster at free and keyed sizes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'paracosm-starting-colony-'));
  try {
    installWatchMedicalScenario(dir);
    const files = readdirSync(new URL('../../scenarios/', import.meta.url))
      .filter(file => file.endsWith('.json') && !file.endsWith('-knowledge.json'));
    await withVisitors(async api => {
      let index = 0;
      for (const file of files) {
        const scenario = readScenario(file);
        for (const own of [false, true]) {
          const visitor = api.cookied();
          const response = await visitor.post('/setup', {
            ...quickstartBody(scenario),
            ...(own ? { provider: 'openai', apiKey: 'visitor-openai-key-for-this-test' } : {}),
          });
          assert.equal(response.status, 200, `${file}: ${await response.text()}`);
          const launch = await waitFor(() => api.launches[index], file);
          index++;
          const { start, facts } = await opening(visitor);
          assert.equal(facts.payer, own ? 'own' : 'host');
          expectLaunchRoster(start, launch, !own);
          if (scenario.id === mars.id && !own) {
            assert.equal(start.population, 30);
            assert.ok(start.rosterDepartments.length > start.activeDepartments.length);
          }
        }
      }
    }, { env: { ...hosted, PARACOSM_SCENARIO_STORE_DIR: dir } });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the accepted starting roster keeps explicit launch values up to the population limit', async () => {
  await withVisitors(async api => {
    const visitor = api.cookied();
    const body = {
      ...quickstartBody(mars), seed: 317, startTime: 2051, population: MAX_SIMULATION_POPULATION,
      startingResources: { powerKw: 412 },
    };
    const response = await visitor.post('/setup', body);
    assert.equal(response.status, 200, await response.text());
    const launch = await waitFor(() => api.launches[0], 'runner');
    const { start } = await opening(visitor);
    expectLaunchRoster(start, launch, false);
    assert.equal(start.agents.length, MAX_SIMULATION_POPULATION);
    assert.equal(start.seed, body.seed);
    assert.equal(start.time, body.startTime);
    assert.equal(start.metrics.powerKw, body.startingResources.powerKw);
    assert.equal((await visitor.post('/setup', { ...body, population: MAX_SIMULATION_POPULATION + 1 })).status, 400);
    assert.deepEqual((await opening(visitor)).start, start);
  });
});

test('accepted rosters stay with their owner and run through a scenario overwrite, switch and save', async () => {
  const scenario = readScenario('mars.json');
  const id = 'starting-colony-owner-fixture';
  function stored(name: string) {
    const original = scenario.presets[0] as typeof scenario.presets[0] & { personnel: Array<Record<string, unknown>> };
    return {
      ...scenario,
      id,
      presets: [{ ...original, leaders: original.leaders.slice(0, 1), personnel: original.personnel.map((person, index) =>
        index === 0 ? { ...person, name } : person) }],
    };
  }

  await withVisitors(async api => {
    const a = api.cookied();
    const b = api.cookied();
    const body = { ...quickstartBody(scenario), quickstart: { scenarioId: id }, turns: 2 };
    for (const [visitor, person] of [[a, 'First Owner'], [b, 'Second Owner']] as const) {
      assert.equal((await visitor.post('/scenario/store', { scenario: stored(person) })).status, 200);
      const response = await visitor.post('/setup', body);
      assert.equal(response.status, 200, await response.text());
    }
    const first = await opening(a);
    const second = await opening(b);
    assert.ok(first.start.agents.some(agent => agent.name === 'First Owner'));
    assert.ok(second.start.agents.some(agent => agent.name === 'Second Owner'));
    assert.ok(!first.start.agents.some(agent => agent.name === 'Second Owner'));
    assert.ok(!second.start.agents.some(agent => agent.name === 'First Owner'));

    assert.equal((await a.post('/scenario/store', { scenario: stored('Replacement') })).status, 200);
    assert.equal((await a.post('/scenario/switch', { id: mars.id })).status, 200);
    assert.deepEqual((await opening(a)).start, first.start);
    assert.deepEqual((await opening(b)).start, second.start);

    const saved = await waitFor(async () => {
      const { sessions } = await a.json<{ sessions: Array<{ id: string; scenarioId?: string }> }>('/sessions');
      return sessions.find(session => session.scenarioId === id);
    }, 'the first run’s saved session', 8_000);
    const response = await a.get(`/sessions/${saved.id}/replay`);
    assert.equal(response.status, 200);
    const frames = (await response.text()).split('\n\n').filter(frame => frame.startsWith('event: active_scenario\n'));
    assert.equal(frames.length, 1);
    const data = frames[0].split('\n').find(line => line.startsWith('data: '));
    assert.ok(data);
    const savedOpening = JSON.parse(data.slice(6));
    assert.equal(savedOpening.runKey, first.facts.runKey);
    assert.deepEqual(savedOpening.startingColony, first.start);
  }, {
    env: hosted,
    extra: { generateText: async () => ({ text: '' }) },
    runner: async (config, broadcast) => {
      for (const actor of config.actors) {
        for (let turn = 1; turn <= config.turns; turn++) {
          broadcast('sim', { type: 'turn_done', leader: actor.name, data: { turn } }, actor.name);
        }
        broadcast('result', { leader: actor.name, summary: { population: config.initialPopulation } }, actor.name);
      }
      broadcast('complete', {});
    },
  });
});
