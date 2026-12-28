/**
 * A digital twin's figures: the measures its world declares, by their names
 * and in their units, what each turn moved, and each line in words.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeGameState } from '../../hooks/useGameState.js';
import type { SimEvent } from '../../hooks/useSSE.js';
import type { RunArtifact } from '../../../../engine/schema/index.js';
import {
  TWIN_DEFAULT_MEASURES, lineWords, measureChange, measureText, movedIn, numberText, shownMeasures, twinFigures,
} from './twinFigures.js';
import { arrivedTurns } from './twinTurns.js';

const LEADER = 'Evaluator';
const plain = (text: string): string => text.replace(/\u00a0/g, ' ');
const event = (type: string, data: Record<string, unknown>): SimEvent => ({ type, leader: LEADER, data }) as SimEvent;
const none = computeGameState([], false);

/** Two turns of the patient's run: what it opened on, then what each turn left. */
const patient = computeGameState([
  event('turn_start', { turn: 1, title: 'Director generating...', metrics: { hba1c: 7.8, exerciseAdherence: 0.05, population: 1, morale: 0.8, powerKw: 400 } }),
  event('turn_done', { turn: 1, metrics: { hba1c: 7.7, exerciseAdherence: 0.13, population: 1, morale: 0.8, powerKw: 400 } }),
  event('turn_start', { turn: 2, title: 'Week 8 labs', metrics: { hba1c: 7.7, exerciseAdherence: 0.13, population: 1, morale: 0.8, powerKw: 400 } }),
  event('turn_done', { turn: 2, metrics: { hba1c: 7.4, exerciseAdherence: 0.13, population: 1, morale: 0.7, powerKw: 400 } }),
], false);

test('the server\'s own twin world holds its measures as its file states them, the head\'s first', () => {
  const file = JSON.parse(readFileSync(new URL('../../../../../scenarios/t2d-glp1-protocol.json', import.meta.url), 'utf8')) as {
    ui: { headerMetrics: Array<{ id: string; format: string }> };
    world: Record<'metrics' | 'capacities', Record<string, { label: string; unit: string; max?: number; initial: number }>>;
    metrics: Array<{ id: string; format: string }>;
  };
  const fields = { ...file.world.metrics, ...file.world.capacities };
  const scores = new Map(file.metrics.map((score) => [score.id, score.format]));
  const heads = new Map(file.ui.headerMetrics.map((metric) => [metric.id, metric.format]));
  // As GET /scenario writes another world's (projectMeasures in src/server/server-app.ts).
  const expected = [...new Set([...heads.keys(), ...Object.keys(fields)])].map((id) => {
    const { label, unit, max, initial } = fields[id];
    return { id, format: heads.get(id) ?? scores.get(id) ?? 'number', label, unit, ...(max === undefined ? {} : { max }), initial };
  });
  assert.deepEqual([...TWIN_DEFAULT_MEASURES], expected);
});

test('a run shows the measures its world declares, and neither a colony default nor the count of a world of one', () => {
  const figures = twinFigures(patient, null, TWIN_DEFAULT_MEASURES);
  assert.deepEqual(figures.map((figure) => figure.label), ['HbA1c', 'Exercise Adh.']);
  assert.deepEqual(figures[0].points, [{ turn: 1, value: 7.7 }, { turn: 2, value: 7.4 }]);
  assert.equal(figures[0].start, 7.8);
  // A world that says its share of 1 is a percentage only by its unit reads as one.
  const cardio = shownMeasures(['cardioFitness'], [{ id: 'cardioFitness', format: 'number', label: 'Cardio Fitness', unit: '%', max: 1 }]);
  assert.equal(measureText(cardio[0], 0.42), '42%');
});

test('a run of a world the page does not know shows its keys in words, but the colony defaults its record does not declare', () => {
  const keys = ['morale', 'powerKw', 'marketShare', 'scienceOutput'];
  assert.deepEqual(shownMeasures(keys, null, new Set(['scienceOutput'])).map((metric) => metric.label), ['Morale', 'Market share', 'Science output']);
  // The measures of a world that recorded none of them are no names for this run's.
  assert.deepEqual(shownMeasures(keys, TWIN_DEFAULT_MEASURES).map((metric) => metric.id), ['morale', 'marketShare']);
  assert.deepEqual(shownMeasures(['population', 'hba1c', 'morale'], null).map((metric) => metric.label), ['HbA1c']);
  // A world the run names and the page cannot read is not the server's own: a shared key takes no name of it.
  assert.deepEqual(shownMeasures(['weight', 'marketShare'], null, new Set(), true).map((metric) => metric.label), ['Weight', 'Market share']);
});

