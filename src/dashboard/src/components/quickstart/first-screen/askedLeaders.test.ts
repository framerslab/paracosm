import test from 'node:test';
import assert from 'node:assert/strict';
import type { LeaderInfo } from '../../../hooks/useGameState.js';
import { askForLeaders, takeAskedLeaders, withAskedLeaders } from './askedLeaders.js';
import { placedLeaders, readRunLeaders, withEdit, withoutOwn, withoutPlace, writeRunLeaders, type ChosenLeaders, type RunLeader } from './runLeaders.js';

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

const HEXACO = { openness: 0.7, conscientiousness: 0.4, extraversion: 0.5, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.6 };
/** A leader as a run's first frame names one Paracosm wrote. */
const played = (name: string): LeaderInfo => ({
  name, archetype: 'The Warden', unit: 'Base One', hexaco: HEXACO, instructions: `${name} leads.`,
  aiAuthorship: { model: 'gpt-5.4-mini', fields: ['name', 'unit', 'instructions'] },
});
type Scenario = Parameters<typeof withAskedLeaders>[0];
const COMPILED = { presets: [] } as unknown as Scenario;
const MARS = { presets: [{ id: 'default', leaders: [played('Aria Chen'), played('Dietrich Voss')] }] } as unknown as Scenario;

test('the leaders Paracosm wrote for a run stand in place on Run, for that scenario and once', () => {
  const { held, storage } = tabStorage();
  askForLeaders('harbour-trial', [played('Ilse Marsh'), played('Tomas Reed')], storage);
  const asked = takeAskedLeaders('harbour-trial', storage)!;
  assert.deepEqual(asked.map(({ name }) => name), ['Ilse Marsh', 'Tomas Reed']);
  // The server names a leader's unit by place, so neither the unit nor who wrote it goes along.
  assert.equal(asked.some(leader => 'unit' in leader), false);
  assert.deepEqual(asked[0].aiAuthorship, { model: 'gpt-5.4-mini', fields: ['name', 'instructions'] });
  assert.equal(held.size, 0);
  assert.equal(takeAskedLeaders('harbour-trial', storage), null);

  assert.equal(placedLeaders(COMPILED, 2, {}), null);
  const chosen = withAskedLeaders(COMPILED, 2, {}, asked)!;
  assert.deepEqual(placedLeaders(COMPILED, 2, chosen)!.map(({ leader }) => leader), asked);
});

test('another scenario takes none of them, and they do not wait for theirs', () => {
  const { storage } = tabStorage();
  askForLeaders('harbour-trial', [played('Ilse Marsh'), played('Tomas Reed')], storage);
  assert.equal(takeAskedLeaders('mars-genesis', storage), null);
  assert.equal(takeAskedLeaders('harbour-trial', storage), null);
});

test('Run keeps the leaders it holds, the visitor’s own among them', () => {
  const asked = [played('Ilse Marsh'), played('Tomas Reed')] as unknown as RunLeader[];
  const four = [...asked, played('Noor Haddad'), played('Juno Park')] as unknown as RunLeader[];
  // The scenario fills the pair, or the visitor wrote it.
  assert.equal(withAskedLeaders(MARS, 2, {}, asked), null);
  assert.equal(withAskedLeaders(COMPILED, 2, { own: true }, asked), null);
  // A run of four on a scenario that writes two: Paracosm would write all four.
  assert.deepEqual(placedLeaders(MARS, 4, withAskedLeaders(MARS, 4, {}, four)!)!.map(({ leader }) => leader.name), four.map(({ name }) => name));
  // A day's free run is a pair, whatever the run watched held.
  assert.equal(withAskedLeaders(COMPILED, 2, {}, four), null);
});

test('a run that does not record every leader’s scores leaves none, nor does a blocked browser', () => {
  const { held, storage } = tabStorage();
  askForLeaders('harbour-trial', [played('Ilse Marsh'), played('Tomas Reed')], storage);
  askForLeaders('harbour-trial', [played('Ilse Marsh'), { ...played('Tomas Reed'), hexaco: {} }], storage);
  assert.equal(held.size, 0);
  askForLeaders('harbour-trial', [played('Ilse Marsh'), null], storage);
  assert.equal(held.size, 0);
  assert.doesNotThrow(() => askForLeaders('harbour-trial', [played('Ilse Marsh'), played('Tomas Reed')], blocked));
  assert.equal(takeAskedLeaders('harbour-trial', blocked), null);
});

test('the leaders of the run watched stand for a run of their number alone: the scenario’s pair and the visitor’s own stay', () => {
  const four = ['Ilse Marsh', 'Tomas Reed', 'Noor Haddad', 'Juno Park'].map(played) as unknown as RunLeader[];
  const names = (scenario: Scenario, size: number, chosen: ChosenLeaders) => placedLeaders(scenario, size, chosen)?.map(({ leader }) => leader.name) ?? null;
  const ranking = withAskedLeaders(MARS, 4, {}, four)!;
  assert.deepEqual(names(MARS, 4, ranking), four.map(({ name }) => name));
  assert.deepEqual(names(MARS, 2, ranking), ['Aria Chen', 'Dietrich Voss']);
  // Paracosm writes them again once the visitor asks it to, and nothing of the run is left.
  assert.equal(names(MARS, 4, withoutOwn(ranking)), null);

  // Two the visitor wrote and set aside for later: they come back with Write them yourself.
  const mine = { own: false, places: { 0: played('Ada Holm'), 1: played('Bo Lind') } } as unknown as ChosenLeaders;
  const asked = withAskedLeaders(COMPILED, 2, mine, four.slice(0, 2))!;
  assert.deepEqual(names(COMPILED, 2, asked), ['Ilse Marsh', 'Tomas Reed']);
  assert.deepEqual(names(COMPILED, 2, { ...withoutOwn(asked), own: true }), ['Ada Holm', 'Bo Lind']);

  // An edit or a removal in a run of theirs is of theirs alone.
  const edited = withEdit(MARS, 4, { ...ranking, places: mine.places }, 1, { ...four[1], name: 'Tam Reed' });
  assert.deepEqual(names(MARS, 4, edited), ['Ilse Marsh', 'Tam Reed', 'Noor Haddad', 'Juno Park']);
  assert.deepEqual(names(MARS, 2, edited), ['Ada Holm', 'Bo Lind']);
  assert.deepEqual(names(MARS, 3, withoutPlace(MARS, 4, edited, 0)), ['Tam Reed', 'Noor Haddad', 'Juno Park']);

  // Another run of the same number takes their place, and the browser keeps them for the next visit.
  const next = withAskedLeaders(MARS, 4, edited, [...four].reverse())!;
  assert.deepEqual(names(MARS, 4, next), ['Juno Park', 'Noor Haddad', 'Tomas Reed', 'Ilse Marsh']);
  const { storage } = tabStorage();
  writeRunLeaders(storage(), 'mars-genesis', next);
  assert.deepEqual(readRunLeaders(storage())['mars-genesis'].asked, next.asked);
});
