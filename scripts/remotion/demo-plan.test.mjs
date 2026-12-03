import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BUDGETS, planCut, planFitted } from './demo-plan.mjs';

const mars = JSON.parse(readFileSync(new URL('../../scenarios/mars.json', import.meta.url), 'utf8'));

test('both cuts end the landing what-if before the dashboard starts loading', () => {
  const record = {
    scenario: mars.labels.name,
    whatIf: mars.labels.tagline,
    segments: [
      { id: 'whatif', kind: 'show', ok: true, start: 3_200, visibleUntil: 7_000, end: 7_500 },
      { id: 'load-run', kind: 'cut', ok: true, start: 7_500, end: 10_800 },
      { id: 'run', kind: 'show', ok: true, start: 10_800, end: 16_000 },
    ],
  };
  for (const cut of ['full', 'hero']) {
    const { pieces } = planCut(record, cut);
    assert.equal(pieces.find(({ id }) => id === 'whatif').srcEnd, 7);
    assert.equal(pieces.find(({ id }) => id === 'run').srcStart, 10.8);
    assert.ok(!pieces.some(({ id }) => id === 'load-run'));
  }
});

test('the entry point can start without a duplicate module binding', () => {
  const recorder = fileURLToPath(new URL('./record-demo.mjs', import.meta.url));
  const result = spawnSync(process.execPath, ['--check', recorder], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('a live Mars cut with too little footage fails before rendering', () => {
  const segments = Object.keys(BUDGETS.full).filter(id => id !== 'title' && id !== 'end').map((id, i) => ({
    id, kind: ['compile', 'run-begins', 'watch-live'].includes(id) ? 'wait' : 'show',
    ok: true, start: i * 2_000, end: (i + 1) * 2_000,
  }));
  assert.throws(() => planFitted({
    mode: 'live', scenario: mars.labels.name, whatIf: mars.labels.tagline, segments,
  }, 'full'), /full cut has only .* s of usable footage; needs 120 s/);
});
