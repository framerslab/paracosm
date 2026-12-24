/**
 * The run the Run tab's first screen launches: who pays, and the turns,
 * people, departments and events a turn its words say and its launch posts.
 *
 * A run on the host's keys (the hosted demo, no key saved) is cut to the
 * host's caps; either takes the figures the visitor set on Run for that
 * scenario, and the scenario's own for the rest. Storage that throws or holds corrupt JSON reads as nothing
 * saved, never as a throw. The scenarios are the bundled ones, read from
 * scenarios/*.json.
 *
 * The launch is worked out once (effectiveLaunch), so the words on the
 * screen and the body Start posts come from the same figures: the body is
 * what the launch has always posted, with the run's own turns.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  effectiveDepartments,
  effectiveLaunch,
  effectivePeople,
  effectiveTurns,
  eventsPerTurn,
  figuresLine,
  figuresSpoken,
  formatMinutes,
  keyProviderName,
  minutesForTurns,
  modelNames,
  payer,
  providerName,
  readLaunchSettings,
  relaunchConfig,
  rememberLaunch,
  scenarioFigures,
  twinLaunch,
  twinUsageShown,
  type LaunchScenario,
  type LaunchScenarioWithLeaders,
  type LaunchSettings,
} from '../../../src/dashboard/src/components/quickstart/first-screen/effectiveLaunch.js';
import { figureFrom, readRunFigures, writeRunFigures, FIGURE_BOUNDS, RUN_FIGURES_KEY } from '../../../src/dashboard/src/components/quickstart/first-screen/runFigures.js';
import { DEFAULT_MODELS } from '../../../src/runtime/economics/default-models.js';
import { LAST_LAUNCH_KEY, MODEL_CHOICE_KEY, readLastLaunchConfig, readModelChoice, settingsModelRoute, type KeyOverrides, type ModelChoice } from '../../../src/dashboard/src/hooks/useLastLaunchConfig.js';
import { demoCapLine, startSecondLine, startSpoken } from '../../../src/dashboard/src/components/quickstart/first-screen/words.js';
import { parseAdminConfig, parseRateLimit, type ServerFacts } from '../../../src/dashboard/src/components/quickstart/first-screen/useServerFacts.js';

const scenarioFile = (name: string): LaunchScenarioWithLeaders =>
  JSON.parse(readFileSync(new URL(`../../../scenarios/${name}`, import.meta.url), 'utf-8')) as LaunchScenarioWithLeaders;
const mars = scenarioFile('mars.json');
const lunar = scenarioFile('lunar.json');

/** The server's answers as the hosted demo gives them (caps of 6 turns, 30 people, 3 departments), or as a self-hosted server does. */
function facts(hostedDemo: boolean): ServerFacts {
  return {
    rateLimit: { status: 'ready', refresh: async () => ({ status: 'ready' as const }) },
    adminConfig: { status: 'ready', hostedDemo, demoCaps: { maxTurns: 6, maxPopulation: 30, maxActiveDepartments: 3 } },
    sessions: { status: 'ready', rows: [], refresh: () => {} },
  };
}

/** The browser's storage holding `saved`, as readLaunchSettings takes it. */
function storageOf(saved: Record<string, unknown>): Storage {
  const map = new Map(Object.entries(saved).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
  } as unknown as Storage;
}

/** What the page reads for a visitor with these keys, this last launch and this choice in Settings. */
function saved({ overrides = {}, lastLaunch, choice }: {
  overrides?: KeyOverrides; lastLaunch?: Record<string, unknown>; choice?: ModelChoice;
} = {}): LaunchSettings {
  const storage = storageOf({
    ...(lastLaunch ? { [LAST_LAUNCH_KEY]: lastLaunch } : {}),
    ...(choice ? { [MODEL_CHOICE_KEY]: choice } : {}),
  });
  return { ...readLaunchSettings(storage), overrides };
}

const NBSP = '\u00a0';
const withTurns = (scenario: LaunchScenario, turns: number): LaunchScenario => ({ ...scenario, setup: { ...scenario.setup, defaultTurns: turns } });

test('payer: the visitor\'s own key, else the host on the hosted demo, else the server', () => {
  const key = { openai: 'sk-test' };
  assert.equal(payer(facts(true), {}), 'host');
  assert.equal(payer(facts(true), key), 'own');
  assert.equal(payer(facts(false), {}), 'server');
  assert.equal(payer(facts(false), key), 'own');
  // A masked key the page kept is no key to the server, so the host pays.
  assert.equal(payer(facts(true), { openai: 'sk-...' }), 'host');
});

