/**
 * The day's ceiling on free runs across every address (RATE_LIMIT_GLOBAL),
 * under each address's own allowance: what it refuses, what a refusal and a
 * refund leave, and that it lives in the limiter's state file.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IpRateLimiter } from '../../src/server/rate-limiter.js';

const NOW = Date.UTC(2026, 11, 18, 12);
const MIDNIGHT = Date.UTC(2026, 11, 19);
const DAY = 86_400_000;

/** A limiter with `perDay` runs an address and `ceiling` runs a day across every address. */
const limiterWith = (perDay: number, ceiling: number, path: string | null = null) =>
  new IpRateLimiter(perDay, 5, 30, path, 500, 20, ceiling);

test('past the ceiling a fresh address is refused for the demo, and its own allowance is untouched', t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  const limiter = limiterWith(3, 2);
  try {
    limiter.record('198.51.100.1');
    limiter.record('198.51.100.2');
    assert.deepEqual(limiter.check('198.51.100.3'), { allowed: false, remaining: 0, resetAt: MIDNIGHT, limit: 2, scope: 'demo' });
    // A refund opens a slot: the refused address has its whole allowance, held to the one slot left.
    limiter.unrecord('198.51.100.1');
    assert.deepEqual(limiter.check('198.51.100.3'), { allowed: true, remaining: 1, resetAt: MIDNIGHT, limit: 3 });
    assert.equal(limiter.stats().sim.some(entry => entry.ip === '198.51.100.3'), false, 'a refusal adds no entry');
  } finally {
    limiter.destroy();
  }
});

test('an address past its own allowance is refused as the address, whether or not the ceiling is reached', () => {
  const limiter = limiterWith(1, 2);
  try {
    limiter.record('198.51.100.1');
    assert.equal(limiter.check('198.51.100.1').scope, 'address');
    assert.equal(limiter.check('198.51.100.2').allowed, true);
    limiter.record('198.51.100.2');
    assert.equal(limiter.check('198.51.100.1').scope, 'address');
    assert.equal(limiter.check('198.51.100.3').scope, 'demo');
  } finally {
    limiter.destroy();
  }
});

test('the runs left are never more than the ceiling has left', () => {
  const limiter = limiterWith(3, 4);
  try {
    assert.equal(limiter.check('198.51.100.9').remaining, 3);
    const tight = limiterWith(3, 1);
    assert.equal(tight.check('198.51.100.9').remaining, 1, 'before the first run of the day too');
    tight.destroy();
    limiter.record('198.51.100.1');
    limiter.record('198.51.100.2');
    limiter.record('198.51.100.3');
    assert.deepEqual([limiter.check('198.51.100.9').remaining, limiter.check('198.51.100.9').limit], [1, 3]);
  } finally {
    limiter.destroy();
  }
});

test('a refund gives a run back to the address and to the ceiling, once', () => {
  const limiter = limiterWith(1, 2);
  try {
    limiter.record('198.51.100.1');
    limiter.record('198.51.100.2');
    limiter.unrecord('198.51.100.1');
    assert.equal(limiter.check('198.51.100.1').allowed, true, 'the address has its run back');
    assert.equal(limiter.check('198.51.100.3').allowed, true, 'the ceiling has its slot back');
    // An address with nothing charged has nothing to give back.
    limiter.unrecord('198.51.100.1');
    limiter.unrecord('198.51.100.8');
    limiter.record('198.51.100.3');
    assert.equal(limiter.check('198.51.100.4').scope, 'demo');
  } finally {
    limiter.destroy();
  }
});

test('the ceiling opens again at 00:00 UTC, and a refund of the day before takes nothing from the new day', t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  const limiter = limiterWith(1, 1);
  try {
    limiter.record('198.51.100.1');
    t.mock.timers.tick(MIDNIGHT - NOW - 1);
    assert.equal(limiter.check('198.51.100.2').scope, 'demo');
    t.mock.timers.tick(1);
    assert.deepEqual(limiter.check('198.51.100.2'), { allowed: true, remaining: 1, resetAt: MIDNIGHT + DAY, limit: 1 });
    limiter.record('198.51.100.2');
    limiter.unrecord('198.51.100.1');
    assert.equal(limiter.check('198.51.100.3').scope, 'demo');
  } finally {
    limiter.destroy();
  }
});

test('a ceiling of 0 is off, and so is one left out', () => {
  for (const limiter of [limiterWith(1, 0), new IpRateLimiter(1, 5, 30)]) {
    try {
      for (let i = 1; i <= 60; i++) limiter.record(`198.51.100.${i}`);
      assert.deepEqual([limiter.check('203.0.113.1').allowed, limiter.check('203.0.113.1').remaining], [true, 1]);
    } finally {
      limiter.destroy();
    }
  }
});

