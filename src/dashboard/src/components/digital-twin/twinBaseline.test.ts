/**
 * A digital twin's baseline as the page starts and finds it: its request is
 * made from the first run's saved artifact, so nothing written over the card
 * since can change it, and the two saved rows name each other. That the
 * server takes this very request, and refuses one that is not alike, is in
 * tests/cli/server-app-twin-kept.test.ts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { RunArtifact } from '../../../../engine/schema/index.js';
import type { StoredSessionMeta } from '../../hooks/useSessions.js';
import { COULD_NOT_REACH, RUN_DID_NOT_START, SLOTS_IN_USE } from '../quickstart/first-screen/words.js';
import { baselineRefusal, baselineRun, mayHaveBaseline, otherRunOf, savedBaselineOf } from './twinBaseline.js';

const leader = {
  name: 'Nadia Chen', archetype: 'The Clinician', unit: 'Clinic',
  hexaco: { openness: 0.5, conscientiousness: 0.8, extraversion: 0.4, agreeableness: 0.7, emotionality: 0.5, honestyHumility: 0.9 },
  instructions: 'Read the labs before you decide.',
};
const artifact = {
  metadata: { runId: 'twin-1', scenario: { id: 'product-first-week', name: 'First Week With a Tool' }, seed: 29, mode: 'turn-loop', startedAt: '2026-12-24T00:00:00.000Z' },
  subject: { id: 'persona-dana', name: 'Dana Okafor', profile: { age: 31 }, markers: [{ id: 'new-to-tool', value: true }] },
  intervention: { id: 'three-step-setup', name: 'Three-step setup', description: 'First use asks three questions.' },
  trajectory: { timeUnit: { singular: 'day', plural: 'days' }, timepoints: [1, 3, 5].map(time => ({ time, label: `Day ${time}` })) },
  scenarioExtensions: {
    paracosmInternal: { leader: { ...leader, hexaco: { ...leader.hexaco, openness: 0.61 }, hexacoBaseline: leader.hexaco } },
  },
} as unknown as RunArtifact;

test('a baseline\'s request is the first run\'s, its change left out: the subject, world, decider with its orders, turns and seed', () => {
  const run = baselineRun(artifact, 'saved-1');
  assert.deepEqual(run?.request, {
    subject: artifact.subject,
    baselineOf: 'saved-1',
    scenarioId: 'product-first-week',
    // The scores it started on, not the ones the run moved them to.
    leader,
    options: { maxTurns: 3, seed: 29, costPreset: 'economy' },
  });
  assert.deepEqual(run?.watch, {
    subject: { id: 'persona-dana', name: 'Dana Okafor', profile: { age: 31 } },
    intervention: {
      id: '', name: 'No change', description: 'The subject ran as they are, with nothing changed.',
      // The world by its id, whose measures and units Watch draws, and the turns, whose marks stand before the first arrives.
      run: { world: 'First Week With a Tool', worldId: 'product-first-week', decider: 'Nadia Chen', turns: 3 },
    },
  });
});

test('a baseline in the server\'s own twin world names no scenario, as the first run\'s request named none', () => {
  const inClinic = { ...artifact, metadata: { ...artifact.metadata, scenario: { id: 't2d-glp1-protocol', name: 'T2D + GLP-1 Care' } } } as RunArtifact;
  assert.equal(baselineRun(inClinic, 'saved-1')?.request.scenarioId, undefined);
});

test('there is no baseline of a run with no change, nor of one that does not record what it played on', () => {
  for (const [without, told] of [
    [{ intervention: undefined }, 'a baseline already'],
    [{ trajectory: undefined }, 'no turns'],
    [{ metadata: { ...artifact.metadata, seed: undefined } }, 'no seed'],
    [{ metadata: { ...artifact.metadata, scenario: undefined } }, 'no world'],
    [{ scenarioExtensions: { paracosmInternal: { leader: { name: 'Nadia Chen' } } } }, 'a leader with no scores'],
  ] as const) {
    assert.equal(baselineRun({ ...artifact, ...without } as unknown as RunArtifact, 'saved-1'), null, told);
  }
});

test('a saved twin\'s baseline is the row it names, while the list holds it', () => {
  const row = (id: string, links: { baseline?: string; baselineOf?: string } = {}) => ({ id, createdAt: 1, eventCount: 3, ...links });
  const rows = [row('saved-2', { baselineOf: 'saved-1' }), row('saved-1', { baseline: 'saved-2' }), row('saved-0')];
  assert.equal(savedBaselineOf(rows, 'saved-1')?.id, 'saved-2');
  assert.equal(savedBaselineOf(rows, 'saved-0'), null, 'a twin with none');
  assert.equal(savedBaselineOf(rows.slice(1), 'saved-1'), null, 'one the list has let go');
  assert.equal(savedBaselineOf(rows, null), null, 'a twin that is not saved');
  // Either run names the other one, for as long as the list holds both.
  assert.deepEqual(['saved-1', 'saved-2', 'saved-0', 'elsewhere', null].map(id => otherRunOf(rows, id)), ['saved-2', 'saved-1', null, null, null]);
  assert.deepEqual([otherRunOf(rows.slice(1), 'saved-1'), otherRunOf(rows.slice(0, 1), 'saved-2')], [null, null]);
});

test('only a saved twin of the visitor\'s own, with a change, may have a baseline run', () => {
  const twin = (id: string, more: Partial<StoredSessionMeta> = {}): StoredSessionMeta => ({
    id, createdAt: 1, eventCount: 3, kind: 'digital-twin', twin: { subject: 'Maria Chen', intervention: 'Semaglutide' }, ...more,
  });
  const rows: StoredSessionMeta[] = [
    twin('own'), twin('none', { twin: { subject: 'Maria Chen', intervention: null } }), twin('beside', { baselineOf: 'own' }), twin('pinned', { pinned: true }),
    { id: 'pair', createdAt: 1, eventCount: 3 },
  ];
  assert.equal(mayHaveBaseline(rows, 'own'), true);
  for (const id of ['none', 'beside', 'pinned', 'pair', 'another-visitor', null]) assert.equal(mayHaveBaseline(rows, id), false, String(id));
});

test('a baseline that did not start says to press its own key, and the server\'s own reason stands as it is', () => {
  assert.match(baselineRefusal({ kind: 'offline', words: COULD_NOT_REACH }), /could not be reached\. Check your connection and press the key again\.$/);
  assert.equal(baselineRefusal({ kind: 'slots', words: SLOTS_IN_USE }), 'Every run slot on the server is in use. Press the key again in a minute.');
  assert.equal(baselineRefusal({ kind: 'other', words: RUN_DID_NOT_START }), 'The run with no change did not start. Press the key again.');
  assert.equal(baselineRefusal({ kind: 'other', words: 'The first run played on other models than this one would.' }), 'The first run played on other models than this one would.');
});
