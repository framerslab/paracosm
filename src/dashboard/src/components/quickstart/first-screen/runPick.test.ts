import test from 'node:test';
import assert from 'node:assert/strict';
import { bindPickToRun, pickNames, pickShownOnce, readPendingPick, readRunPick, writePendingPick } from './runPick.js';
import type { RunLeader } from './runLeaders.js';

/** One browser tab's session storage. */
function tabStorage() {
  const held = new Map<string, string>();
  const storage = {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => { held.set(key, value); },
    removeItem: (key: string) => { held.delete(key); },
  };
  return { held, storage: () => storage };
}
const blocked = () => { throw new Error('storage is blocked'); };

const leader = (name: string) => ({ name, archetype: 'The Planner', hexaco: { openness: 0.5 }, instructions: `${name} leads.` }) as unknown as RunLeader;
const MARS = { presets: [{ id: 'default', leaders: [leader('Aria Chen'), leader('Dietrich Voss')] }] } as unknown as Parameters<typeof pickNames>[0];
const ONE_WRITTEN = { presets: [{ id: 'default', leaders: [leader('Aria Chen')] }] } as unknown as Parameters<typeof pickNames>[0];
const NONE_WRITTEN = { presets: [{ id: 'default' }] } as unknown as Parameters<typeof pickNames>[0];

test('a pick made on Run is kept for its scenario, changed by the next one and cleared by null', () => {
  const { held, storage } = tabStorage();
  assert.equal(readPendingPick('mars-genesis', storage), null);
  writePendingPick('mars-genesis', 'A', storage);
  assert.equal(readPendingPick('mars-genesis', storage), 'A');
  // Another scenario on screen has no pick: the question stands unanswered there.
  assert.equal(readPendingPick('lunar-outpost', storage), null);
  writePendingPick('mars-genesis', 'B', storage);
  assert.equal(readPendingPick('mars-genesis', storage), 'B');
  writePendingPick('mars-genesis', null, storage);
  assert.equal(readPendingPick('mars-genesis', storage), null);
  assert.equal(held.size, 0);
});

test('what the tab keeps holds a place and a scenario id, and no name', () => {
  const { held, storage } = tabStorage();
  writePendingPick('mars-genesis', 'B', storage);
  assert.deepEqual([...held.values()].map(value => JSON.parse(value)), [{ scenarioId: 'mars-genesis', side: 'B' }]);
  bindPickToRun('run-1', 'mars-genesis', 2, storage);
  assert.deepEqual([...held.values()].map(value => JSON.parse(value)), [{ runKey: 'run-1', side: 'B' }]);
});

test('Start gives the pick to the pair it launched, and the pick on Run is spent', () => {
  const { storage } = tabStorage();
  writePendingPick('mars-genesis', 'A', storage);
  bindPickToRun('run-1', 'mars-genesis', 2, storage);
  assert.equal(readRunPick('run-1', storage), 'A');
  assert.equal(readPendingPick('mars-genesis', storage), null);
  // Any other run on screen has none: a saved run, an example, a run another tab started.
  for (const other of ['run-2', '', null, undefined]) assert.equal(readRunPick(other, storage), null);
});

test('a pair started with no pick has none, and the pick of the run before it goes', () => {
  const { storage } = tabStorage();
  writePendingPick('mars-genesis', 'B', storage);
  bindPickToRun('run-1', 'mars-genesis', 2, storage);
  bindPickToRun('run-2', 'mars-genesis', 2, storage);
  assert.equal(readRunPick('run-2', storage), null);
  assert.equal(readRunPick('run-1', storage), null);
});

test('a run of three leaders or more, a launch that names no run and a pick for another scenario take no pick', () => {
  for (const [runKey, scenarioId, leaders] of [
    ['run-1', 'mars-genesis', 3], ['run-1', 'mars-genesis', 24], [undefined, 'mars-genesis', 2], ['', 'mars-genesis', 2],
    [7, 'mars-genesis', 2], ['run-1', 'lunar-outpost', 2],
  ] as const) {
    const { storage } = tabStorage();
    writePendingPick('mars-genesis', 'A', storage);
    bindPickToRun(runKey, scenarioId, leaders, storage);
    assert.equal(readRunPick('run-1', storage), null, `${String(runKey)}, ${scenarioId}, ${leaders}`);
    // The pick on Run stays for the pair it was made for.
    assert.equal(readPendingPick('mars-genesis', storage), 'A');
  }
});

test('text that is no pick reads as none', () => {
  for (const value of ['', 'A', '[]', '{"scenarioId":"mars-genesis","side":"C"}', '{"scenarioId":"mars-genesis"}', '{"side":"A"}', '{bad']) {
    const { held, storage } = tabStorage();
    held.set('paracosm:pick', value);
    held.set('paracosm:runPick', value.replace('scenarioId', 'runKey'));
    assert.equal(readPendingPick('mars-genesis', storage), null, value);
    assert.equal(readRunPick('mars-genesis', storage), null, value);
  }
});

test('blocked storage keeps no pick and throws nothing', () => {
  writePendingPick('mars-genesis', 'A', blocked);
  bindPickToRun('run-1', 'mars-genesis', 2, blocked);
  assert.equal(readPendingPick('mars-genesis', blocked), null);
  assert.equal(readRunPick('run-1', blocked), null);
});

test('a run’s pick line is counted the first time it shows on the page', () => {
  assert.equal(pickShownOnce('run-shown-once:0'), true);
  assert.equal(pickShownOnce('run-shown-once:0'), false);
  assert.equal(pickShownOnce('run-shown-once:1'), true);
});

test('the question offers the two names the cards on Run show', () => {
  assert.deepEqual(pickNames(MARS), ['Aria Chen', 'Dietrich Voss']);
  // The visitor's own version of a leader is the one named.
  assert.deepEqual(pickNames(MARS, { places: { 1: leader('Noor Aziz') } }), ['Aria Chen', 'Noor Aziz']);
  // A leader Paracosm writes when the run starts has no name yet: its place stands for it.
  assert.deepEqual(pickNames(ONE_WRITTEN), ['Aria Chen', 'Leader 2']);
  assert.deepEqual(pickNames(NONE_WRITTEN), ['Leader 1', 'Leader 2']);
  // A visitor who writes the pair themselves names both.
  assert.deepEqual(pickNames(NONE_WRITTEN, { own: true, places: { 0: leader('Ada Reyes') } }), ['Ada Reyes', 'Leader 2']);
});
