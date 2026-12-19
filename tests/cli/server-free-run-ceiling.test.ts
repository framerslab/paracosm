/**
 * RATE_LIMIT_GLOBAL on a hosted server: the day's free runs across every
 * address, for each way a run starts on the host's keys (/setup, its fork,
 * a Digital Twin run and /simulate), what a refused caller is told, and that
 * a run on the caller's own key starts all the same and is not counted.
 */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import type { WorldModel } from '../../src/runtime/world-model/index.js';
import { atlasLab, withVisitors, type RunServerOptions } from './helpers/run-server.js';
import { templateScenario } from './helpers/scenario-template.js';

const HOSTED = {
  PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: 'host-openai-key-of-this-test', ANTHROPIC_API_KEY: '',
  PARACOSM_CLIENT_IP_HEADER: 'x-real-ip',
};
const RUN = { actors: marsScenario.presets[0].leaders, turns: 1, scenarioId: marsScenario.id };
const TWIN = { subject: { id: 's', name: 'S' }, intervention: { id: 'i', name: 'I', description: 'd' }, options: { maxTurns: 1 } };
const USED_UP = /free runs for today are used up/;

interface Refusal { error: string; scope?: string; limit: number; remaining: number; resetAt: number }
interface Allowance { compile?: { remaining: number; scope?: string }; allowed: boolean; remaining: number; limit: number; resetAt: number; resetAtISO: string; scope?: string }

/** What a browser adds to a request one of this site's pages sends. */
const FROM_PAGE = { 'sec-fetch-site': 'same-origin' };

/** Runs `body` with a caller at each address: what it posts, and the day's allowance it reads. A caller is a page of the site unless `headers` says otherwise. */
async function withCallers(
  env: NodeJS.ProcessEnv,
  body: (at: (address: string, headers?: Record<string, string>) => { post(path: string, payload: unknown): Promise<Response>; allowance(): Promise<Allowance> }) => Promise<void>,
  options: RunServerOptions = {},
): Promise<void> {
  const log = mock.method(console, 'log', () => {});
  try {
    await withVisitors(async api => {
      await body((address, headers = FROM_PAGE) => {
        const caller = api.cookied({ 'x-real-ip': address, ...headers });
        return { post: (path, payload) => caller.post(path, payload), allowance: () => caller.json<Allowance>('/rate-limit') };
      });
    }, { maxSimsPerDay: 3, maxRuns: 50, ...options, env: { ...HOSTED, ...env } as Record<string, string> });
  } finally {
    log.mock.restore();
  }
}

const statusOf = async (answer: Promise<Response>): Promise<number> => {
  const res = await answer;
  await res.text();
  return res.status;
};

test('with a ceiling of 2 a third address is refused for the demo, and its own-key run starts', async () => {
  await withCallers({ RATE_LIMIT_GLOBAL: '2' }, async at => {
    assert.equal(await statusOf(at('198.51.100.1').post('/setup', RUN)), 200);
    assert.deepEqual([(await at('198.51.100.3').allowance()).remaining, (await at('198.51.100.3').allowance()).allowed], [1, true]);
    // A run on a caller's own key is not counted.
    assert.equal(await statusOf(at('198.51.100.7').post('/setup', { ...RUN, apiKey: 'sk-visitor-key-of-this-test' })), 200);
    assert.equal(await statusOf(at('198.51.100.2').post('/setup', RUN)), 200);

    const third = at('198.51.100.3');
    const allowance = await third.allowance();
    assert.deepEqual({ allowed: allowance.allowed, remaining: allowance.remaining, scope: allowance.scope }, { allowed: false, remaining: 0, scope: 'demo' });
    const midnight = new Date();
    midnight.setUTCHours(24, 0, 0, 0);
    assert.equal(allowance.resetAtISO, midnight.toISOString());

    const refused = await third.post('/setup', RUN);
    assert.equal(refused.status, 429);
    const seconds = Number(refused.headers.get('retry-after'));
    assert.ok(seconds > 0 && seconds <= 86_400, `Retry-After ${seconds}`);
    const body = await refused.json() as Refusal;
    assert.match(body.error, USED_UP);
    assert.match(body.error, /your own API key/);
    assert.deepEqual([body.scope, body.remaining, body.resetAt], ['demo', 0, allowance.resetAt]);

    assert.equal(await statusOf(third.post('/setup', { ...RUN, apiKey: 'sk-visitor-key-of-this-test' })), 200);
  });
});