test('readLaunchSettings: storage that throws or holds corrupt JSON reads as nothing saved', () => {
  const throwing = {
    getItem() { throw new Error('The operation is insecure.'); },
    setItem() {},
    removeItem() {},
  } as unknown as Storage;
  assert.deepEqual(readLaunchSettings(throwing), { overrides: {}, lastLaunch: null, choice: {} });

  const corrupt = {
    getItem: (key: string) => (key.startsWith('paracosm:') ? '{"openai": "sk-' : null),
    setItem() {},
    removeItem() {},
  } as unknown as Storage;
  assert.deepEqual(readLaunchSettings(corrupt), { overrides: {}, lastLaunch: null, choice: {} });

  assert.deepEqual(readLaunchSettings(null), { overrides: {}, lastLaunch: null, choice: {} });
});

test('effectiveTurns on the host\'s keys: the smaller of the scenario\'s turns and the cap of 6', () => {
  const none = saved();
  assert.equal(mars.setup.defaultTurns, 6);
  assert.equal(effectiveTurns(facts(true), mars, none, 'host'), 6);
  assert.equal(lunar.setup.defaultTurns, 8);
  assert.equal(effectiveTurns(facts(true), lunar, none, 'host'), 6);
  assert.equal(effectiveTurns(facts(true), withTurns(mars, 4), none, 'host'), 4);
  // The last launch does not lift a free run over the cap.
  assert.equal(effectiveTurns(facts(true), mars, saved({ lastLaunch: { scenarioId: 'mars-genesis', turns: 40 } }), 'host'), 6);
});

test('effectiveTurns on the visitor\'s key: the last launch on this scenario, else the scenario\'s turns', () => {
  const last = (scenarioId: string, turns: unknown) => saved({ overrides: { openai: 'sk-test' }, lastLaunch: { scenarioId, turns } });
  assert.equal(effectiveTurns(facts(true), mars, last('mars-genesis', 40), 'own'), 40);
  assert.equal(effectiveTurns(facts(true), mars, last('lunar-outpost', 40), 'own'), 6);
  // A stored figure outside 1 to 100, or not a whole number, is not a run's turns.
  for (const turns of [0, 101, 2.5, '40', null]) {
    assert.equal(effectiveTurns(facts(false), mars, last('mars-genesis', turns), 'server'), 6, `turns ${JSON.stringify(turns)}`);
  }
});

test('people and departments follow the host\'s caps on a free run and the scenario elsewhere', () => {
  assert.equal(effectivePeople(facts(true), mars, 'host'), 30);
  assert.equal(effectivePeople(facts(true), mars, 'own'), 100);
  assert.equal(effectiveDepartments(facts(true), mars, 'host'), 3);
  assert.equal(effectiveDepartments(facts(false), mars, 'server'), 5);
  assert.equal(effectiveDepartments(facts(true), { ...mars, departments: [] }, 'host'), undefined);
});

test('scenarioFigures: the scenario\'s own people, departments and turns, before any cap', () => {
  assert.deepEqual(scenarioFigures(mars), { people: 100, departments: 5, turns: 6, events: 2 });
  assert.deepEqual(scenarioFigures(lunar), { people: 50, departments: 5, turns: 8, events: 2 });
  // A scenario that names no people starts with 100, raised to its count of departments as the server does.
  const { defaultPopulation: _drop, ...noPeople } = mars.setup;
  assert.equal(scenarioFigures({ ...mars, setup: noPeople }).people, 100);
  assert.equal(scenarioFigures({ ...mars, departments: [] }).departments, undefined);
});

test('demoCapLine: one line for what the hosted demo runs of the scenario, none when it runs it whole', () => {
  const plain = (line: string | null) => line?.replace(/\u00a0/g, ' ') ?? null;
  assert.equal(
    plain(demoCapLine({ noun: 'colonists', people: { run: 30, own: 100 }, departments: { run: 3, own: 5 }, turns: { run: 6, own: 6 } })),
    'The demo runs 30 of 100 colonists and 3 of 5 departments for 6 turns.',
  );
  assert.equal(
    plain(demoCapLine({ noun: 'crew members', people: { run: 30, own: 50 }, departments: { run: 3, own: 5 }, turns: { run: 6, own: 8 } })),
    'The demo runs 30 of 50 crew members and 3 of 5 departments for 6 of 8 turns.',
  );
  assert.equal(
    plain(demoCapLine({ noun: 'colonists', people: { run: 30, own: 100 }, turns: { run: 6, own: 6 } })),
    'The demo runs 30 of 100 colonists for 6 turns.',
  );
  assert.equal(
    plain(demoCapLine({ noun: 'council members', people: { run: 30, own: 30 }, departments: { run: 5, own: 5 }, turns: { run: 1, own: 1 } })),
    null,
  );
  // Each figure stays with its unit.
  assert.ok(demoCapLine({ noun: 'colonists', people: { run: 30, own: 100 }, turns: { run: 6, own: 8 } })!.includes(`100${NBSP}colonists`));
  // One person takes the singular noun: the T2D + GLP-1 Care twin runs one patient.
  assert.equal(
    plain(demoCapLine({ noun: 'patients', one: 'patient', people: { run: 1, own: 1 }, turns: { run: 2, own: 6 } })),
    'The demo runs 1 patient for 2 of 6 turns.',
  );
  assert.equal(
    plain(demoCapLine({ noun: 'patients', one: 'patient', people: { run: 1, own: 5 }, turns: { run: 6, own: 6 } })),
    'The demo runs 1 of 5 patients for 6 turns.',
  );
  // A stored scenario of one person names no singular noun: the line takes the singular of its plural noun,
  // and "person" for the default "people".
  assert.equal(
    plain(demoCapLine({ noun: 'patients', people: { run: 1, own: 1 }, turns: { run: 6, own: 8 } })),
    'The demo runs 1 patient for 6 of 8 turns.',
  );
  assert.equal(
    plain(demoCapLine({ noun: 'crew members', people: { run: 1, own: 1 }, turns: { run: 6, own: 8 } })),
    'The demo runs 1 crew member for 6 of 8 turns.',
  );
  assert.equal(
    plain(demoCapLine({ noun: 'people', people: { run: 1, own: 1 }, turns: { run: 6, own: 8 } })),
    'The demo runs 1 person for 6 of 8 turns.',
  );
});

