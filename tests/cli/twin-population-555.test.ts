/**
 * Issue #555: a digital twin run holds the people its scenario declares, not
 * 100, and every department the scenario declares still reports.
 *
 * Both bundled twin scenarios declare one person (`setup.defaultPopulation`
 * is 1 in scenarios/product-first-week.json and
 * scenarios/t2d-glp1-protocol.json) and five departments. Before the fix the
 * route passed no population, the kernel built 100 people, and a run's
 * artifact counted 100 in a twin of one person. A roster of one heads one
 * department, so the fix also gives each department without a head a session
 * of its own, and its report reaches the run.
 *
 * The first tests run the real route with a real WorldModel and the real
 * turn loop, on a stub model at the provider's wire (no mocked
 * `intervene()`): the stub writes the director's event, naming every
 * department, and a report for each department that is asked, and answers
 * every other call with `{}`, which its schema refuses, so the run takes its
 * fallback. The control arm and the arm with the intervention run from
 * TypeScript on the same stub. The last tests mock `intervene()` to read the
 * population the server passes on each kind of request.
 */
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { compileScenario } from '../../src/engine/compiler/index.js';
import { loadDiskCustomScenarios } from '../../src/cli/custom-scenarios.js';
import { DEMO_EXECUTION } from '../../src/cli/sim-config.js';
import { WorldModel } from '../../src/runtime/world-model/index.js';
import { DEFAULT_DIGITAL_TWIN_LEADER, TWIN_MAX_POPULATION } from '../../src/server/routes/quickstart.js';
import { TWIN_REQUEST, TWIN_SCENARIO_ID } from '../../src/server/digital-twin-example.js';
import { InterventionConfigSchema, SubjectConfigSchema, type RunArtifact } from '../../src/engine/schema/index.js';
import type { MilestoneEventDef, ScenarioPackage } from '../../src/engine/types.js';
import type { KernelSnapshot } from '../../src/engine/core/snapshot.js';
import { describeCalls, setHostKeys, withProviderWire, type WireCall } from './helpers/provider-wire.js';
import { readReplay, withVisitors, type Frame } from './helpers/run-server.js';
import { withStubOpenAi } from '../runtime/helpers/stub-openai-transport.js';

const root = resolve(import.meta.dirname, '..', '..');
const scenariosDir = join(root, 'scenarios');
const ROUTE = '/api/quickstart/simulate-intervention';
const HOST_KEY = 'openai-host-key-for-issue-555';

const firstWeek: ScenarioPackage = (() => {
  const scenario = loadDiskCustomScenarios(scenariosDir).get(TWIN_SCENARIO_ID)?.scenario;
  assert.ok(scenario, 'the disk loader lifts the worked example\'s scenario');
  return scenario;
})();

/**
 * The clinic world a request with no `scenarioId` runs in, compiled with no
 * model, so every hook is the compiler's fallback and turn 1 plays its
 * milestone. The fallback milestone names the first two departments; here
 * it names all five, so turn 1 asks every department for a report.
 */
const t2dCompiled = await compileScenario(
  JSON.parse(readFileSync(join(scenariosDir, 't2d-glp1-protocol.json'), 'utf-8')),
  { cache: false, generateText: async () => 'not a hook' },
) as ScenarioPackage;
const clinic: ScenarioPackage = {
  ...t2dCompiled,
  hooks: {
    ...t2dCompiled.hooks,
    getMilestoneEvent: (turn: number, maxTurns: number): MilestoneEventDef | null => {
      const milestone = t2dCompiled.hooks.getMilestoneEvent?.(turn, maxTurns) ?? null;
      return milestone && { ...milestone, relevantDepartments: t2dCompiled.departments.map(d => d.id) };
    },
  },
};

/** The text only the Event Director's prompt carries. */
const DIRECTOR_MARK = 'GENERATE EVENT FOR TURN';
/** The text only a department's system text carries. */
const DEPARTMENT_MARK = 'forge_tool(';

/** The summary the stub writes for a department's report. */
const summaryOf = (department: string): string => `The ${department} team read the first days.`;