test('an address past its own allowance is refused as the address, in the words it had', async () => {
  await withCallers({ RATE_LIMIT_GLOBAL: '5' }, async at => {
    assert.equal(await statusOf(at('198.51.100.1').post('/setup', RUN)), 200);
    const refused = await at('198.51.100.1').post('/setup', RUN);
    const body = await refused.json() as Refusal;
    assert.equal(refused.status, 429);
    assert.equal(body.scope, 'address');
    assert.match(body.error, /^Rate limit exceeded\. Maximum 1 simulations per day\./);
    assert.equal((await at('198.51.100.1').allowance()).scope, 'address');
  }, { maxSimsPerDay: 1 });
});

test('starts that arrive together cannot pass the last slot of the ceiling', async () => {
  await withCallers({ RATE_LIMIT_GLOBAL: '2' }, async at => {
    const statuses = await Promise.all(Array.from({ length: 8 }, (_, i) => statusOf(at(`198.51.100.${i + 1}`).post('/setup', RUN))));
    assert.equal(statuses.filter(status => status === 200).length, 2, statuses.join(', '));
    assert.equal(statuses.filter(status => status === 429).length, 6, statuses.join(', '));
  });
});

test('a start the server has no room for spends nothing of the ceiling', async () => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await withCallers({ RATE_LIMIT_GLOBAL: '2' }, async at => {
    assert.equal(await statusOf(at('198.51.100.1').post('/setup', RUN)), 200);
    assert.equal(await statusOf(at('198.51.100.2').post('/setup', RUN)), 503);
    assert.equal(await statusOf(at('198.51.100.2').post('/api/quickstart/simulate-intervention', TWIN)), 503);
    assert.deepEqual([(await at('198.51.100.2').allowance()).allowed, (await at('198.51.100.2').allowance()).remaining], [true, 1]);
    release();
  }, {
    maxRuns: 1,
    runner: () => held,
    extra: { getDigitalTwinWorld: async () => ({ scenario: marsScenario, intervene: async () => ({ metadata: {} }) }) as unknown as WorldModel },
  });
});

test('a Digital Twin run counts once, and past the ceiling is refused in the same words', async () => {
  await withCallers({ RATE_LIMIT_GLOBAL: '1' }, async at => {
    assert.equal(await statusOf(at('198.51.100.1').post('/api/quickstart/simulate-intervention', TWIN)), 200);
    const refused = await at('198.51.100.2').post('/api/quickstart/simulate-intervention', TWIN);
    assert.equal(refused.status, 429);
    const body = await refused.json() as Refusal;
    assert.equal(body.scope, 'demo');
    assert.match(body.error, USED_UP);
    assert.equal(await statusOf(at('198.51.100.2').post('/api/quickstart/simulate-intervention', { ...TWIN, apiKey: 'sk-visitor-key-of-this-test' })), 200);
  }, {
    extra: { getDigitalTwinWorld: async () => ({ scenario: marsScenario, intervene: async () => ({ metadata: {} }) }) as unknown as WorldModel },
  });
});

test('a fork counts once, and past the ceiling is refused', async () => {
  const fork = {
    actors: [atlasLab.presets[0].leaders[0]], turns: 6, seed: 11, captureSnapshots: true,
    forkFrom: {
      atTurn: 1,
      parentArtifact: {
        metadata: { runId: 'parent-1', scenario: { id: atlasLab.id, name: 'Atlas Lab' }, mode: 'turn-loop', startedAt: '2026-10-30T20:24:31.000Z' },
        scenarioExtensions: {
          kernelSnapshotsPerTurn: [1, 2].map(turn => ({ snapshotVersion: 1, scenarioId: atlasLab.id, turn, time: turn, state: {}, rngState: 0, startTime: 1, seed: 11 })),
        },
      },
    },
  };
  await withCallers({ RATE_LIMIT_GLOBAL: '2' }, async at => {
    assert.equal(await statusOf(at('198.51.100.1').post('/setup', fork)), 200);
    assert.equal((await at('198.51.100.3').allowance()).remaining, 1);
    assert.equal(await statusOf(at('198.51.100.2').post('/setup', fork)), 200);
    const refused = await at('198.51.100.3').post('/setup', fork);
    assert.equal(refused.status, 429);
    assert.equal((await refused.json() as Refusal).scope, 'demo');
  });
});