test('events a turn: the scenario\'s cap, 2 when it names none, never more than 3', () => {
  assert.equal(eventsPerTurn(mars), 2);
  const { maxEventsPerTurn: _drop, ...noCap } = mars.setup;
  assert.equal(eventsPerTurn({ ...mars, setup: noCap }), 2);
  assert.equal(eventsPerTurn({ ...mars, setup: { ...mars.setup, maxEventsPerTurn: 5 } }), 3);
});

test('figuresLine: each figure kept with its unit, the parts set apart by middle dots', () => {
  assert.equal(
    figuresLine({ people: 30, departments: 3, turns: 6, events: 2 }),
    `30${NBSP}people · 3${NBSP}departments · 6${NBSP}turns · up to 2${NBSP}events a turn`,
  );
  assert.equal(
    figuresSpoken({ people: 30, departments: 3, turns: 6, events: 2 }),
    `30${NBSP}people, 3${NBSP}departments, 6${NBSP}turns, up to 2${NBSP}events a turn`,
  );
  // A scenario with no departments leaves that figure out.
  assert.equal(figuresLine({ people: 1, turns: 1, events: 1 }), `1${NBSP}person · 1${NBSP}turn · up to 1${NBSP}event a turn`);
});

test('effectiveLaunch: the body Start posts on the host\'s keys', () => {
  const none = saved();
  const launch = effectiveLaunch(facts(true), lunar, none, 2, 'host');
  // Lunar Outpost runs 8 turns; a run on the host's keys is cut to 6, in the words and in the body alike.
  assert.equal(launch.turns, 6);
  assert.equal(launch.body.turns, effectiveTurns(facts(true), lunar, none, 'host'));
  assert.equal(launch.body.seed, lunar.setup.defaultSeed);
  assert.equal(launch.body.captureSnapshots, true);
  assert.deepEqual(launch.body.quickstart, { scenarioId: 'lunar-outpost' });
  // The scenario's two written leaders, as it wrote them.
  const written = lunar.presets[0].leaders ?? [];
  assert.equal(written.length, 2);
  assert.deepEqual(launch.body.actors, written.map((l) => ({ name: l.name, archetype: l.archetype, hexaco: l.hexaco, instructions: l.instructions })));
  // No key saved, so none is posted; the words name no provider or models.
  assert.equal('apiKey' in launch.body, false);
  assert.equal('anthropicKey' in launch.body, false);
  assert.equal(launch.provider, undefined);
  assert.equal(launch.models, undefined);
  assert.equal(launch.batch, undefined);
  assert.deepEqual(
    { payer: launch.payer, size: launch.size, people: launch.people, departments: launch.departments, events: launch.events },
    { payer: 'host', size: 2, people: 30, departments: 3, events: 2 },
  );
});

