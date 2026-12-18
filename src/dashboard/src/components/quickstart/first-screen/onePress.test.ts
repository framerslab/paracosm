/**
 * A run key's press (onePress.ts): the address it opens on Watch, the saved
 * run it plays when no free run is left, and the line Watch says over it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { asksOnePress, chooseSavedRun, onePressWatchHref, readInstead, savedRunHref, savedRunInsteadWords, withoutOnePress } from './onePress';

const ORIGIN = 'https://paracosm.agentos.sh';

test('a run key’s address opens on Watch, keeping its scenario pick and its what-if', () => {
  const picked = onePressWatchHref(`${ORIGIN}/sim?start=1&tab=quickstart&pick=lunar-outpost`);
  assert.ok(picked);
  const url = new URL(picked);
  assert.equal(url.searchParams.get('tab'), 'sim');
  assert.equal(url.searchParams.get('start'), '1');
  assert.equal(url.searchParams.get('pick'), 'lunar-outpost');
  const whatIf = new URL(onePressWatchHref(`${ORIGIN}/sim?tab=quickstart&start=1&prompt=What+if`) ?? '');
  assert.equal(whatIf.searchParams.get('prompt'), 'What if');
  assert.equal(whatIf.searchParams.get('tab'), 'sim');
});

test('an address with no run key, a Digital twin or a replay opens as it says', () => {
  assert.equal(onePressWatchHref(`${ORIGIN}/sim?tab=quickstart`), null);
  assert.equal(onePressWatchHref(`${ORIGIN}/sim?start=0`), null);
  assert.equal(onePressWatchHref(`${ORIGIN}/sim?tab=quickstart&make=twin&twin=t2d-glp1-protocol&start=1`), null);
  assert.equal(onePressWatchHref(`${ORIGIN}/sim?replay=abc&tab=sim&start=1`), null);
  assert.equal(asksOnePress('not an address'), false);
  assert.equal(new URL(withoutOnePress(`${ORIGIN}/sim?tab=sim&start=1&pick=atlas-lab`)).search, '?tab=sim&pick=atlas-lab');
});

test('the saved run is the scenario’s own, else Mars Genesis’s, else the first, and none with no examples', () => {
  const mars = { id: 'm', scenarioId: 'mars-genesis', scenarioName: 'Mars Genesis' };
  const lunar = { id: 'l', scenarioId: 'lunar-outpost', scenarioName: 'Lunar Outpost' };
  const atlas = { id: 'a', scenarioId: 'atlas-lab', scenarioName: 'Atlas Lab' };
  assert.deepEqual(chooseSavedRun([mars, lunar], 'lunar-outpost'), { run: lunar, fallback: false });
  assert.deepEqual(chooseSavedRun([lunar, mars], 'deep-ocean-station'), { run: mars, fallback: true });
  assert.deepEqual(chooseSavedRun([atlas], 'deep-ocean-station'), { run: atlas, fallback: true });
  assert.deepEqual(chooseSavedRun([lunar, mars], null), { run: mars, fallback: true });
  assert.equal(chooseSavedRun([], 'mars-genesis'), null);
});

test('a saved run in place of a run plays from turn 1 on Watch, and its address says why', () => {
  const own = new URL(savedRunHref(ORIGIN, 'l', {}));
  assert.equal(own.pathname, '/sim');
  assert.deepEqual(Object.fromEntries(own.searchParams), { tab: 'sim', replay: 'l', watchTurn: '1', watchPlay: '1', instead: 'no_free_run' });
  assert.deepEqual(readInstead(own.href), { asked: null, whatIf: false });
  // The scenario asked for travels as its id: Watch names it only as the page holds it.
  const fallback = savedRunHref(ORIGIN, 'm', { asked: 'deep-ocean-station' });
  assert.equal(new URL(fallback).searchParams.get('asked'), 'deep-ocean-station');
  assert.deepEqual(readInstead(fallback), { asked: 'deep-ocean-station', whatIf: false });
  // Offered after a run that did not start: it plays from turn 1 and says nothing of a limit.
  assert.equal(readInstead(savedRunHref(ORIGIN, 'm')), null);
});

test('a saved run in place of a typed what-if says so in its address, and never the what-if', () => {
  const href = savedRunHref(ORIGIN, 'm', { whatIf: true });
  assert.deepEqual(Object.fromEntries(new URL(href).searchParams),
    { tab: 'sim', replay: 'm', watchTurn: '1', watchPlay: '1', instead: 'no_free_run', whatif: '1' });
  assert.deepEqual(readInstead(href), { asked: null, whatIf: true });
  // A whatif mark alone, with no limit said, is no saved run in place of one.
  assert.equal(readInstead(`${ORIGIN}/sim?tab=sim&replay=m&whatif=1`), null);
});

test('Watch’s line over the saved run says it is one, of which scenario, and when free runs return', () => {
  assert.equal(savedRunInsteadWords({ scenario: 'Lunar Outpost', resetTime: '4:00 PM PST' }),
    'No free run is left today, so this is a saved run of Lunar Outpost. Free runs return at 4:00 PM PST.');
  assert.equal(savedRunInsteadWords({ scenario: 'Mars Genesis', asked: 'Deep Ocean Station' }),
    'No free run is left today, and Deep Ocean Station has no saved run, so this is a saved run of Mars Genesis.');
  assert.equal(savedRunInsteadWords({}), 'No free run is left today, so this is a saved run.');
});

test('Watch’s line over the saved run played in place of a typed what-if says the what-if did not run', () => {
  assert.equal(savedRunInsteadWords({ scenario: 'Mars Genesis', resetTime: '4:00 PM PST', whatIf: true }),
    'No free run is left today, so your what-if did not run. This is a saved run of Mars Genesis. Free runs return at 4:00 PM PST.');
  assert.equal(savedRunInsteadWords({ whatIf: true }), 'No free run is left today, so your what-if did not run. This is a saved run.');
});

test('once the demo’s free runs of the day are used up, the line says that, and that the visitor’s own key starts a run', () => {
  assert.equal(savedRunInsteadWords({ scenario: 'Lunar Outpost', resetTime: '4:00 PM PST', scope: 'demo' }),
    'The demo’s free runs for today are used up, so this is a saved run of Lunar Outpost. Free runs return at 4:00 PM PST. You can start a run on your own API key.');
  assert.equal(savedRunInsteadWords({ scenario: 'Mars Genesis', whatIf: true, scope: 'demo' }),
    'The demo’s free runs for today are used up, so your what-if did not run. This is a saved run of Mars Genesis. You can start a run on your own API key.');
  assert.equal(savedRunInsteadWords({ scope: 'address' }), 'No free run is left today, so this is a saved run.');
});

test('a saved run played at the demo’s ceiling carries that limit in its address, what-if or not', () => {
  const href = savedRunHref(ORIGIN, 'l', { scope: 'demo' });
  assert.equal(new URL(href).searchParams.get('instead'), 'demo_limit');
  assert.deepEqual(readInstead(href), { asked: null, whatIf: false, scope: 'demo' });
  assert.deepEqual(readInstead(savedRunHref(ORIGIN, 'm', { whatIf: true, scope: 'demo' })), { asked: null, whatIf: true, scope: 'demo' });
  assert.equal(new URL(savedRunHref(ORIGIN, 'l', { scope: 'address' })).searchParams.get('instead'), 'no_free_run');
  assert.equal(readInstead(`${ORIGIN}/sim?tab=sim&replay=m&instead=elsewhere`), null);
});
