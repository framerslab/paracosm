/**
 * RATE_LIMIT, the number of runs per IP address per day on the server's own
 * keys, reads as a whole number of zero or more. Any other value keeps the
 * default of one run and logs one warning that names it, so a typo in the
 * server's environment cannot switch the limit off. The hourly chat limits
 * and the cap on concurrent chat calls read the same way.
 */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEMO_EXECUTION, DEMO_PROVIDER } from '../../src/cli/sim-config.js';
import { hostedRunModels } from '../../src/server/hosted-model-policy.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { createNoopRunHistoryStore } from '../../src/server/stores/run-history.js';
import { createMarsServer } from '../../src/server/server-app.js';
import { withVisitors } from './helpers/run-server.js';
import { templateScenario } from './helpers/scenario-template.js';

interface RateLimitStatus {
  ip: string;
  allowed?: boolean;
  remaining?: number;
  resetAt?: number;
  resetAtISO?: string;
  turns?: number;
  provider?: string;
  models?: unknown;
  limit?: number;
  unlimited?: boolean;
}

/** Starts a server with `env`, reads GET /rate-limit, and returns it with the warnings logged while the server started. */
async function rateLimitWith(env: NodeJS.ProcessEnv): Promise<{ status: RateLimitStatus; repeated: RateLimitStatus; warnings: string[] }> {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-rate-limit-'));
  const warn = mock.method(console, 'warn', () => {});
  const unset = { PARACOSM_HOSTED_DEMO: '', PARACOSM_PLATFORM_API: '', RATE_LIMIT: undefined, CHAT_RATE_LIMIT: undefined, CHAT_RATE_LIMIT_GLOBAL: undefined, CHAT_CONCURRENCY: undefined };
  const server = createMarsServer({ env: { ...process.env, ...unset, ...env, APP_DIR: appDir }, runPairSimulations: async () => {} });
  try {
    server.listen(0);
    await once(server, 'listening');
    const { port } = server.address() as { port: number };
    const read = async () => {
      const res = await fetch(`http://127.0.0.1:${port}/rate-limit`);
      assert.equal(res.status, 200);
      return await res.json() as RateLimitStatus;
    };
    const status = await read();
    const repeated = await read();
    const warnings = warn.mock.calls
      .map((call) => call.arguments.map(String).join(' '))
      .filter((line) => line.includes('[rate-limit]'));
    return { status, repeated, warnings };
  } finally {
    warn.mock.restore();
    if (server.listening) {
      server.close();
      await once(server, 'close');
    }
    rmSync(appDir, { recursive: true, force: true });
  }
}

for (const value of ['abc', '-1', '2.5', '10abc', '']) {
  test(`RATE_LIMIT=${JSON.stringify(value)} keeps the default of one run per IP address per day`, async () => {
    const { status, warnings } = await rateLimitWith({ RATE_LIMIT: value });

    assert.equal(status.unlimited, undefined, 'the limit must stay on');
    assert.equal(status.limit, 1);
    if (value === '') {
      assert.deepEqual(warnings, [], 'an empty value is the same as an unset one');
    } else {
      assert.equal(warnings.length, 1, 'expected one warning');
      assert.ok(warnings[0].includes(JSON.stringify(value)), `the warning must name ${JSON.stringify(value)}: ${warnings[0]}`);
    }
  });
}

test('RATE_LIMIT=3 allows three runs and RATE_LIMIT=0 turns the limit off, without a warning', async () => {
  const three = await rateLimitWith({ RATE_LIMIT: '3' });
  assert.equal(three.status.limit, 3);
  assert.deepEqual(three.warnings, []);

  const off = await rateLimitWith({ RATE_LIMIT: '0' });
  assert.equal(off.status.unlimited, true);
  assert.deepEqual(off.warnings, []);
});

test('hosted rate limit identifies the billed run', async () => {
  const { status: answer, repeated } = await rateLimitWith({ PARACOSM_HOSTED_DEMO: 'true', RATE_LIMIT: '3' });
  assert.equal(answer.ip, '127.0.0.1');
  assert.equal(answer.allowed, true);
  assert.equal(answer.remaining, 3);
  assert.equal(answer.limit, 3);
  assert.ok(answer.resetAt && answer.resetAt > Date.now());
  assert.equal(answer.resetAtISO, new Date(answer.resetAt).toISOString());
  assert.equal(answer.turns, DEMO_EXECUTION.maxTurns);
  assert.equal(answer.provider, DEMO_PROVIDER);
  assert.deepEqual(answer.models, hostedRunModels());
  assert.deepEqual(repeated, answer);
});