test('effectiveLaunch: the visitor\'s keys, provider, changed roles and economics go into the body', () => {
  const lastLaunch = {
    scenarioId: 'mars-genesis',
    turns: 12,
    provider: 'anthropic',
    economics: { profileId: 'balanced', batch: { maxConcurrency: 5 } },
  };
  const choice = { byProvider: { anthropic: { roles: { judge: 'claude-opus-5-5' } } } };
  const settings = saved({ overrides: { openai: 'sk-test', anthropic: 'test-anthropic-key', serper: 'serper-key' }, lastLaunch, choice });
  const launch = effectiveLaunch(facts(true), mars, settings, 2, 'own');
  assert.equal(launch.body.apiKey, 'sk-test');
  assert.equal(launch.body.anthropicKey, 'test-anthropic-key');
  assert.equal(launch.body.serperKey, 'serper-key');
  assert.equal(launch.body.provider, 'anthropic');
  assert.deepEqual(launch.body.models, { judge: 'claude-opus-5-5' });
  assert.deepEqual(launch.body.economics, { profileId: 'balanced', batchConcurrency: 5 });
  assert.equal(launch.body.turns, 12);
  assert.equal(launch.turns, 12);
  assert.equal(launch.body.seed, 950);
  // The words read the same launch, with the model every role runs on.
  assert.equal(launch.provider, 'anthropic');
  assert.deepEqual(launch.models, { ...DEFAULT_MODELS.anthropic, judge: 'claude-opus-5-5' });
  assert.equal(launch.batch, 5);
  assert.equal(providerName(launch.provider ?? ''), 'Anthropic');
  assert.equal(modelNames({ commander: 'model-a', departments: 'model-b', judge: 'model-a' }), 'model-a, model-b');

  // The same choices on the host's keys: the body has none of them, and the words name no provider or models.
  const hosted = effectiveLaunch(facts(true), mars, saved({ lastLaunch, choice }), 2, 'host');
  assert.equal(hosted.provider, undefined);
  assert.equal(hosted.models, undefined);
  assert.equal(hosted.body.turns, 6);
  for (const field of ['provider', 'models', 'economics', 'liveSearch']) assert.equal(field in hosted.body, false, field);

  // No economics, or a batch size that is no whole number above 0: no batch.
  for (const economics of [undefined, {}, { batch: {} }, { batch: { maxConcurrency: 0 } }, { batch: { maxConcurrency: 2.5 } }, { batch: { maxConcurrency: '8' } }]) {
    const last = { ...lastLaunch, economics };
    assert.equal(effectiveLaunch(facts(false), mars, saved({ lastLaunch: last }), 2, 'server').batch, undefined, JSON.stringify(economics));
  }
});

test('effectiveLaunch: the words name the provider chosen and its models only when the saved key runs on that provider', () => {
  const choice = { provider: 'openai', byProvider: { openai: { roles: { judge: 'gpt-6.2-sol' } } } };
  // One saved key decides the provider the server runs on (inferProviderFromKeys in src/cli/sim-config.ts), whatever was chosen.
  const other = effectiveLaunch(facts(true), mars, saved({ overrides: { anthropic: 'test-anthropic-key' }, choice }), 24, 'own');
  assert.equal(other.provider, undefined);
  assert.equal(other.models, undefined);
  // The body names the provider the run goes to, and no role changed for the other one.
  assert.equal(other.body.provider, 'anthropic');
  assert.equal(other.body.anthropicKey, 'test-anthropic-key');
  assert.equal('models' in other.body, false);

  // The saved key is the chosen provider's: it is named, with the model of every role.
  const same = effectiveLaunch(facts(true), mars, saved({ overrides: { openai: 'sk-test' }, choice }), 24, 'own');
  assert.equal(same.provider, 'openai');
  assert.deepEqual(same.models, { ...DEFAULT_MODELS.openai, judge: 'gpt-6.2-sol' });
  // A key for each provider: the one chosen decides, on the page as on the server.
  const both = effectiveLaunch(facts(true), mars, saved({
    overrides: { openai: 'sk-test', anthropic: 'test-anthropic-key' }, choice: { ...choice, provider: 'anthropic' },
  }), 24, 'own');
  assert.equal(both.provider, 'anthropic');
  assert.deepEqual(both.models, DEFAULT_MODELS.anthropic);
});

test('effectiveLaunch: a last launch on a model on this machine posts its address with its provider and models, one on OpenAI or Anthropic none', () => {
  const models = { commander: 'qwen2.5:14b', departments: 'qwen2.5:14b', judge: 'qwen2.5:14b', director: 'qwen2.5:14b', agentReactions: 'qwen2.5:14b' };
  const onOllama = { scenarioId: 'mars-genesis', provider: 'ollama', models, baseUrl: 'http://192.168.1.20:11434' };
  // The written leaders fill a pair: the body goes to /setup as it is.
  const launch = effectiveLaunch(facts(false), mars, saved({ lastLaunch: onOllama }), 2, 'server');
  assert.equal(launch.body.provider, 'ollama');
  assert.deepEqual(launch.body.models, models);
  assert.equal(launch.body.baseUrl, 'http://192.168.1.20:11434', 'the run goes to the address the last launch named');
  // A last launch that named no address leaves the server's own.
  const noAddress = effectiveLaunch(facts(false), mars, saved({ lastLaunch: { ...onOllama, baseUrl: '  ' } }), 2, 'server');
  assert.equal('baseUrl' in noAddress.body, false);
  // An address left over on a launch on OpenAI is not sent: the hosted providers take none from the page.
  const onOpenai = effectiveLaunch(facts(false), mars, saved({ overrides: { openai: 'sk-test' }, lastLaunch: { ...onOllama, provider: 'openai' } }), 2, 'own');
  assert.equal('baseUrl' in onOpenai.body, false);
  assert.equal('models' in onOpenai.body, false);
});

