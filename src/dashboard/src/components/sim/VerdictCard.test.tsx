import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToString } from 'react-dom/server';
import * as React from 'react';

import { VerdictDetails, verdictMarkdown } from './VerdictCard.js';

/** A pair verdict as the server broadcasts it, carrying these score rows. */
function verdict(metrics: unknown[]): any {
  return {
    winner: 'B',
    winnerName: 'Noor',
    headline: 'Noor leads',
    summary: 'Stub.',
    keyDivergence: 'Stub.',
    scores: {
      a: { survival: 5, prosperity: 5, morale: 5, innovation: 5 },
      b: { survival: 6, prosperity: 6, morale: 6, innovation: 6 },
    },
    leaderA: { name: 'Lee', archetype: 'The Planner', unit: 'Alpha' },
    leaderB: { name: 'Noor', archetype: 'The Gambler', unit: 'Beta' },
    settlementNoun: 'clinic',
    finalStats: {
      a: { tools: 1 },
      b: { tools: 1 },
      metrics,
    },
  };
}

const card = (metrics: unknown[]) => renderToString(<VerdictDetails v={verdict(metrics)} />);

/** The text and style of the value span for one side of a card row. */
function cardValues(html: string): string[] {
  return [...html.matchAll(/--stat-color:([^;"]+)[^>]*>([^<]*)</g)].map(m => `${m[1]} ${m[2]}`);
}

test('a score no run holds on one side reads n/a and names no leader', () => {
  const rows = [{ id: 'x', label: 'Throughput', format: 'number', a: 5 }];
  const values = cardValues(card(rows)).slice(0, 2);
  assert.deepEqual(values, ['var(--text-2) 5', 'var(--text-2) n/a']);
});

test('a lower-is-better score colours the lower side as the leader', () => {
  const rows = [{ id: 'hba1c', label: 'HbA1c', format: 'number', better: 'lower', a: 7.8, b: 6.9 }];
  assert.deepEqual(cardValues(card(rows)).slice(0, 2), ['var(--text-2) 7.80', 'var(--eng) 6.90']);
});

test('the card shows a score with its unit and currency', () => {
  const html = card([
    { id: 'powerKw', label: 'Power', format: 'number', unit: 'kW', a: 400, b: 380 },
    { id: 'arr', label: 'ARR', format: 'currency', currency: 'USD', a: 1200, b: 1500 },
  ]);
  assert.match(html, /Power \(kW\)/);
  assert.match(html, /1200 USD/);
  assert.match(html, /1500 USD/);
});

test('the markdown copy keeps the judge’s reasoning whole, and has no empty part where there is none', () => {
  const reasoning = '1. Survival: Noor kept two more people.\n2. The reserve decided it.';
  const [without, copied] = [verdict([]), { ...verdict([]), reasoning }].map(verdictMarkdown);
  assert.ok(copied.includes(`## Key Divergence\n\nStub.\n\n## Reasoning\n\n${reasoning}\n\n## Scores`), copied);
  assert.doesNotMatch(without, /Reasoning/);
});

test('the markdown copy of a verdict saved without its winner’s name takes it from the leaders', () => {
  const old = { ...verdict([]), winnerName: undefined, reasoning: 12 };
  assert.match(verdictMarkdown(old), /\*\*Winner:\*\* Noor\n/);
  assert.match(verdictMarkdown({ ...old, winner: 'A' }), /\*\*Winner:\*\* Lee\n/);
});
