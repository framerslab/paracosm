/**
 * The leaders of a run as the visitor has them: whose each place is, what
 * Start posts, what is kept, and who stands where once one is taken out.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_ORDER_CHARS } from '../../../src/engine/presets/fill-instructions.js';
import { effectiveLaunch, readLaunchSettings, type LaunchScenarioWithLeaders } from '../../../src/dashboard/src/components/quickstart/first-screen/effectiveLaunch.js';
import {
  editedLeader, placedLeaders, readRunLeaders, RUN_LEADERS_KEY, withEdit, withPlace, withoutPlace, writeRunLeaders, type ChosenLeaders, type RunLeader,
} from '../../../src/dashboard/src/components/quickstart/first-screen/runLeaders.js';
import type { ServerFacts } from '../../../src/dashboard/src/components/quickstart/first-screen/useServerFacts.js';
import { FREE_ORDER_CHARS } from '../../../src/dashboard/src/components/quickstart/first-screen/words.js';

const mars = JSON.parse(readFileSync(new URL('../../../scenarios/mars.json', import.meta.url), 'utf-8')) as LaunchScenarioWithLeaders;
const [aria, dietrich] = mars.presets[0].leaders!;
const unwritten = { ...mars, presets: [] };
const names = (size: number, chosen: ChosenLeaders, scenario = mars) => placedLeaders(scenario, size, chosen)?.map(({ leader }) => leader.name) ?? null;
const mine: RunLeader = { name: 'Noor Haddad', archetype: 'The Surveyor', unit: 'Base One', hexaco: { ...aria.hexaco, openness: 0.4 }, instructions: 'Map first.' };

function storageOf(saved: Record<string, unknown> = {}): Storage {
  const map = new Map(Object.entries(saved).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
  } as unknown as Storage;
}

const server: ServerFacts = {
  rateLimit: { status: 'ready', refresh: async () => ({ status: 'ready' as const }) },
  adminConfig: { status: 'ready', hostedDemo: false },
  sessions: { status: 'ready', rows: [], refresh: () => {} },
};

test('a place is the visitor’s version, else the scenario’s; a run it does not fill is Paracosm’s to write', () => {
  assert.deepEqual(names(2, {}), [aria.name, dietrich.name]);
  assert.deepEqual(placedLeaders(mars, 2, { places: { 1: mine } })!.map(({ changed }) => changed), [false, true]);
  assert.equal(names(3, { places: { 1: mine } }), null);
  assert.equal(names(2, {}, unwritten), null);
  assert.equal(names(9, { own: true }), null);
});

test('leaders the visitor writes: the scenario’s first, the rest from the starting profiles, no two of one name', () => {
  const eight = placedLeaders(mars, 8, { own: true })!;
  assert.deepEqual(eight.map(({ leader }) => leader.archetype), [
    aria.archetype, dietrich.archetype, 'The Diplomat', 'The Maverick', 'The Guardian', 'The Strategist', 'The Steward', 'The Steward',
  ]);
  assert.equal(new Set(eight.map(({ leader }) => leader.name)).size, 8);
  assert.deepEqual(names(4, { own: true, places: { 0: { ...mine, name: 'Leader 3' } } }), ['Leader 3', dietrich.name, 'Leader 4', 'Leader 5']);
  assert.deepEqual(names(2, { own: true }, unwritten), ['Leader 1', 'Leader 2']);
});

test('taking a leader out moves the ones after it up as they were', () => {
  const chosen: ChosenLeaders = { own: true, places: { 3: mine } };
  const before = placedLeaders(mars, 5, chosen)!;
  const after = placedLeaders(mars, 4, withoutPlace(mars, 5, chosen, 2))!;
  assert.deepEqual(after.map(({ leader }) => leader.name), [aria.name, dietrich.name, mine.name, 'Leader 4']);
  assert.deepEqual(after.map(({ leader }) => leader.hexaco), [0, 1, 3, 4].map(index => before[index].leader.hexaco));
  assert.deepEqual(names(2, withoutPlace(mars, 3, { own: true }, 0)), [dietrich.name, 'Leader 2']);
});

test('no two leaders share a name after one is taken out or put back', () => {
  const distinct = (size: number, chosen: ChosenLeaders) => {
    const all = names(size, chosen)!;
    assert.equal(new Set(all).size, size, all.join(', '));
  };
  // Dietrich moves up to the first place; the second, put back, is the scenario's Dietrich too.
  const moved = withoutPlace(mars, 3, { own: true }, 0);
  distinct(2, withPlace(2, moved, 1));
  // A leader the visitor named "Leader 3" keeps the name when the ones after it are counted again.
  for (let index = 0; index < 5; index++) distinct(4, withoutPlace(mars, 5, { own: true, places: { 0: { ...mine, name: 'Leader 3' } } }, index));
  for (let index = 0; index < 8; index++) distinct(7, withoutPlace(mars, 8, { own: true }, index));
});

test('Start posts the leaders on the cards, a unit only where the visitor named one, and blank orders as none', () => {
  const storage = storageOf();
  writeRunLeaders(storage, mars.id, { places: { 0: { ...mine, instructions: '  ' } } });
  const posted = effectiveLaunch(server, mars, readLaunchSettings(storage), 2, 'server').body.actors as RunLeader[];
  assert.deepEqual(posted.map(({ name, unit }) => [name, unit]), [[mine.name, 'Base One'], [dietrich.name, undefined]]);
  assert.equal('instructions' in posted[0], false);
  assert.equal('actors' in effectiveLaunch(server, mars, readLaunchSettings(storage), 3, 'server').body, false, 'Paracosm writes three');
  writeRunLeaders(storage, mars.id, { ...readRunLeaders(storage)[mars.id], own: true });
  assert.equal((effectiveLaunch(server, mars, readLaunchSettings(storage), 3, 'server').body.actors as RunLeader[]).length, 3);
  // Another scenario keeps its own.
  assert.equal(effectiveLaunch(server, { ...mars, id: 'other' }, readLaunchSettings(storage), 2, 'server').body.actors instanceof Array, true);
  assert.deepEqual(readRunLeaders(storage).other, undefined);
});

test('a stored leader a run cannot take is left out', () => {
  const read = (places: unknown) => readRunLeaders(storageOf({ [RUN_LEADERS_KEY]: { m: { own: 'yes', places } } })).m;
  assert.deepEqual(read({ 0: { ...mine, name: ' ' }, 1: { ...mine, hexaco: { openness: 7 } }, 2: 'x', 8: mine, 3: mine }), { places: { 3: mine } });
  assert.deepEqual(read(undefined), {});
});

test('an edited part is no longer marked as written by a model, and Put back removes the place', () => {
  const written = { ...aria, aiAuthorship: { model: 'gpt-6-luna', fields: ['name', 'instructions'] } };
  assert.deepEqual(editedLeader(written, { name: 'Ada' }).aiAuthorship, { model: 'gpt-6-luna', fields: ['instructions'] });
  assert.equal('aiAuthorship' in editedLeader(editedLeader(written, { name: 'Ada' }), { instructions: 'Go.' }), false);
  assert.deepEqual(withPlace(2, withPlace(2, {}, 0, mine), 0), { places: {} });
  // A name typed and typed back is no change.
  const [{ leader }] = placedLeaders(mars, 2)!;
  const typed = withEdit(mars, 2, {}, 0, editedLeader(leader, { name: 'Ada' }));
  assert.equal(typed.places?.[0].name, 'Ada');
  assert.deepEqual(withEdit(mars, 2, typed, 0, editedLeader(typed.places![0], { name: leader.name })), { places: {} });
  assert.equal(FREE_ORDER_CHARS, MAX_ORDER_CHARS);
});