test('local and unlimited replies keep their shape', async () => {
  for (const env of [{}, { PARACOSM_PLATFORM_API: 'true' }]) {
    const { status } = await rateLimitWith({ ...env, RATE_LIMIT: '1' });
    assert.equal(status.remaining, 1);
    for (const key of ['turns', 'provider', 'models']) {
      assert.equal(Object.hasOwn(status, key), false, key);
    }
  }
  for (const env of [{}, { PARACOSM_PLATFORM_API: 'true' }, { PARACOSM_HOSTED_DEMO: 'true' }]) {
    const { status } = await rateLimitWith({ ...env, RATE_LIMIT: '0' });
    assert.deepEqual(status, { unlimited: true, ip: '127.0.0.1' });
  }
});

test('a chat limit that is not a whole number logs a warning that names it', async () => {
  const { status, warnings } = await rateLimitWith({ CHAT_RATE_LIMIT: 'many', CHAT_RATE_LIMIT_GLOBAL: 'lots', CHAT_CONCURRENCY: 'four' });

  assert.equal(status.limit, 1);
  assert.equal(warnings.length, 3, `expected one warning per chat limit: ${warnings.join(' | ')}`);
  assert.ok(warnings.some((line) => line.includes('CHAT_RATE_LIMIT=') && line.includes('"many"')));
  assert.ok(warnings.some((line) => line.includes('CHAT_RATE_LIMIT_GLOBAL=') && line.includes('"lots"')));
  assert.ok(warnings.some((line) => line.includes('CHAT_CONCURRENCY=') && line.includes('"four"')));
});


for (const kind of ['run', 'compile'] as const) {
  test(`a host-billed ${kind} logs no client address`, async () => {
    const appDir = mkdtempSync(join(tmpdir(), 'paracosm-limit-logs-'));
    const log = mock.method(console, 'log', () => {});
    const server = createMarsServer({
      env: {
        ...process.env, APP_DIR: appDir, PARACOSM_OUTPUT_DIR: join(appDir, 'runs'),
        PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: 'host-openai-key-of-this-test', PARACOSM_CLIENT_IP_HEADER: '',
        ANTHROPIC_API_KEY: '',
      },
      maxSimsPerDay: 1,
      runHistoryStore: createNoopRunHistoryStore(),
      runPairSimulations: async () => {},
      compileScenario: async json => ({ ...marsScenario, id: String(json.id) }) as never,
    });
    try {
      server.listen(0);
      await once(server, 'listening');
      const { port } = server.address() as { port: number };
      const base = `http://127.0.0.1:${port}`;
      const status = await (await fetch(`${base}/rate-limit`)).json() as { ip: string };
      assert.ok(status.ip);
      const count = kind === 'run' ? 2 : 6;
      for (let i = 0; i < count; i++) {
        const res = await fetch(`${base}/${kind === 'run' ? 'setup' : 'compile'}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(kind === 'run'
            ? { actors: marsScenario.presets[0].leaders, turns: 1, scenarioId: marsScenario.id }
            : { scenario: templateScenario(`log-compile-${i}`), webSearch: false }),
        });
        await res.text();
        assert.equal(res.status, i === count - 1 ? 429 : 200);
      }
      const lines = log.mock.calls.map(call => call.arguments.map(String).join(' '))
        .filter(line => line.includes('[rate-limit]'));
      assert.ok(lines.length > 0, 'the requests produce limit log lines');
      assert.ok(lines.some(line => /0 remaining of/.test(line)), 'the remaining count is kept');
      for (const line of lines) assert.equal(line.includes(status.ip), false, line);
    } finally {
      log.mock.restore();
      if (server.listening) {
        server.closeAllConnections();
        server.close();
        await once(server, 'close');
      }
      rmSync(appDir, { recursive: true, force: true });
    }
  });
}


test('a run refused at the day\'s limit says when the day\'s count resets, as GET /rate-limit does', async () => {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-refusal-reset-'));
  const log = mock.method(console, 'log', () => {});
  const server = createMarsServer({
    env: {
      ...process.env, APP_DIR: appDir, PARACOSM_OUTPUT_DIR: join(appDir, 'runs'),
      PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: 'host-openai-key-of-this-test', PARACOSM_CLIENT_IP_HEADER: '',
      ANTHROPIC_API_KEY: '',
    },
    maxSimsPerDay: 1,
    runHistoryStore: createNoopRunHistoryStore(),
    runPairSimulations: async () => {},
  });
  try {
    server.listen(0);
    await once(server, 'listening');
    const { port } = server.address() as { port: number };
    const base = `http://127.0.0.1:${port}`;
    const post = () => fetch(`${base}/setup`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actors: marsScenario.presets[0].leaders, turns: 1, scenarioId: marsScenario.id }),
    });
    const first = await post();
    await first.text();
    assert.equal(first.status, 200);
    const refused = await post();
    assert.equal(refused.status, 429);
    const body = await refused.json() as { remaining?: unknown; resetAt?: unknown };
    const count = await (await fetch(`${base}/rate-limit`)).json() as { remaining: number; resetAt: number };
    assert.equal(body.remaining, 0);
    assert.equal(count.remaining, 0);
    // The page keeps the refusal until a count for a later day says a run is left: it needs this day's reset time.
    assert.equal(body.resetAt, count.resetAt);
  } finally {
    log.mock.restore();
    if (server.listening) {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    }
    rmSync(appDir, { recursive: true, force: true });
  }
});