test('settingsModelRoute: Quickstart writes leaders on the last launch’s model on this machine, at its address; on OpenAI or Anthropic by the keys alone', () => {
  const route = (lastLaunch?: Record<string, unknown>) => settingsModelRoute(storageOf(lastLaunch ? { [LAST_LAUNCH_KEY]: lastLaunch } : {}));
  const onOllama = { provider: 'ollama', models: { commander: 'qwen2.5:14b', departments: 'qwen2.5:7b' }, baseUrl: 'http://192.168.1.20:11434' };
  assert.deepEqual(route(onOllama), { provider: 'ollama', model: 'qwen2.5:14b', baseUrl: 'http://192.168.1.20:11434' });
  assert.deepEqual(route({ provider: 'ollama', models: { departments: 'qwen2.5:7b' } }), { provider: 'ollama', model: 'qwen2.5:7b' });
  assert.deepEqual(route({ ...onOllama, provider: 'anthropic' }), {});
  assert.deepEqual(route(), {});
});

test('effectiveLaunch: a run larger than the written leaders posts none, so the launch writes them', () => {
  const settings = saved({ overrides: { openai: 'sk-test' } });
  const three = effectiveLaunch(facts(true), mars, settings, 3, 'own');
  assert.equal(three.size, 3);
  assert.equal('actors' in three.body, false);
  assert.deepEqual(three.body, {
    apiKey: 'sk-test', turns: 6, seed: 950, population: 100, startTime: 2035, timePerTurn: 8,
    captureSnapshots: true, quickstart: { scenarioId: 'mars-genesis' },
  });
  // A scenario that writes no leaders posts none at a pair either.
  const unwritten = effectiveLaunch(facts(true), { ...mars, presets: [] }, settings, 2, 'own');
  assert.equal('actors' in unwritten.body, false);
});

test('keyProviderName: the provider whose key is saved, where the saved keys tell which', () => {
  assert.equal(keyProviderName(saved({ overrides: { openai: 'sk-test' } })), 'OpenAI');
  assert.equal(keyProviderName(saved({ overrides: { anthropic: 'test-anthropic-key' } })), 'Anthropic');
  assert.equal(keyProviderName(saved({ overrides: { openai: 'sk-test', anthropic: 'test-anthropic-key' } })), undefined);
  assert.equal(keyProviderName(saved({ overrides: { openai: 'sk-test', anthropic: 'test-anthropic-key' }, lastLaunch: { provider: 'anthropic' } })), 'Anthropic');
  assert.equal(keyProviderName(saved({ overrides: {} })), undefined);
});

test('minutesForTurns and formatMinutes: 34 seconds a turn, to the nearest half minute', () => {
  assert.equal(minutesForTurns(6), 3.5);
  assert.equal(minutesForTurns(8), 4.5);
  assert.equal(minutesForTurns(12), 7);
  assert.equal(formatMinutes(3.5), '3½');
  assert.equal(formatMinutes(4), '4');
  assert.equal(formatMinutes(0.5), '½');
});

test('Start\'s second line and spoken name follow who pays and the run\'s size', () => {
  const free = { who: 'host' as const, size: 2, turns: 6, minutes: minutesForTurns(6) };
  assert.equal(startSecondLine(free), `6${NBSP}turns, about 3½${NBSP}minutes`);
  assert.equal(startSpoken({ ...free, scenario: 'Mars Genesis' }), 'Start Mars Genesis: 6 turns, about 3 and a half minutes');
  assert.equal(startSpoken({ ...free, turns: 7, minutes: minutesForTurns(7), scenario: 'Mars Genesis' }), 'Start Mars Genesis: 7 turns, about 4 minutes');
  assert.equal(startSecondLine({ who: 'host', size: 2, turns: 1, minutes: minutesForTurns(1) }), `1${NBSP}turn, about ½${NBSP}minute`);
  assert.equal(startSpoken({ who: 'host', size: 2, turns: 1, minutes: minutesForTurns(1), scenario: 'Mars Genesis' }), 'Start Mars Genesis: 1 turn, about half a minute');

  const own = { who: 'own' as const, size: 2, turns: 6, minutes: 0 };
  assert.equal(startSecondLine(own), `6${NBSP}turns, on your own API key`);
  assert.equal(startSecondLine({ ...own, size: 24 }), `24${NBSP}leaders, 6${NBSP}turns, on your own API key`);
  assert.equal(startSpoken({ ...own, size: 24, scenario: 'Mars Genesis' }), 'Start Mars Genesis: 24 leaders, 6 turns, on your own API key');
  assert.equal(startSecondLine({ ...own, who: 'server', size: 300 }), `300${NBSP}leaders, 6${NBSP}turns, on this server’s API keys`);
  assert.equal(startSpoken({ ...own, who: 'server', scenario: 'Mars Genesis' }), 'Start Mars Genesis: 6 turns, on this server’s API keys');
});

