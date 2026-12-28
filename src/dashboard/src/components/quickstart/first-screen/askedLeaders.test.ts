import test from 'node:test';
import assert from 'node:assert/strict';
import type { LeaderInfo } from '../../../hooks/useGameState.js';
import { askForLeaders, takeAskedLeaders, withAskedLeaders } from './askedLeaders.js';
import { placedLeaders, type RunLeader } from './runLeaders.js';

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
  // The visitor's version of a leader the scenario writes is not replaced.
  assert.equal(withAskedLeaders(MARS, 4, { places: { 0: asked[0] } }, four), null);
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