test('the ceiling is kept in the state file, so a restart does not reset it', t => {
  const dir = mkdtempSync(join(tmpdir(), 'paracosm-ceiling-'));
  const path = join(dir, 'limits.json');
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: NOW });
  const open: IpRateLimiter[] = [];
  const start = () => {
    const limiter = limiterWith(3, 2, path);
    open.push(limiter);
    return limiter;
  };
  try {
    const first = start();
    first.record('198.51.100.1');
    first.record('198.51.100.2');
    // Written with the charge: a restart right after a start finds it.
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')).simGlobal, { count: 2, resetAt: MIDNIGHT });
    assert.equal(start().check('198.51.100.3').scope, 'demo');
    // Read back on a later day, the count is over.
    t.mock.timers.tick(DAY);
    assert.equal(start().check('198.51.100.3').allowed, true);
  } finally {
    for (const limiter of open) limiter.destroy();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a state file with no ceiling, or one that does not read, loads with the addresses it holds', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paracosm-ceiling-old-'));
  const path = join(dir, 'limits.json');
  const resetAt = Date.now() + 60_000;
  const saved = { sim: { '198.51.100.1': { count: 1, resetAt } }, compile: {}, chat: {}, quickstart: {} };
  try {
    for (const simGlobal of [undefined, null, 'many', { count: 'many', resetAt }, { count: -4, resetAt }]) {
      writeFileSync(path, JSON.stringify({ ...saved, ...(simGlobal === undefined ? {} : { simGlobal }) }));
      const limiter = limiterWith(1, 1, path);
      try {
        assert.equal(limiter.check('198.51.100.1').scope, 'address', JSON.stringify(simGlobal));
        assert.equal(limiter.check('198.51.100.2').allowed, true, JSON.stringify(simGlobal));
        limiter.record('198.51.100.2');
        assert.equal(limiter.check('198.51.100.3').scope, 'demo', JSON.stringify(simGlobal));
      } finally {
        limiter.destroy();
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a state file from before the ceiling counts the runs its addresses have started that day', t => {
  const dir = mkdtempSync(join(tmpdir(), 'paracosm-ceiling-upgrade-'));
  const path = join(dir, 'limits.json');
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  writeFileSync(path, JSON.stringify({ sim: {
    '198.51.100.1': { count: 2, resetAt: MIDNIGHT },
    '198.51.100.2': { count: 1, resetAt: MIDNIGHT },
    '198.51.100.3': { count: 3, resetAt: MIDNIGHT - DAY },
  } }));
  const limiter = limiterWith(3, 4, path);
  try {
    assert.equal(limiter.check('198.51.100.9').remaining, 1);
    limiter.record('198.51.100.9');
    assert.equal(limiter.check('198.51.100.8').scope, 'demo');
  } finally {
    limiter.destroy();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('requests no page sent stop at their share, and the pages keep the rest of the day', () => {
  const limiter = limiterWith(3, 48);
  try {
    for (let i = 1; i <= 12; i++) {
      assert.equal(limiter.check(`198.51.100.${i}`, false).allowed, true, `script ${i}`);
      limiter.record(`198.51.100.${i}`, false);
    }
    const refused = limiter.check('198.51.100.13', false);
    assert.deepEqual([refused.allowed, refused.scope, refused.limit], [false, 'demo', 12]);
    assert.deepEqual([limiter.check('198.51.100.13').allowed, limiter.check('198.51.100.13').remaining], [true, 3]);
    // A refund of a script's run opens its share again, by one.
    limiter.unrecord('198.51.100.1', false);
    assert.equal(limiter.check('198.51.100.13', false).remaining, 1);
  } finally {
    limiter.destroy();
  }
});

test('compiles and Quickstart calls have a total a day across every address, kept over a restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paracosm-ceiling-compile-'));
  const path = join(dir, 'limits.json');
  const start = () => new IpRateLimiter(3, 5, 30, path, 500, 20, 40, 2, 2);
  const first = start();
  try {
    for (const charge of ['consumeCompile', 'consumeQuickstart'] as const) {
      assert.equal(first[charge]('198.51.100.1').allowed, true);
      assert.equal(first[charge]('198.51.100.2').allowed, true);
      const refused = first[charge]('198.51.100.3');
      assert.deepEqual([refused.allowed, refused.remaining, refused.limit, refused.scope], [false, 0, 2, 'demo'], charge);
    }
    assert.equal(first.checkCompile('198.51.100.3').remaining, 0);
    assert.equal(first.stats().compile.some(entry => entry.ip === '198.51.100.3'), false, 'a refusal charges no address');
    // Written with the charge: a restart right after one finds it.
    const second = start();
    try {
      assert.equal(second.consumeCompile('198.51.100.4').scope, 'demo');
      assert.equal(second.consumeQuickstart('198.51.100.4').scope, 'demo');
    } finally {
      second.destroy();
    }
  } finally {
    first.destroy();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a compile on the caller\'s own key draws on the web reading total and leaves the free compiles', () => {
  const limiter = new IpRateLimiter(3, 5, 30, null, 500, 20, 40, 1, 2);
  try {
    assert.equal(limiter.consumeCompile('198.51.100.1', true, false).allowed, true);
    assert.equal(limiter.consumeCompile('198.51.100.2', true, false).allowed, true);
    assert.equal(limiter.consumeCompile('198.51.100.3', true, false).scope, 'demo');
    assert.equal(limiter.checkCompile('198.51.100.3').allowed, true);
    assert.equal(limiter.consumeCompile('198.51.100.3').allowed, true);
    assert.equal(limiter.consumeCompile('198.51.100.4').scope, 'demo');
  } finally {
    limiter.destroy();
  }
});