test('limit log lines name no client address', () => {
  const source = readFileSync(new URL('../../src/server/server-app.ts', import.meta.url), 'utf8');
  const logs = [...source.matchAll(/`(?:\\[\s\S]|[^`\\])*`/g)]
    .map(match => match[0]).filter(literal => literal.includes('[rate-limit]'));
  assert.ok(logs.length >= 10, 'covers the limit log statements');
  for (const literal of logs) {
    const expressions = [...literal.matchAll(/\$\{([^}]*)\}/g)].map(match => match[1]);
    for (const expression of expressions) {
      assert.doesNotMatch(expression, /\b(?:ip|rateIp|clientIp|\w*address\w*)\b/i);
    }
  }
});


test('readable compile admissions are atomic and share the daily allowance across model payers', async t => {
  const now = Date.UTC(2026, 10, 29, 12);
  const midnight = Date.UTC(2026, 10, 30);
  t.mock.timers.enable({ apis: ['Date'], now });
  const path = '/api/quickstart/compile-from-seed';
  const pending: Array<() => void> = [];
  await withVisitors(async ({ cookied }) => {
    const owner = cookied();
    const allowance = async (remaining: number, resetAt = midnight) => {
      const counters = await owner.json<RateLimitStatus & { compile: unknown }>('/rate-limit');
      assert.equal(counters.remaining, 1);
      assert.deepEqual(counters.compile, { remaining, limit: 5, resetAt });
    };
    const payload = (variant: number, own = false) => ({
      seedText: `Harbour ${variant} must decide whether to repair the damaged quay or move its fuel depot. `.repeat(4),
      readBeforeLoad: true,
      ...(own ? { apiKey: 'fixture-own-model' } : {}),
    });
    await allowance(5);
    await allowance(5);
    const requests = await Promise.all(Array.from({ length: 5 }, (_, i) => owner.post(path, payload(i))));
    const accepted = requests.map((response, index) => ({ response, index })).filter(item => item.response.status === 202);
    const refused = requests.find(response => response.status === 503);
    assert.equal(accepted.length, 4);
    assert.ok(refused);
    assert.equal(refused.headers.get('retry-after'), '60');
    assert.deepEqual(await refused.json().then(body => [body.capacity, body.retryAfter]), [4, 60]);
    const { response, index } = accepted[0];
    const { jobId } = await response.json();
    const fourth = await accepted[3].response.json();
    const fourthStatus = await owner.post(`${path}/status`, { jobId: fourth.jobId, readBeforeLoad: true });
    assert.equal(fourthStatus.status, 200);
    assert.deepEqual(await fourthStatus.json(), {
      jobId: fourth.jobId,
      status: 'pending',
      startedAt: now,
      elapsedMs: 0,
      cached: false,
      steps: [],
      searches: [],
      sources: [],
      milestones: [],
    });
    await allowance(1);
    const duplicate = await owner.post(path, payload(index));
    assert.equal(duplicate.status, 202);
    assert.deepEqual(await duplicate.json(), { jobId, status: 'pending' });
    for (const finish of pending.splice(0)) finish();
    const hit = await owner.post(path, payload(index));
    assert.equal(hit.status, 200);
    assert.equal((await hit.json()).jobId, jobId);
    assert.equal((await owner.post(path, payload(5, true))).status, 202);

    for (const own of [false, true]) {
      const limit = await owner.post(path, payload(6, own));
      assert.equal(limit.status, 429);
      assert.deepEqual(await limit.json().then(body => [body.remaining, body.limit, body.resetAt]), [0, 5, midnight]);
    }
    for (const finish of pending.splice(0)) finish();
    await allowance(0);
    t.mock.timers.tick(midnight - now);
    await allowance(5, midnight + 86_400_000);
  }, {
    maxSimsPerDay: 1,
    env: { PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: 'fixture-host-model' },
    extra: {
      compileFromSeed: () => new Promise(resolve => {
        pending.push(() => resolve({ ...marsScenario, id: 'daily-count-fixture' }));
      }),
    },
  });
});