/**
 * The stub model's reply for `scenario`: the director's event names every
 * department; a department's report names its department (found by its
 * instructions in the system text); anything else is `{}`.
 */
function stubReply(scenario: ScenarioPackage) {
  const ids = scenario.departments.map(d => d.id);
  return (call: Pick<WireCall, 'system' | 'lastUser'>): string => {
    if (call.lastUser.includes(DIRECTOR_MARK)) {
      return JSON.stringify({
        events: [{
          title: 'A break ends the first session',
          description: 'The person opens the tool on a ten-minute break and has to stop halfway through setup.',
          options: [
            { id: 'option_a', label: 'Save progress', description: 'Keep what was entered for next time.', isRisky: false },
            { id: 'option_b', label: 'Skip to the example', description: 'Jump straight to the worked example.', isRisky: true },
          ],
          riskyOptionId: 'option_b',
          riskSuccessProbability: 0.5,
          category: 'onboarding',
          researchKeywords: [],
          relevantDepartments: ids,
          turnSummary: 'Setup meets a short break.',
        }],
        pacing: 'normal',
        reasoning: 'The first session.',
      });
    }
    if (call.system.includes(DEPARTMENT_MARK)) {
      const department = scenario.departments.find(d => d.instructions && call.system.includes(d.instructions));
      if (department) return JSON.stringify({ department: department.id, summary: summaryOf(department.id) });
    }
    return '{}';
  };
}

/** Each department's report, with how many of its fields its model wrote, by department. */
function reportsByDepartment(artifact: RunArtifact): Map<string, { summary: string; aiWritten: number }> {
  const notes = artifact.specialistNotes ?? [];
  return new Map(notes.map(n => [n.domain, { summary: n.summary, aiWritten: n.aiWrittenFields?.length ?? 0 }]));
}

/** Asserts that turn 1 carries one report the model wrote from each department `scenario` declares. */
function assertEveryDepartmentReports(artifact: RunArtifact, scenario: ScenarioPackage, calls: readonly WireCall[] = []): void {
  const reports = reportsByDepartment(artifact);
  const ids = scenario.departments.map(d => d.id);
  assert.equal(ids.length, 5, `${scenario.id} declares five departments`);
  assert.equal((artifact.specialistNotes ?? []).length, ids.length, `one report a department on turn 1. The stub received:\n${describeCalls(calls)}`);
  for (const id of ids) {
    const report = reports.get(id);
    assert.ok(report, `${id} reports on turn 1`);
    assert.equal(report.summary, summaryOf(id), `${id}'s report is the one its model wrote, not an empty skeleton`);
    assert.ok(report.aiWritten > 0, `${id}'s report is marked as written by its model`);
  }
}

/** The run's first turn_start frame on its stream, as the dashboard reads it. */
function firstTurnStart(frames: readonly Frame[]): { turn?: number; metrics?: { population?: number } } {
  for (const frame of frames) {
    const event = frame.data as { type?: string; data?: { turn?: number; metrics?: { population?: number } } };
    if (frame.event === 'sim' && event.type === 'turn_start') return event.data ?? {};
  }
  throw new Error('the run streamed no turn_start');
}

/** The promotions the run streamed. */
function promotions(frames: readonly Frame[]): string[] {
  return frames
    .map(frame => frame.data as { type?: string; data?: { department?: string } })
    .filter(event => event.type === 'promotion')
    .map(event => String(event.data?.department));
}

/** Posts a twin request off the hosted demo on the server's keys and returns its artifact and stream. */
async function runOnServerKeys(body: Record<string, unknown>, scenario: ScenarioPackage) {
  const restore = setHostKeys({ OPENAI_API_KEY: HOST_KEY });
  try {
    let out: { artifact: RunArtifact; frames: Frame[]; calls: WireCall[] } | undefined;
    await withVisitors(async api => {
      const visitor = api.cookied();
      await withProviderWire(async calls => {
        const response = await visitor.post(ROUTE, body);
        assert.equal(response.status, 200, await response.clone().text());
        const answer = await response.json() as { artifact?: RunArtifact; error?: string };
        assert.ok(answer.artifact, `the run answered its artifact: ${answer.error}`);
        out = { artifact: answer.artifact, frames: [...await readReplay(visitor)], calls: [...calls] };
      }, stubReply(scenario));
    }, {
      env: { PARACOSM_HOSTED_DEMO: '', OPENAI_API_KEY: HOST_KEY },
      // A request with no scenarioId runs in the clinic world; the server
      // compiles nothing at its start.
      extra: { getDigitalTwinWorld: async () => WorldModel.fromScenario(clinic) },
    });
    assert.ok(out);
    return out;
  } finally {
    restore();
  }
}

