import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { planCut } from './demo-plan.mjs';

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