test('effectiveLaunch preserves written orders and omits blank orders for both preset aliases', () => {
  const preset = mars.presets[0];
  const written = preset.leaders ?? [];
  assert.equal(written.length, 2);
  const instructions = '  Keep the reserve.\nWait.  ';
  const leaders = [
    { ...written[0], description: 'Check the stores.', instructions: ' \t\n' },
    { ...written[1], instructions },
  ];
  for (const alias of ['leaders', 'actors'] as const) {
    const scenario = { ...mars, presets: [{ id: preset.id, label: preset.label, [alias]: leaders }] };
    const launch = effectiveLaunch(facts(false), scenario, saved(), 2, 'server');
    const posted = JSON.parse(JSON.stringify(launch.body));
    assert.deepEqual(posted.actors.map((actor: { name: string }) => actor.name), written.map(leader => leader.name));
    assert.equal(Object.hasOwn(posted.actors[0], 'instructions'), false, alias);
    assert.equal(posted.actors[0].description, 'Check the stores.', alias);
    assert.equal(posted.actors[1].instructions, instructions, alias);
  }
});

test('effectiveLaunch omits orders a hand-written scenario gives as something other than text', () => {
  const preset = mars.presets[0];
  const written = preset.leaders ?? [];
  // A scenario file is read as JSON without a check on its preset leaders.
  const scenario = JSON.parse(JSON.stringify({
    ...mars,
    presets: [{ id: preset.id, label: preset.label, leaders: [
      { ...written[0], instructions: 42 },
      { ...written[1], instructions: ['Keep the reserve.'] },
    ] }],
  })) as typeof mars;
  const launch = effectiveLaunch(facts(false), scenario, saved(), 2, 'server');
  const posted = JSON.parse(JSON.stringify(launch.body));
  assert.deepEqual(posted.actors.map((actor: { name: string }) => actor.name), written.map(leader => leader.name));
  for (const actor of posted.actors) assert.equal(Object.hasOwn(actor, 'instructions'), false, actor.name);
});

test('the rate policy and run settings bound the turns sent by Start', () => {
  const server = facts(true);
  Object.assign(server.rateLimit, parseRateLimit({ allowed: true, remaining: 1, limit: 1, resetAt: 1, turns: 5 }));
  server.adminConfig = parseAdminConfig({ hostedDemo: true, demoCaps: { maxTurns: 6 }, run: { maxTurns: 7 } });
  const settings = saved();
  assert.equal(effectiveLaunch(server, lunar, settings, 2, 'host').body.turns, 5);
  const short = { ...lunar, setup: { ...lunar.setup, defaultTurns: 4 } };
  assert.equal(effectiveLaunch(server, short, settings, 2, 'host').body.turns, 4);
  assert.equal(effectiveLaunch(server, lunar, settings, 2, 'own').body.turns, 7);
});

test('the figures set on Run go into the words and the body, for their own scenario alone', () => {
  const settings = {
    ...readLaunchSettings(storageOf({ [RUN_FIGURES_KEY]: { 'mars-genesis': { turns: 4, timePerTurn: 2, startTime: 2050, population: 240, seed: 7 } } })),
    overrides: { openai: 'sk-test' },
  };
  const own = effectiveLaunch(facts(true), mars, settings, 2, 'own');
  assert.equal(own.turns, 4);
  assert.equal(own.people, 240);
  const { turns, timePerTurn, startTime, population, seed } = own.body;
  assert.deepEqual({ turns, timePerTurn, startTime, population, seed }, { turns: 4, timePerTurn: 2, startTime: 2050, population: 240, seed: 7 });
  // Another scenario keeps its own. Lunar Outpost names no time a turn, so none is posted.
  const other = effectiveLaunch(facts(true), lunar, settings, 2, 'own');
  assert.deepEqual([other.turns, other.people, other.body.seed, other.body.startTime], [8, 50, 1200, 2030]);
  assert.equal('timePerTurn' in other.body, false);

  // A free run takes a figure set lower, and holds a higher one at its cap.
  const free = effectiveLaunch(facts(true), mars, { ...settings, overrides: {} }, 2, 'host');
  assert.deepEqual([free.turns, free.people], [4, 30]);
  const fewer = { ...saved(), figures: { 'mars-genesis': { turns: 40, population: 12 } } };
  // One person, set on a free run: a run on a key of one's own holds the scenario's five key people all the same.
  const one = { ...saved({ overrides: { openai: 'sk-test' } }), figures: { 'mars-genesis': { population: 1 } } };
  assert.equal(effectiveLaunch(facts(true), mars, one, 2, 'own').body.population, 5);
  assert.equal(effectiveLaunch(facts(true), mars, one, 2, 'host').body.population, 1);
  assert.deepEqual([effectiveLaunch(facts(true), mars, fewer, 2, 'host').turns, effectiveLaunch(facts(true), mars, fewer, 2, 'host').people], [6, 12]);
});