test('#555: the worked example (product-first-week) on the server\'s keys holds 1 person, and turn 1 carries a report from each of its five departments', async () => {
  const body = { ...JSON.parse(TWIN_REQUEST), options: { maxTurns: 1, seed: 11, costPreset: 'economy' } };
  assert.equal(body.scenarioId, 'product-first-week');
  const { artifact, frames, calls } = await runOnServerKeys(body, firstWeek);
  assert.equal(firstTurnStart(frames).turn, 1);
  assert.equal(firstTurnStart(frames).metrics?.population, 1, 'the run starts with the one person the scenario declares');
  assert.equal(artifact.finalState?.metrics.population, 1, 'the artifact counts the one person');
  assert.deepEqual(promotions(frames), ['onboarding'], 'the one person heads one department, and nobody else is made up to head the rest');
  assertEveryDepartmentReports(artifact, firstWeek, calls);
});

test('#555: a request with no scenarioId runs the clinic world with 1 patient, and turn 1 carries a report from each of its five departments', async () => {
  const { scenarioId: _scenarioId, ...rest } = JSON.parse(TWIN_REQUEST) as Record<string, unknown>;
  const { artifact, frames, calls } = await runOnServerKeys({ ...rest, options: { maxTurns: 1, seed: 11 } }, clinic);
  assert.equal(firstTurnStart(frames).metrics?.population, 1, 'the run starts with the one patient the scenario declares');
  assert.equal(artifact.finalState?.metrics.population, 1, 'the artifact counts the one patient');
  assertEveryDepartmentReports(artifact, clinic, calls);
});

test('#555: the control arm and the arm with the intervention, from one seed in TypeScript, start from the same roster of 1 with the same head', async () => {
  const twin = WorldModel.fromScenario(firstWeek);
  const subject = SubjectConfigSchema.parse({ id: 'persona-dana', name: 'Dana Okafor' });
  const intervention = InterventionConfigSchema.parse({ id: 'three-step-setup', name: 'Three-step setup', description: 'First use asks three questions in place of twelve.' });
  const options = {
    actor: DEFAULT_DIGITAL_TWIN_LEADER,
    maxTurns: 1,
    seed: 11,
    captureSnapshots: true,
    writeOutputFile: false,
    provider: 'openai' as const,
    apiKey: 'placeholder-key-for-a-test',
    models: { commander: 'gpt-4o', departments: 'gpt-4o', judge: 'gpt-4o', director: 'gpt-4o', agentReactions: 'gpt-4o' },
  };
  const reply = stubReply(firstWeek);
  const treated = await withStubOpenAi(reply, () => twin.intervene({ ...options, subject, intervention }));
  const control = await withStubOpenAi(reply, () => twin.simulate({ ...options, subject }));

  /** The roster the run's first between-turn step started from, after the turn-0 promotions. */
  const startingRoster = (artifact: RunArtifact) => {
    const start = (artifact.scenarioExtensions as { kernelSnapshotAtStart?: KernelSnapshot } | undefined)?.kernelSnapshotAtStart;
    assert.ok(start, 'a run with snapshots on records its starting state');
    return start.state.agents.map(a => ({ id: a.core.id, name: a.core.name, heads: a.promotion?.department ?? null }));
  };
  assert.equal(startingRoster(treated).length, 1, 'the arm with the intervention starts with 1 person');
  assert.deepEqual(startingRoster(control), startingRoster(treated), 'both arms start from the same person, heading the same department');
  for (const artifact of [treated, control]) {
    assert.equal(artifact.finalState?.metrics.population, 1);
    assertEveryDepartmentReports(artifact, firstWeek);
  }
});