test('/simulate counts a run it starts and nothing for a body it refuses, and past the ceiling is refused', async () => {
  const leader = { name: 'Ada', archetype: 'Planner', unit: 'Lab', hexaco: { openness: 0.5, conscientiousness: 0.5, extraversion: 0.5, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.5 } };
  const payload = { scenario: { id: marsScenario.id }, leader, options: { maxTurns: 1 } };
  await withCallers({ RATE_LIMIT_GLOBAL: '1', PARACOSM_ENABLE_SIMULATE_ENDPOINT: 'true' }, async at => {
    assert.equal(await statusOf(at('198.51.100.1').post('/simulate', { scenario: { id: marsScenario.id } })), 400);
    assert.equal((await at('198.51.100.1').allowance()).remaining, 1, 'a body the route refuses costs no run');
    // The compile spends the host's key before it fails, so it keeps the run it was charged.
    assert.equal(await statusOf(at('198.51.100.1').post('/simulate', payload)), 502);
    const refused = await at('198.51.100.2').post('/simulate', payload);
    assert.equal(refused.status, 429);
    const body = await refused.json() as Refusal;
    assert.equal(body.scope, 'demo');
    assert.match(body.error, USED_UP);
  }, { compileScenario: async () => { throw new Error('compile unavailable'); } });
});

test('unset, the ceiling is 40 runs a day on the hosted demo and off elsewhere; 0 turns it off', async () => {
  for (const [env, admitted] of [
    [{}, 40],
    [{ RATE_LIMIT_GLOBAL: 'lots' }, 40],
    [{ RATE_LIMIT_GLOBAL: '0' }, 42],
    [{ PARACOSM_HOSTED_DEMO: '' }, 42],
  ] as const) {
    const warn = mock.method(console, 'warn', () => {});
    try {
      await withCallers({ RATE_LIMIT_GLOBAL: undefined, ...env }, async at => {
        let started = 0;
        for (let i = 1; i <= 42; i++) if (await statusOf(at(`198.51.100.${i}`).post('/setup', RUN)) === 200) started += 1;
        assert.equal(started, admitted, JSON.stringify(env));
      });
    } finally {
      warn.mock.restore();
    }
  }
});

test('with RATE_LIMIT=0 there is no limiter, and the ceiling does not apply', async () => {
  await withCallers({ RATE_LIMIT_GLOBAL: '1' }, async at => {
    assert.equal(await statusOf(at('198.51.100.1').post('/setup', RUN)), 200);
    assert.equal(await statusOf(at('198.51.100.2').post('/setup', RUN)), 200);
    assert.deepEqual(await at('198.51.100.2').allowance(), { unlimited: true, ip: '198.51.100.2' });
  }, { maxSimsPerDay: 0 });
});

test('requests no page sent use 10 of the 40 runs a day, and a page still starts one', async () => {
  await withCallers({ RATE_LIMIT_GLOBAL: undefined }, async at => {
    for (let i = 1; i <= 10; i++) assert.equal(await statusOf(at(`198.51.100.${i}`, {}).post('/setup', RUN)), 200, `script ${i}`);
    const refused = await at('198.51.100.11', {}).post('/setup', RUN);
    assert.equal(refused.status, 429);
    const body = await refused.json() as Refusal;
    assert.deepEqual([body.scope, body.limit], ['demo', 10]);
    const page = at('198.51.100.11');
    assert.deepEqual([(await page.allowance()).allowed, (await page.allowance()).remaining], [true, 3]);
    assert.equal(await statusOf(page.post('/setup', RUN)), 200);
  });
});

test('the hosted demo compiles for pages and scripts under one total a day, and an own key needs none of it', async () => {
  const compile = (id: string, extra = {}) => ({ scenario: templateScenario(id), webSearch: false, ...extra });
  await withCallers({ COMPILE_LIMIT_GLOBAL: '2' }, async at => {
    assert.equal(await statusOf(at('198.51.100.1').post('/compile', compile('total-one'))), 200);
    assert.equal(await statusOf(at('198.51.100.2').post('/compile', compile('total-two'))), 200);
    const refused = await at('198.51.100.3').post('/compile', compile('total-three'));
    assert.equal(refused.status, 429);
    const body = await refused.json() as Refusal;
    assert.deepEqual([body.scope, body.limit, body.remaining], ['demo', 2, 0]);
    assert.match(body.error, /free compiles for today are used up/);
    const { compile: left } = await at('198.51.100.3').allowance();
    assert.deepEqual([left?.remaining, left?.scope], [0, 'demo']);
    assert.equal(await statusOf(at('198.51.100.3').post('/compile', compile('total-own', { apiKey: 'sk-visitor-key-of-this-test' }))), 200);
  }, { compileScenario: async json => ({ ...marsScenario, id: String(json.id) }) as never });
});
