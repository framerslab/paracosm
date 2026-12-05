import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToString } from 'react-dom/server';
import * as React from 'react';
import { CohortVerdictDetails } from './VerdictModal.js';

void React;

// A saved cohort verdict as it can come back from an older session file:
// the `actors` list is empty while the rankings still name every actor.
const rankings = [
  {
    actorName: 'Harbor Council',
    actorIndex: 0,
    rank: 1,
    scores: { survival: 8, prosperity: 7, morale: 7, innovation: 6 },
    rationale: 'Kept the levees staffed through the third storm.',
  },
  {
    actorName: 'Ridge Cooperative',
    actorIndex: 1,
    rank: 2,
    scores: { survival: 7, prosperity: 6, morale: 8, innovation: 5 },
    rationale: 'Shared grain early and held morale.',
  },
  {
    actorName: 'Delta Guild',
    actorIndex: 2,
    rank: 3,
    scores: { survival: 5, prosperity: 8, morale: 4, innovation: 7 },
    rationale: 'Grew trade but lost the lower wards.',
  },
];

const baseVerdict = {
  mode: 'cohort',
  winner: 'Harbor Council',
  winnerIndex: 0,
  headline: 'Harbor Council holds the coast',
  summary: 'Three settlements faced the same storm season.',
  keyDivergence: 'How early each one rationed grain.',
  reasoning: '',
};

test('CohortVerdictDetails: an empty actors list falls back to the rankings for the cohort size', () => {
  const html = renderToString(
    <CohortVerdictDetails v={{ ...baseVerdict, actors: [], rankings }} />,
  );
  assert.match(html, /Cohort of (?:<!-- -->)?3</);
});

test('CohortVerdictDetails: a non-empty actors list sets the cohort size', () => {
  const html = renderToString(
    <CohortVerdictDetails
      v={{ ...baseVerdict, actors: ['Harbor Council', 'Ridge Cooperative', 'Delta Guild', 'Salt Flats'], rankings }}
    />,
  );
  assert.match(html, /Cohort of (?:<!-- -->)?4</);
});

test('CohortVerdictDetails: no actors and no valid rankings shows no size line', () => {
  const html = renderToString(
    <CohortVerdictDetails v={{ ...baseVerdict, actors: [], rankings: [{ actorName: '', rank: 'x' }] }} />,
  );
  assert.doesNotMatch(html, /Cohort of/);
});
