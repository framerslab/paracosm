import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToString } from 'react-dom/server';
import * as React from 'react';

import { PairTurn } from './PairTurn.js';
import type { PairTurnData } from './pair-turn.js';

// Some shared parts are compiled with the classic JSX transform under the test runner.
(globalThis as { React?: unknown }).React = React;

const leaders = [{ name: 'Marin Voss', info: null }, { name: 'Elara Senn', info: null }];

/** The two leaders' decision lines of the stage, as Watch draws them over the turn in full. */
function decisionLines(crises: PairTurnData['crises'], stopped = false, closed?: boolean[]): string[] {
  let lines: string[] = [];
  renderToString(
    <PairTurn
      data={{ leaders, time: 2, crises, closed }}
      turn={2}
      maxTurns={6}
      noun="crisis"
      place={0}
      metrics={[]}
      reportHref="/sim?tab=reports"
      firstEvidence={false}
      stopped={stopped}
      stage={words => {
        lines = words.decisions.map(line => renderToString(<>{line}</>).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
        return null;
      }}
    />,
  );
  return lines;
}

test('PairTurn: before anything of a live turn is in, each leader is deciding', () => {
  assert.deepEqual(decisionLines([]), ['Decision Deciding…', 'Decision Deciding…']);
});

test('PairTurn: a leader whose crisis came later than the other\'s is deciding too', () => {
  const crisis = { title: 'Dock crews walk out' };
  assert.deepEqual(decisionLines([{ index: 0, sides: [{ crisis, reports: new Map() }, undefined] }]), ['Decision Deciding…', 'Decision Deciding…']);
});

test('PairTurn: a decision that was lost says so, and a stopped run says it stopped', () => {
  const lost = { crisis: { title: 'Dock crews walk out' }, outcome: { outcome: 'conservative_success' }, reports: new Map() };
  assert.deepEqual(decisionLines([{ index: 0, sides: [lost, lost] }]), ['Decision None came back.', 'Decision None came back.']);
  assert.deepEqual(decisionLines([], true), ['Decision The run stopped first.', 'Decision The run stopped first.']);
});

test('PairTurn: a turn that closed for a leader with no event says the decision did not come, not Deciding', () => {
  assert.deepEqual(decisionLines([], false, [true, false]), ['Decision None came back.', 'Decision Deciding…']);
});
