/**
 * Pure-logic tests for useLocalHistory's ring helpers. Helpers live in
 * a sibling file so they can run under node:test without a DOM shim,
 * matching the useLoadPreview.helpers + LoadMenu.helpers pattern.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readHistory,
  writeHistory,
  pushHistoryEntry,
  deleteHistoryEntry,
  summarizeEvents,
  migrateLegacySlot,
  makeHistoryId,
  keptRunKind,
  type LocalHistoryEntry,
  type StorageLike,
} from './useLocalHistory.helpers.js';

function fakeStorage(seed: Record<string, string> = {}): StorageLike {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
  };
}

function mkEntry(id: number, scenario = 'mars'): LocalHistoryEntry {
  return {
    id,
    createdAt: new Date(id).toISOString(),
    events: [],
    results: [],
    verdict: null,
    scenarioShortName: scenario,
    summary: { actorNames: [], turnCount: 0, eventCount: 0 },
  };
}

// -- pushHistoryEntry -----------------------------------------------------

test('pushHistoryEntry: empty ring -> single entry', () => {
  const out = pushHistoryEntry([], mkEntry(1), 5);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, 1);
});

test('pushHistoryEntry: newest-first ordering', () => {
  const ring: LocalHistoryEntry[] = [mkEntry(1)];
  const out = pushHistoryEntry(ring, mkEntry(2), 5);
  assert.equal(out[0].id, 2);
  assert.equal(out[1].id, 1);
});

test('pushHistoryEntry: cap evicts oldest when full', () => {
  const ring: LocalHistoryEntry[] = [mkEntry(3), mkEntry(2), mkEntry(1)];
  const out = pushHistoryEntry(ring, mkEntry(4), 3);
  assert.equal(out.length, 3);
  assert.deepEqual(out.map(e => e.id), [4, 3, 2]);
});

test('pushHistoryEntry: does not mutate input array', () => {
  const ring: LocalHistoryEntry[] = [mkEntry(1)];
  const out = pushHistoryEntry(ring, mkEntry(2), 5);
  assert.equal(ring.length, 1);
  assert.notEqual(out, ring);
});

test('pushHistoryEntry: cap of 1 replaces the only entry on push', () => {
  const ring: LocalHistoryEntry[] = [mkEntry(1)];
  const out = pushHistoryEntry(ring, mkEntry(2), 1);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, 2);
});

// -- deleteHistoryEntry ---------------------------------------------------

test('deleteHistoryEntry: removes matching id', () => {
  const ring: LocalHistoryEntry[] = [mkEntry(3), mkEntry(2), mkEntry(1)];
  const out = deleteHistoryEntry(ring, 2);
  assert.deepEqual(out.map(e => e.id), [3, 1]);
});

test('deleteHistoryEntry: missing id is no-op', () => {
  const ring: LocalHistoryEntry[] = [mkEntry(3), mkEntry(2)];
  const out = deleteHistoryEntry(ring, 99);
  assert.deepEqual(out.map(e => e.id), [3, 2]);
});

test('deleteHistoryEntry: does not mutate input array', () => {
  const ring: LocalHistoryEntry[] = [mkEntry(1)];
  const out = deleteHistoryEntry(ring, 1);
  assert.equal(ring.length, 1);
  assert.notEqual(out, ring);
});

// -- summarizeEvents ------------------------------------------------------

test('summarizeEvents: collects unique leader names', () => {
  const events = [
    { type: 'turn_start', leader: 'Alice', data: { turn: 1 } },
    { type: 'turn_start', leader: 'Bob', data: { turn: 1 } },
    { type: 'turn_start', leader: 'Alice', data: { turn: 2 } },
  ] as never;
  const s = summarizeEvents(events, []);
  assert.deepEqual(s.actorNames, ['Alice', 'Bob']);
});

test('summarizeEvents: turnCount is max turn across events', () => {
  const events = [
    { type: 'turn_start', leader: 'A', data: { turn: 1 } },
    { type: 'turn_done', leader: 'A', data: { turn: 4 } },
    { type: 'turn_start', leader: 'A', data: { turn: 2 } },
  ] as never;
  const s = summarizeEvents(events, []);
  assert.equal(s.turnCount, 4);
});

test('summarizeEvents: eventCount matches events.length', () => {
  const events = [{}, {}, {}, {}] as never;
  const s = summarizeEvents(events, []);
  assert.equal(s.eventCount, 4);
});

test('summarizeEvents: cost from _cost.totalCostUSD on last event', () => {
  const events = [
    { type: 'turn_start', data: { turn: 1, _cost: { totalCostUSD: 0.05 } } },
    { type: 'turn_done', data: { turn: 1, _cost: { totalCostUSD: 0.12 } } },
  ] as never;
  const s = summarizeEvents(events, []);
  assert.equal(s.totalCostUSD, 0.12);
});

test('summarizeEvents: the cost is every leader\'s last one and the verdict\'s', () => {
  const spent = (leader: string, totalCostUSD: number) => ({ type: 'turn_done', leader, data: { turn: 1, _cost: { totalCostUSD } } });
  const events = [spent('Alice', 0.1), spent('Bob', 0.15), spent('Alice', 0.2), spent('Bob', 0.3)] as never;
  const near = (value: number | undefined, wanted: number) => assert.ok(value !== undefined && Math.abs(value - wanted) < 1e-9, `${wanted}, got ${value}`);
  near(summarizeEvents(events, []).totalCostUSD, 0.5);
  near(summarizeEvents(events, [], { winner: 'A', _cost: { totalCostUSD: 0.05 } }).totalCostUSD, 0.55);
  near(summarizeEvents(events, [], { winner: 'A' }).totalCostUSD, 0.5);
});

test('readHistory: a run kept with one leader\'s cost reads every leader\'s', () => {
  const spent = (leader: string, totalCostUSD: number) => ({ type: 'turn_done', leader, data: { turn: 1, _cost: { totalCostUSD } } });
  const storage = fakeStorage();
  const entry = { ...mkEntry(1), events: [spent('Alice', 0.2), spent('Bob', 0.3)] as never };
  writeHistory(storage, [{ ...entry, summary: { ...entry.summary, totalCostUSD: 0.3 } }]);
  const [read] = readHistory(storage);
  assert.ok(Math.abs((read.summary.totalCostUSD ?? 0) - 0.5) < 1e-9, `0.5, got ${read.summary.totalCostUSD}`);
});

test('summarizeEvents: cost absent when no _cost payload', () => {
  const events = [{ type: 'turn_start', data: { turn: 1 } }] as never;
  const s = summarizeEvents(events, []);
  assert.equal(s.totalCostUSD, undefined);
});

// -- readHistory / writeHistory ------------------------------------------

test('readHistory: empty storage returns []', () => {
  assert.deepEqual(readHistory(fakeStorage()), []);
});

test('readHistory: round-trips a write', () => {
  const storage = fakeStorage();
  const ring: LocalHistoryEntry[] = [mkEntry(2), mkEntry(1)];
  writeHistory(storage, ring);
  assert.deepEqual(readHistory(storage).map(e => e.id), [2, 1]);
});

test('writeHistory: a storage too full for the tools\' traces keeps the run without them', () => {
  const trace = { outcome: 'approved', stage: 'approved', request: { implementation: { mode: 'sandbox', code: 'x'.repeat(5_000) } } };
  const run = { ...mkEntry(2), events: [{ type: 'forge_attempt', leader: 'Alice', data: { name: 'site_score', trace } }] as never };
  const room = (most: number): StorageLike => {
    const kept = fakeStorage();
    return { ...kept, setItem: (key, value) => { if (value.length > most) throw new Error('QuotaExceededError'); kept.setItem(key, value); } };
  };
  const roomy = room(100_000);
  assert.equal(writeHistory(roomy, [run]), true);
  assert.deepEqual(readHistory(roomy)[0].events[0].data?.trace, trace, 'a trace that fits is kept');

  const tight = room(2_000);
  assert.equal(writeHistory(tight, [run, mkEntry(1)]), true);
  const [kept] = readHistory(tight);
  assert.deepEqual(kept.events[0].data, { name: 'site_score', trace: null, traceBytes: JSON.stringify(trace).length });
  assert.equal((run.events as Array<{ data: { trace: unknown } }>)[0].data.trace, trace, 'the run on the page keeps its own');

  assert.equal(writeHistory(room(10), [run]), false, 'a storage with no room at all keeps nothing');
  assert.equal(writeHistory(room(10), [mkEntry(1)]), false);
});

test('readHistory: malformed JSON returns []', () => {
  const storage = fakeStorage({ 'paracosm-local-history-v1': 'not json' });
  assert.deepEqual(readHistory(storage), []);
});

test('readHistory: non-array payload returns []', () => {
  const storage = fakeStorage({ 'paracosm-local-history-v1': '{"not": "array"}' });
  assert.deepEqual(readHistory(storage), []);
});

// -- migrateLegacySlot ---------------------------------------------------

test('migrateLegacySlot: valid legacy payload -> ring entry', () => {
  const legacy = {
    events: [
      { type: 'turn_start', leader: 'Alice', data: { turn: 1 } },
    ],
    results: [],
    startedAt: '2026-04-20T12:00:00.000Z',
  };
  const entry = migrateLegacySlot(legacy, 'mars');
  assert.ok(entry);
  assert.equal(entry!.scenarioShortName, 'mars');
  assert.deepEqual(entry!.summary.actorNames, ['Alice']);
  assert.equal(entry!.createdAt, '2026-04-20T12:00:00.000Z');
});

test('migrateLegacySlot: empty events -> null', () => {
  const legacy = { events: [], startedAt: '2026-04-20T12:00:00.000Z' };
  assert.equal(migrateLegacySlot(legacy, 'mars'), null);
});

test('migrateLegacySlot: missing events -> null', () => {
  assert.equal(migrateLegacySlot({}, 'mars'), null);
});

test('migrateLegacySlot: non-object input -> null', () => {
  assert.equal(migrateLegacySlot(null, 'mars'), null);
  assert.equal(migrateLegacySlot('string', 'mars'), null);
});

// -- makeHistoryId --------------------------------------------------------

test('makeHistoryId: returns a positive number', () => {
  const id = makeHistoryId();
  assert.equal(typeof id, 'number');
  assert.ok(id > 0);
});

test('makeHistoryId: produces monotonically increasing ids across rapid calls', async () => {
  const a = makeHistoryId();
  await new Promise(r => setTimeout(r, 2));
  const b = makeHistoryId();
  assert.ok(b >= a);
});

// -- keptRunKind ----------------------------------------------------------

test('keptRunKind: a run of the visitor\'s, with no replay, is listed whatever the examples are', () => {
  const saved = new Set(['saved-1']);
  assert.equal(keptRunKind({}, { saved, examples: null }), 'listed');
  assert.equal(keptRunKind({}, { saved, examples: new Set(['example-1']) }), 'listed');
});

test('keptRunKind: a copy of a replay the visitor saved is that replay\'s, before and after the examples are read', () => {
  const saved = new Set(['saved-1']);
  assert.equal(keptRunKind({ replayId: 'saved-1' }, { saved, examples: null }), 'saved');
  assert.equal(keptRunKind({ replayId: 'saved-1' }, { saved, examples: new Set(['example-1']) }), 'saved');
});

test('keptRunKind: a copy of a pinned example, which every visitor\'s list holds, is an example\'s once the examples are read', () => {
  const saved = new Set(['pinned-1']);
  assert.equal(keptRunKind({ replayId: 'pinned-1' }, { saved, examples: new Set(['pinned-1']) }), 'example');
});

test('keptRunKind: a copy of an example run is told apart once the examples are read', () => {
  const saved = new Set<string>();
  assert.equal(keptRunKind({ replayId: 'example-1' }, { saved, examples: null }), 'waiting');
  assert.equal(keptRunKind({ replayId: 'example-1' }, { saved, examples: new Set(['example-1']) }), 'example');
  // A copy of another visitor's replay stays a row of its own; none read is no example.
  assert.equal(keptRunKind({ replayId: 'shared-1' }, { saved, examples: new Set(['example-1']) }), 'listed');
  assert.equal(keptRunKind({ replayId: 'example-1' }, { saved, examples: new Set() }), 'listed');
});