test('figures put back are the scenario’s own, over the turns of an earlier launch from Settings', () => {
  const storage = storageOf({ [LAST_LAUNCH_KEY]: { scenarioId: 'mars-genesis', turns: 12 } });
  assert.equal(effectiveTurns(facts(false), mars, readLaunchSettings(storage), 'server'), 12);
  writeRunFigures(storage, 'mars-genesis', {});
  assert.equal(effectiveTurns(facts(false), mars, readLaunchSettings(storage), 'server'), 6);
  // A run Start launched is no choice of turns: six on a free run stay the free run's.
  const started = storageOf({ [LAST_LAUNCH_KEY]: { scenarioId: 'lunar-outpost', turns: 6, quickstart: { scenarioId: 'lunar-outpost' } } });
  assert.equal(effectiveTurns(facts(false), lunar, readLaunchSettings(started), 'server'), 8);
});

test('a stored figure that is none is left out, and a field takes whole numbers in its bounds alone', () => {
  const read = readRunFigures(storageOf({ [RUN_FIGURES_KEY]: { a: { turns: 0, seed: 3, population: 2001, startTime: '5', timePerTurn: 2.5, other: 1 }, b: 7 } }));
  assert.deepEqual(read, { a: { seed: 3 } });
  for (const text of ['', ' ', '0', '-1', '2.5', '1e2', '2001']) assert.equal(figureFrom(text, FIGURE_BOUNDS.population), null, JSON.stringify(text));
  assert.equal(figureFrom(' 2000 ', FIGURE_BOUNDS.population), 2000);
});

test('rememberLaunch keeps the run Start posted without its keys, and the choices a free run does not name', () => {
  const storage = storageOf({ [LAST_LAUNCH_KEY]: { scenarioId: 'mars-genesis', provider: 'anthropic', economics: { profileId: 'quality' }, liveSearch: true, turns: 12 } });
  const launch = effectiveLaunch(facts(true), lunar, saved(), 2, 'host');
  rememberLaunch(storage, 'lunar-outpost', { ...launch.body, apiKey: 'sk-test', serperKey: 'search-key' });
  const kept = readLastLaunchConfig(storage)!;
  assert.equal(kept.scenarioId, 'lunar-outpost');
  assert.equal(kept.turns, 6);
  assert.deepEqual(kept.actors, JSON.parse(JSON.stringify(launch.body.actors)));
  assert.equal(JSON.stringify([...Object.keys(kept), ...Object.values(kept)]).includes('sk-test'), false);
  assert.equal('serperKey' in kept, false);
  assert.deepEqual(readModelChoice(storage), { provider: 'anthropic', profileId: 'quality', webSearch: true });
});

test('batch uses the explicit request, saved resolution or default for the selected profile', () => {
  const server = facts(true);
  server.adminConfig = parseAdminConfig({ hostedDemo: true, batch: { maxConcurrency: 5 } });
  for (const [economics, batch, posted] of [
    [undefined, 5, undefined],
    [{ profileId: 'quality' }, undefined, { profileId: 'quality' }],
    [{ profileId: 'quality', batch: { maxConcurrency: 4 } }, 4, { profileId: 'quality', batchConcurrency: 4 }],
    [{ profileId: 'quality', batch: { maxConcurrency: 4 }, batchConcurrency: 3 }, 3, { profileId: 'quality', batchConcurrency: 3 }],
    [{ batchConcurrency: 1.5 }, 5, {}],
    // Settings saved Economy with every free run, chosen or not: it is no choice of the visitor's.
    [{ profileId: 'economy' }, 5, undefined],
    [{ profileId: 'economy', batch: { maxConcurrency: 4 } }, 5, undefined],
  ] as const) {
    const launch = effectiveLaunch(server, mars, saved({ overrides: { openai: 'sk-test' }, lastLaunch: { economics } }), 24, 'own');
    assert.equal(launch.batch, batch);
    assert.deepEqual(launch.body.economics, posted);
  }
});

test('a twin\'s launch reads who pays from the keys its request posts, and is fixed', () => {
  // A key the server reads as one makes the run the visitor's, whatever the server is.
  assert.deepEqual(twinLaunch(facts(true), 'run-key-0001', { apiKey: 'sk-own' }), { runKey: 'run-key-0001', payer: 'own' });
  assert.equal(twinLaunch(facts(false), 'run-key-0001', { anthropicKey: 'sk-ant-own' }).payer, 'own');
  assert.equal(twinLaunch({ adminConfig: { status: 'loading' } }, 'run-key-0001', { apiKey: 'sk-own' }).payer, 'own');
  // No key, a blank one or a masked one: the host on the hosted demo, else this server.
  assert.equal(twinLaunch(facts(true), 'run-key-0001', {}).payer, 'host');
  assert.equal(twinLaunch(facts(true), 'run-key-0001', { apiKey: '  ' }).payer, 'host');
  assert.equal(twinLaunch(facts(true), 'run-key-0001', { apiKey: 'sk-...' }).payer, 'host');
  assert.equal(twinLaunch(facts(false), 'run-key-0001', {}).payer, 'server');
  // The server has not said which it is: a run with no key has no known payer.
  assert.equal(twinLaunch({ adminConfig: { status: 'loading' } }, 'run-key-0001', {}).payer, 'unknown');
  assert.equal(twinLaunch({ adminConfig: { status: 'error' } }, 'run-key-0001', {}).payer, 'unknown');
  assert.equal(Object.isFrozen(twinLaunch(facts(true), 'run-key-0001', {})), true);
});