test('the turns an engine skipped after its provider ended the run are no turns of it', () => {
  const cut = computeGameState([
    event('turn_start', { turn: 1, title: 'Week 4 labs', metrics: { hba1c: 7.8 } }),
    event('turn_done', { turn: 1, metrics: { hba1c: 7.7 } }),
    event('turn_done', { turn: 2, metrics: { hba1c: 7.7 }, aborted: true, providerError: { kind: 'quota', provider: 'openai' } }),
    event('turn_done', { turn: 3, metrics: { hba1c: 7.7 }, aborted: true, providerError: { kind: 'quota', provider: 'openai' } }),
  ], true);
  assert.deepEqual(twinFigures(cut, null, TWIN_DEFAULT_MEASURES)[0].points, [{ turn: 1, value: 7.7 }]);
  assert.deepEqual(arrivedTurns(cut, null), [1]);
  // A key the provider refused ends the run before its first turn.
  const refused = computeGameState([event('turn_done', { turn: 1, metrics: { hba1c: 7.8 }, aborted: true })], true);
  assert.deepEqual(arrivedTurns(refused, null), []);
});

test('what a turn moved is each figure from its value at the turn before, the first from what the run opened on', () => {
  const figures = twinFigures(patient, null, TWIN_DEFAULT_MEASURES);
  const said = (turn: number) => movedIn(figures, turn).map(({ figure, from, to }) =>
    plain(`${figure.label} ${measureText(figure.metric, from)} to ${measureText(figure.metric, to)}, ${measureChange(figure.metric, from, to)}`));
  assert.deepEqual(said(1), ['HbA1c 7.8% to 7.7%, down 0.1 points', 'Exercise Adh. 5% to 13%, up 8 points']);
  assert.deepEqual(said(2), ['HbA1c 7.7% to 7.4%, down 0.3 points'], 'a figure that did not move is not named');
  assert.deepEqual(said(3), []);
});

test('a figure\'s line says its value at every turn', () => {
  const [hba1c] = twinFigures(patient, null, TWIN_DEFAULT_MEASURES);
  assert.equal(lineWords(hba1c, hba1c.points), 'HbA1c: 7.7% at turn 1, 7.4% at turn 2');
});

test('the record fills the turns the page holds no figures of', () => {
  const artifact = {
    trajectory: { timepoints: [1, 3, 5].map((time, index) => ({ time, label: `Week ${time}`, worldSnapshot: { metrics: { hba1c: 7.7 - index / 10 } } })) },
  } as unknown as RunArtifact;
  const [lone] = twinFigures(none, artifact, TWIN_DEFAULT_MEASURES);
  assert.deepEqual(lone.points.map((point) => point.turn), [1, 2, 3]);
  const [both] = twinFigures(patient, artifact, TWIN_DEFAULT_MEASURES);
  assert.deepEqual(both.points, [{ turn: 1, value: 7.7 }, { turn: 2, value: 7.4 }, { turn: 3, value: 7.5 }], 'the page\'s own turns stand');
  // A shortened record names its first turn and the values the run ended on.
  const short = { trajectory: { timepointCount: 2, sampleTimepoint: { worldSnapshot: { metrics: { hba1c: 7.8 } } } }, finalState: { metrics: { hba1c: 7.5 } } } as unknown as RunArtifact;
  assert.deepEqual(twinFigures(none, short, null)[0].points, [{ turn: 1, value: 7.8 }, { turn: 2, value: 7.5 }]);
  const single = { ...short, trajectory: { ...short.trajectory, timepointCount: 1 } } as unknown as RunArtifact;
  assert.deepEqual(twinFigures(none, single, null)[0].points, [{ turn: 1, value: 7.5 }], 'a record of one turn has one');
  // A run its model provider ended before the first turn holds the values it was to open on, and no turn.
  for (const end of [{ aborted: true }, { providerError: { kind: 'auth' } }]) {
    assert.deepEqual(twinFigures(none, { finalState: short.finalState, ...end } as unknown as RunArtifact, null), []);
  }
  // What a file holds in place of its turns is no figure.
  const broken = { trajectory: { timepoints: ['turn 1', null, { worldSnapshot: 4 }], points: 3 }, finalState: { metrics: 'none' } } as unknown as RunArtifact;
  assert.deepEqual(twinFigures(none, broken, null), []);
});

test('a value reads in its unit at the size it is', () => {
  assert.deepEqual([6_000_000, 850_000, 1234.5, 7.64, 0.0421, 0].map(numberText), ['6M', '850k', '1,234.5', '7.64', '0.0421', '0']);
  assert.equal(plain(measureText({ id: 'revenueArr', format: 'number', unit: 'USD' }, 6_000_000)), '6M USD');
  assert.equal(measureText({ id: 'runway', format: 'number' }, 14), '14');
  assert.equal(measureChange({ id: 'hba1c', format: 'number', unit: '%' }, 7.4, 7.4), 'no change');
  assert.equal(plain(measureChange({ id: 'share', format: 'percent', max: 1 }, 0.08, 0.09)), 'up 1 point');
});