// ---------------------------------------------------------------------------
// The population the server passes, on each kind of request
// ---------------------------------------------------------------------------

/** Posts `body` to a server with `intervene()` mocked, and returns the population and turns each run was asked for. */
async function askedFor(
  t: TestContext,
  hosted: boolean,
  bodies: Array<Record<string, unknown>>,
  world: ScenarioPackage = clinic,
): Promise<Array<{ scenario: string; initialPopulation: unknown; maxTurns: unknown }>> {
  const asked: Array<{ scenario: string; initialPopulation: unknown; maxTurns: unknown }> = [];
  t.mock.method(WorldModel.prototype, 'intervene', async function (this: WorldModel, opts: { initialPopulation?: number; maxTurns?: number }) {
    asked.push({ scenario: this.scenario.id, initialPopulation: opts.initialPopulation, maxTurns: opts.maxTurns });
    return { metadata: { runId: `twin-${asked.length}`, mode: 'turn-loop' }, finalState: { metrics: {} } } as unknown as RunArtifact;
  });
  const restore = setHostKeys({ OPENAI_API_KEY: HOST_KEY });
  try {
    await withVisitors(async api => {
      for (const body of bodies) {
        const response = await api.cookied().post(ROUTE, body);
        assert.equal(response.status, 200, await response.clone().text());
        await response.json();
      }
    }, {
      env: { PARACOSM_HOSTED_DEMO: hosted ? 'true' : '', OPENAI_API_KEY: HOST_KEY },
      extra: { getDigitalTwinWorld: async () => WorldModel.fromScenario(world) },
    });
  } finally {
    restore();
  }
  return asked;
}

const base = JSON.parse(TWIN_REQUEST) as Record<string, unknown>;
const { scenarioId: _named, ...noScenario } = base;

test('#555: off the hosted demo the route passes the population each scenario declares, for every turn count', async (t) => {
  const asked = await askedFor(t, false, [
    ...[1, 2, 3, 4, 5, 6].map(maxTurns => ({ ...base, options: { maxTurns } })),
    noScenario,
    { ...base, scenarioId: 'corporate-quarterly' },
  ]);
  assert.deepEqual(asked, [
    ...[1, 2, 3, 4, 5, 6].map(maxTurns => ({ scenario: 'product-first-week', initialPopulation: 1, maxTurns })),
    { scenario: clinic.id, initialPopulation: 1, maxTurns: 2 },
    { scenario: 'corporate-quarterly', initialPopulation: 40, maxTurns: 2 },
  ]);
});

test('#555: on the hosted demo a host-paid twin holds its scenario\'s people within the demo\'s cap, and a run on the visitor\'s key holds them all', async (t) => {
  const visitorKey = { apiKey: 'sk-visitor-not-real-555' };
  const asked = await askedFor(t, true, [
    base,
    noScenario,
    { ...base, scenarioId: 'corporate-quarterly' },
    { ...base, ...visitorKey },
    { ...base, scenarioId: 'corporate-quarterly', ...visitorKey },
  ]);
  assert.equal(DEMO_EXECUTION.maxPopulation, 30);
  assert.deepEqual(asked.map(a => [a.scenario, a.initialPopulation]), [
    ['product-first-week', 1],
    [clinic.id, 1],
    ['corporate-quarterly', 30],
    ['product-first-week', 1],
    ['corporate-quarterly', 40],
  ]);
});

test('#555: a twin never holds more than 100 people, whatever its scenario declares, on any server and any key', async (t) => {
  const crowd = { ...clinic, setup: { ...clinic.setup, defaultPopulation: 1000 } } as ScenarioPackage;
  const asked = await askedFor(t, false, [noScenario, { ...noScenario, apiKey: 'sk-visitor-not-real-555' }], crowd);
  assert.equal(TWIN_MAX_POPULATION, 100);
  assert.deepEqual(asked.map(a => a.initialPopulation), [100, 100]);
});