test('a twin\'s usage shows only for its own-key launch under the run key the server named', () => {
  const own = twinLaunch(facts(true), 'run-key-0001', { apiKey: 'sk-own' });
  assert.equal(twinUsageShown(own, 'run-key-0001'), true);
  // Before any acknowledgement, with none, or under another run's key.
  assert.equal(twinUsageShown(own, null), false);
  assert.equal(twinUsageShown(own, undefined), false);
  assert.equal(twinUsageShown(own, ''), false);
  assert.equal(twinUsageShown(own, 'run-key-0002'), false);
  // A launch the page does not hold, and every payer but the visitor.
  assert.equal(twinUsageShown(null, 'run-key-0001'), false);
  assert.equal(twinUsageShown(twinLaunch(facts(true), 'run-key-0001', {}), 'run-key-0001'), false);
  assert.equal(twinUsageShown(twinLaunch(facts(false), 'run-key-0001', {}), 'run-key-0001'), false);
  assert.equal(twinUsageShown(twinLaunch({ adminConfig: { status: 'loading' } }, 'run-key-0001', {}), 'run-key-0001'), false);
});

test('Start follows the provider chosen in Settings since the last launch: its model on every role, its address, and the launch’s other settings', () => {
  const storage = storageOf({
    [LAST_LAUNCH_KEY]: { scenarioId: 'mars-genesis', provider: 'openai', models: { commander: 'gpt-5.4-mini' }, turns: 4 },
    [MODEL_CHOICE_KEY]: { provider: 'ollama', model: 'qwen2.5:7b', baseUrl: 'http://192.168.1.20:11434' },
  });
  const launch = effectiveLaunch(facts(false), mars, readLaunchSettings(storage), 2, 'server');
  assert.equal(launch.body.provider, 'ollama');
  assert.equal(launch.body.baseUrl, 'http://192.168.1.20:11434');
  assert.deepEqual([...new Set(Object.values(launch.body.models as Record<string, string>))], ['qwen2.5:7b']);
  assert.equal(launch.turns, 4, 'the last launch’s turns stand');
  assert.equal(launch.provider, 'ollama', 'and the words name where the run goes');
});

test('Start posts the profile, the roles changed by hand and web search chosen in Settings, with no launch before it', () => {
  const chosen = {
    provider: 'openai', profileId: 'economy', webSearch: true,
    byProvider: { openai: { roles: { judge: 'gpt-6.2-sol' } }, anthropic: { roles: { judge: 'claude-opus-5-5' } } },
  };
  const own = { ...readLaunchSettings(storageOf({ [MODEL_CHOICE_KEY]: chosen })), overrides: { openai: 'sk-test', serper: 'search-key' } };
  const { body } = effectiveLaunch(facts(true), mars, own, 2, 'own');
  assert.equal(body.provider, 'openai');
  assert.deepEqual(body.economics, { profileId: 'economy' });
  assert.deepEqual(body.models, { judge: 'gpt-6.2-sol' }, 'the changed role alone');
  assert.equal(body.liveSearch, true);

  // No role changed by hand: no models at all, so the server runs the profile's own.
  const none = { ...readLaunchSettings(storageOf({ [MODEL_CHOICE_KEY]: { ...chosen, byProvider: {} } })), overrides: { openai: 'sk-test' } };
  const plain = effectiveLaunch(facts(true), mars, none, 2, 'own').body;
  assert.equal('models' in plain, false);
  assert.equal(plain.liveSearch, false, 'no search key: not posted as on');
});

test('while the server has not said which keys it holds, a run is posted web search as it was chosen', () => {
  const unread: ServerFacts = { ...facts(false), adminConfig: { status: 'error' } };
  const settings = saved({ overrides: { openai: 'sk-test' }, choice: { webSearch: true } });
  assert.equal(effectiveLaunch(unread, mars, settings, 2, 'own').body.liveSearch, true, 'Start');
  assert.equal(relaunchConfig(unread.adminConfig, { liveSearch: true }, settings).liveSearch, true, 'Run again');
  // Once it says it holds none, and the visitor has none, the run is not told to search.
  const read: ServerFacts = { ...unread, adminConfig: { status: 'ready', hostedDemo: false, keys: { serper: false } } };
  assert.equal(effectiveLaunch(read, mars, settings, 2, 'own').body.liveSearch, false);
});
