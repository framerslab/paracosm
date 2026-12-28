/**
 * A digital twin's world, decider and turns on the Run tab's Digital twin
 * card: the world the card settles on and the worlds it offers, the clock
 * the card reads a world's turns from, the line that sets the change's
 * duration against those turns, and the part of the request the three
 * controls set, posted to the twin route itself.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { MAX_ORDER_CHARS } from '../../src/engine/presets/fill-instructions.js';
import { buildTimeSchedule } from '../../src/runtime/util/runtime-helpers.js';
import type { WorldModel } from '../../src/runtime/world-model/index.js';
import { TWIN_RUN_TURNS } from '../../src/server/digital-twin-example.js';
import {
  DEFAULT_DIGITAL_TWIN_LEADER, TWIN_MAX_POPULATION, handleSimulateIntervention, type QuickstartDeps,
} from '../../src/server/routes/quickstart.js';
import { deciderName, lastsLine } from '../../src/dashboard/src/components/digital-twin/DigitalTwinPanel.js';
import {
  DEFAULT_DECIDER, DEFAULT_RUN_DRAFT, TWIN_DEFAULT_TURNS, TWIN_DEFAULT_WORLD, TWIN_MOST_PEOPLE, TWIN_TURN_BOUNDS,
  changeSpanLine, deciderOf, idFromName, isDefaultRun, readRunDraft, turnTimes, turnsFieldText, turnsOf, twinRunLine, twinRunRequest, twinSizeLine,
  twinWorld, twinWorldChoices, worldClock, worldDeciders, worldSize,
} from '../../src/dashboard/src/components/digital-twin/twin-run.js';

const NBSP = '\u00a0';
/** A line with its no-break spaces as plain ones, to read it against. */
const plain = (line: string | null): string | null => line?.replace(/\u00a0/g, ' ') ?? null;

const scenarioFile = (name: string) => JSON.parse(readFileSync(new URL(`../../scenarios/${name}`, import.meta.url), 'utf-8'));
const t2d = scenarioFile('t2d-glp1-protocol.json');
const firstWeek = scenarioFile('product-first-week.json');
const mars = scenarioFile('mars.json');
const lunar = scenarioFile('lunar.json');
/** Every bundled scenario that writes leaders. */
const withLeaders: Array<{ id: string; presets: Array<{ leaders?: Array<{ name: string }> }> }> = readdirSync(new URL('../../scenarios/', import.meta.url))
  .filter(name => name.endsWith('.json'))
  .map(scenarioFile)
  .filter(scenario => Array.isArray(scenario.presets) && scenario.presets[0]?.leaders?.length > 0);

const week = { one: 'week', many: 'weeks' };
const FIRST_WEEK = { id: 'product-first-week', name: 'First Week With a Tool' };
const MARS = { id: 'mars-genesis', name: 'Mars Genesis' };
/** The server's list, as the card reads it: each world's id and name. */
const listing = (...worlds: Array<{ id: string; name: string }>) => new Map(worlds.map(({ id, name }) => [id, name]));

test('the card holds the server\'s own figures for a twin: its default leader, its turns and its people cap', () => {
  assert.equal(DEFAULT_DECIDER, DEFAULT_DIGITAL_TWIN_LEADER.name);
  assert.equal(TWIN_DEFAULT_TURNS, TWIN_RUN_TURNS);
  assert.equal(TWIN_MOST_PEOPLE, TWIN_MAX_POPULATION);
});

test('the server\'s own twin world is named, timed and sized as its file states', () => {
  assert.equal(TWIN_DEFAULT_WORLD.id, t2d.id);
  assert.equal(TWIN_DEFAULT_WORLD.name, t2d.labels.name);
  assert.deepEqual(worldClock(t2d), TWIN_DEFAULT_WORLD.clock);
  assert.deepEqual(worldSize(t2d), { people: TWIN_DEFAULT_WORLD.size.people, noun: TWIN_DEFAULT_WORLD.size.noun, turns: TWIN_DEFAULT_WORLD.size.turns });
});

test('a world\'s clock is read as the engine reads it for a run that sets no start and no time a turn', () => {
  assert.deepEqual(worldClock(mars), { unit: { one: 'year', many: 'years' }, start: 2035, perTurn: 8 });
  // A scenario that states no time a turn: the engine steps one unit a turn.
  assert.equal(lunar.setup.defaultTimePerTurn, undefined);
  assert.deepEqual(worldClock(lunar), { unit: { one: 'year', many: 'years' }, start: 2030, perTurn: 1 });
  // No unit, no start: the engine starts at 0. A time a turn that is not above 0 takes the engine's widening gaps.
  assert.deepEqual(worldClock({}), { unit: null, start: 0, perTurn: 1 });
  assert.deepEqual(worldClock({ labels: {}, setup: { defaultStartTime: 3, defaultTimePerTurn: 0 } } as never), { unit: null, start: 3, perTurn: null });
  // A unit the world gives a length to keeps it; a plural is made where none is named.
  assert.deepEqual(
    worldClock({ labels: { timeUnitNoun: 'Sprint' }, setup: { defaultStartTime: 1, yearsPerTimeUnit: 2 / 52 } } as never),
    { unit: { one: 'sprint', many: 'sprints', years: 2 / 52 }, start: 1, perTurn: 1 },
  );
});

test('each turn stands at the time the engine schedules it', () => {
  for (const clock of [{ start: 1, perTurn: 2 }, { start: 2035, perTurn: 8 }, { start: 0, perTurn: 1 }, { start: 1, perTurn: 0.5 }]) {
    assert.deepEqual(turnTimes(clock, 6), buildTimeSchedule(clock.start, 6, clock.perTurn), JSON.stringify(clock));
  }
  // No time a turn above 0: the engine's own widening gaps, for as many turns as a twin takes and past them.
  assert.deepEqual(turnTimes({ start: 2030, perTurn: null }, 14), buildTimeSchedule(2030, 14, 0));
  assert.deepEqual(turnTimes({ start: 1, perTurn: 2 }, 0), []);
});

test('the line sets the change against the run: the span the turns cover, then where the change ends', () => {
  const line = (times: number[], duration: { value: number; unit: string } | null, unit: { one: string; many: string; years?: number } | null = week) =>
    plain(changeSpanLine({ times, unit, duration }));

  // The patient example as the card opens it: 84 days in a world of weeks, two turns two weeks apart.
  assert.equal(line([1, 3], { value: 84, unit: 'days' }), '2 turns cover 2 weeks, Week 1 to Week 3. The change lasts 84 days (12 weeks), past the last turn.');
  // More turns reach further, and the change still outlasts them: 12 weeks against 10.
  assert.equal(line(turnTimes(TWIN_DEFAULT_WORLD.clock, 6), { value: 84, unit: 'days' }), '6 turns cover 10 weeks, Week 1 to Week 11. The change lasts 84 days (12 weeks), past the last turn.');
  // A shorter change ends on a turn, or between two.
  assert.equal(line([1, 3, 5, 7, 9, 11], { value: 4, unit: 'weeks' }), '6 turns cover 10 weeks, Week 1 to Week 11. The change lasts 4 weeks and ends at turn 3.');
  assert.equal(line([1, 3, 5], { value: 3, unit: 'weeks' }), '3 turns cover 4 weeks, Week 1 to Week 5. The change lasts 3 weeks and ends between turns 2 and 3.');
  assert.equal(line([1, 3, 5], { value: 4, unit: 'weeks' }), '3 turns cover 4 weeks, Week 1 to Week 5. The change lasts 4 weeks and ends at turn 3.');
  // One turn stands at the start, where every change begins.
  assert.equal(line([1], { value: 84, unit: 'days' }), '1 turn falls at Week 1. The change lasts 84 days (12 weeks), past that turn.');
  // Months and years are counted alike, so 12 months are 1 year; turns 8 years apart leave the change inside the first gap.
  assert.equal(
    line([2035, 2043], { value: 12, unit: 'months' }, { one: 'year', many: 'years' }),
    '2 turns cover 8 years, Year 2035 to Year 2043. The change lasts 12 months (1 year) and ends between turns 1 and 2.',
  );
  // Months against days or weeks is about: a year of 365.25 days.
  assert.equal(
    line([1, 3, 5], { value: 12, unit: 'months' }, { one: 'day', many: 'days' }),
    '3 turns cover 4 days, Day 1 to Day 5. The change lasts 12 months (about 365 days), past the last turn.',
  );
  assert.equal(line([1, 3, 5, 7], { value: 1, unit: 'months' }), '4 turns cover 6 weeks, Week 1 to Week 7. The change lasts 1 month (about 4.3 weeks) and ends between turns 3 and 4.');
  // Turns a run recorded at uneven times are read as they stand.
  assert.equal(
    line([2035, 2037, 2040], { value: 3, unit: 'years' }, { one: 'year', many: 'years' }),
    '3 turns cover 5 years, Year 2035 to Year 2040. The change lasts 3 years and ends between turns 2 and 3.',
  );

  // Each figure stays with its unit.
  assert.ok(changeSpanLine({ times: [1, 3], unit: week, duration: { value: 84, unit: 'days' } }).includes(`84${NBSP}days (12${NBSP}weeks)`));
});

test('the line says so plainly where it has nothing to compare', () => {
  const noEnd = '2 turns cover 2 weeks, Week 1 to Week 3. No duration is set, so the run is told no end for the change.';
  assert.equal(plain(changeSpanLine({ times: [1, 3], unit: week, duration: null })), noEnd);
  assert.equal(plain(changeSpanLine({ times: [1, 3], unit: week, duration: { value: 0, unit: 'weeks' } })), noEnd);

  // A world that names no unit of time, and a run's file that records the engine's stand-in for one.
  const noUnit = 'This world names no unit of time for its turns, so a change of 12 weeks cannot be placed against them.';
  assert.equal(plain(changeSpanLine({ times: [0, 1], unit: null, duration: { value: 12, unit: 'weeks' } })), noUnit);
  assert.equal(plain(changeSpanLine({ times: [0, 1], unit: { one: 'time', many: 'times' }, duration: { value: 12, unit: 'weeks' } })), noUnit);
  assert.equal(changeSpanLine({ times: [0, 1], unit: null }), 'This world names no unit of time for its turns.');

  // A unit with no length in days or months: the span is said, the comparison is not.
  assert.equal(
    plain(changeSpanLine({ times: [1, 2], unit: { one: 'sol', many: 'sols' }, duration: { value: 12, unit: 'weeks' } })),
    '2 turns cover 1 sol, Sol 1 to Sol 2. This world counts in sols, so a change of 12 weeks cannot be placed against its turns.',
  );
  // The same unit once its world gives it a length in years.
  assert.equal(
    plain(changeSpanLine({ times: [1, 2, 3], unit: { one: 'sprint', many: 'sprints', years: 2 / 52 }, duration: { value: 4, unit: 'weeks' } })),
    '3 turns cover 2 sprints, Sprint 1 to Sprint 3. The change lasts 4 weeks (about 2 sprints) and ends between turns 2 and 3.',
  );
  // A run of no turns has no line.
  assert.equal(changeSpanLine({ times: [], unit: week, duration: { value: 12, unit: 'weeks' } }), '');
});

test('the result reads the same line, and who decided, from the run\'s file', () => {
  const artifact = {
    intervention: { id: 'three-step-setup', duration: { value: 3, unit: 'days' } },
    trajectory: { timeUnit: { singular: 'day', plural: 'days' }, timepoints: [1, 3, 5].map(time => ({ time, label: `Day ${time}` })) },
    scenarioExtensions: { paracosmInternal: { leader: { name: 'Ines Moreau' } } },
    decisions: [{ actor: 'Someone else' }],
  };
  // The card's line for the same clock, turns and duration.
  assert.equal(lastsLine(artifact), changeSpanLine({ times: turnTimes({ start: 1, perTurn: 2 }, 3), unit: { one: 'day', many: 'days' }, duration: { value: 3, unit: 'days' } }));
  assert.equal(plain(lastsLine(artifact)), '3 turns cover 4 days, Day 1 to Day 5. The change lasts 3 days and ends between turns 2 and 3.');
  assert.equal(deciderName(artifact), 'Ines Moreau');
  // A file with no leader of its own names the one its first decision names; one with neither names none.
  assert.equal(deciderName({ decisions: [{ actor: 'Theo Lindqvist' }] }), 'Theo Lindqvist');
  assert.equal(deciderName({}), undefined);
  // A change with no duration: the card's line for one, on a file's own times.
  assert.equal(plain(lastsLine({ ...artifact, intervention: { id: 'three-step-setup' } })), '3 turns cover 4 days, Day 1 to Day 5. No duration is set, so the run is told no end for the change.');
  // No turn, or no change on record: no line.
  assert.equal(lastsLine({ ...artifact, trajectory: { timeUnit: { singular: 'day', plural: 'days' }, timepoints: [] } }), '');
  assert.equal(lastsLine({ ...artifact, intervention: undefined }), '');
  // A file that names no unit says so.
  assert.equal(
    plain(lastsLine({ ...artifact, trajectory: { timepoints: [{ time: 1 }, { time: 2 }] } })),
    'This world names no unit of time for its turns, so a change of 3 days cannot be placed against them.',
  );
});

test('the world a twin runs in: the visitor\'s choice, else the example\'s own, else the scenario loaded on Run, else the server\'s', () => {
  const own = { id: TWIN_DEFAULT_WORLD.id, name: TWIN_DEFAULT_WORLD.name };
  assert.deepEqual(twinWorld({ chosen: null, example: FIRST_WEEK, onRun: MARS, listed: null }), { world: FIRST_WEEK, letGo: null });
  assert.deepEqual(twinWorld({ chosen: null, example: null, onRun: MARS, listed: null }), { world: MARS, letGo: null });
  assert.deepEqual(twinWorld({ chosen: null, onRun: null, listed: null }), { world: own, letGo: null });
  assert.deepEqual(twinWorld({ chosen: FIRST_WEEK, example: null, onRun: MARS, listed: listing(MARS, FIRST_WEEK) }), { world: FIRST_WEEK, letGo: null });

  // A world of the visitor's that the server's list lacks: the card says so and runs where it opens.
  const mine = { id: 'my-clinic', name: 'My Clinic' };
  assert.deepEqual(twinWorld({ chosen: mine, example: null, onRun: MARS, listed: listing(MARS) }), { world: MARS, letGo: mine });
  assert.deepEqual(twinWorld({ chosen: mine, example: FIRST_WEEK, onRun: MARS, listed: listing(MARS, FIRST_WEEK) }), { world: FIRST_WEEK, letGo: mine });
  // One the server opens by its id though the list leaves it out stands.
  assert.deepEqual(twinWorld({ chosen: mine, example: FIRST_WEEK, onRun: MARS, listed: listing(MARS, FIRST_WEEK), opens: mine.id }), { world: mine, letGo: null });
  // Until the list loads, the choice stands.
  assert.deepEqual(twinWorld({ chosen: mine, example: null, onRun: MARS, listed: null }), { world: mine, letGo: null });
  // The scenario loaded on Run is the server's by its own answer, and its own twin world needs no listing.
  assert.deepEqual(twinWorld({ chosen: null, example: null, onRun: MARS, listed: listing() }), { world: MARS, letGo: null });
  assert.deepEqual(twinWorld({ chosen: own, example: FIRST_WEEK, onRun: MARS, listed: listing() }), { world: own, letGo: null });
  // Once the server says it holds that scenario no more, the card passes it over, the visitor's own pick of it included.
  assert.deepEqual(twinWorld({ chosen: mine, example: null, onRun: null, listed: listing(MARS) }), { world: own, letGo: mine });
  // A world renamed since it was chosen goes by the name the list gives it; the server's own twin world keeps the card's.
  assert.deepEqual(twinWorld({ chosen: mine, example: null, onRun: MARS, listed: listing(MARS, { ...mine, name: 'My Clinic, March' }) }), { world: { id: mine.id, name: 'My Clinic, March' }, letGo: null });
  assert.deepEqual(twinWorld({ chosen: own, example: null, onRun: MARS, listed: listing({ id: own.id, name: 'A copy in the catalog' }) }), { world: own, letGo: null });
  // An id the twin route would refuse (3 to 80 characters) is never the world.
  const short = { id: 'ab', name: 'Too short' };
  assert.deepEqual(twinWorld({ chosen: short, example: null, onRun: MARS, listed: null }), { world: MARS, letGo: short });
});

test('the World control lists the server\'s own twin world, the built-ins, then the visitor\'s own, each once', () => {
  const choices = twinWorldChoices({
    bundled: [{ id: 'lunar-outpost', name: 'Lunar Outpost' }, MARS, { id: TWIN_DEFAULT_WORLD.id, name: 'A copy in the catalog' }, { id: 'ab', name: 'Too short' }],
    yours: [{ id: 'my-clinic', name: 'My Clinic' }, { id: 'unnamed-world' }],
    known: [MARS, FIRST_WEEK],
  });
  assert.deepEqual(choices.bundled.map(world => world.name), ['T2D + GLP-1 Care', 'Lunar Outpost', 'Mars Genesis', 'First Week With a Tool']);
  assert.deepEqual(choices.yours, [{ id: 'my-clinic', name: 'My Clinic' }, { id: 'unnamed-world', name: 'unnamed-world' }]);
  // With no list, the card still offers the worlds it knows of.
  assert.deepEqual(twinWorldChoices({ bundled: [], yours: [], known: [FIRST_WEEK, MARS] }).bundled.map(world => world.id), [TWIN_DEFAULT_WORLD.id, FIRST_WEEK.id, MARS.id]);
});

test('the Decider control offers each bundled world\'s own leaders, in the shape the twin route takes', () => {
  assert.ok(withLeaders.length >= 8, 'the bundled scenarios with leaders are read');
  for (const scenario of withLeaders) {
    const deciders = worldDeciders(scenario as never);
    assert.deepEqual(deciders.map(leader => leader.name), scenario.presets[0].leaders!.map(leader => leader.name), scenario.id);
    for (const leader of deciders) {
      assert.deepEqual(Object.keys(leader.hexaco), ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'emotionality', 'honestyHumility']);
      assert.ok((leader.instructions ?? '').length <= MAX_ORDER_CHARS);
    }
  }
  // A scenario that writes no leaders, or sends no presets at all, offers the default decider alone.
  assert.deepEqual(worldDeciders({ presets: [] }), []);
  assert.deepEqual(worldDeciders({}), []);
});

test('a leader the twin route would refuse is not offered, and orders over its limit are cut to it', () => {
  const hexaco = { openness: 0.5, conscientiousness: 0.5, extraversion: 0.5, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.5 };
  const leader = { name: 'Dr. Ada Lin', archetype: 'Clinician', hexaco };
  assert.deepEqual(deciderOf(leader), leader);
  assert.equal(deciderOf({ ...leader, name: 'x'.repeat(81) }), null);
  assert.equal(deciderOf({ ...leader, name: '  ' }), null);
  assert.equal(deciderOf({ ...leader, archetype: 'x'.repeat(61) }), null);
  assert.equal(deciderOf({ ...leader, hexaco: { ...hexaco, emotionality: undefined } }), null);
  assert.equal(deciderOf({ ...leader, hexaco: { ...hexaco, openness: 1.2 } }), null);
  assert.equal(deciderOf({ name: 'No scores', archetype: 'Clinician' }), null);
  assert.equal(deciderOf('Dr. Ada Lin'), null);

  // Orders are cut to the route's limit, never through a surrogate pair; blank orders and an over-long unit are left out.
  assert.equal(deciderOf({ ...leader, instructions: 'a'.repeat(MAX_ORDER_CHARS + 50) })!.instructions, 'a'.repeat(MAX_ORDER_CHARS));
  assert.equal(deciderOf({ ...leader, instructions: `${'a'.repeat(MAX_ORDER_CHARS - 1)}😀 and more` })!.instructions, 'a'.repeat(MAX_ORDER_CHARS - 1));
  assert.deepEqual(deciderOf({ ...leader, instructions: '  ', unit: 'u'.repeat(81) }), leader);
  assert.deepEqual(deciderOf({ ...leader, unit: 'Ward 4', description: 'Careful.' }), { name: leader.name, archetype: leader.archetype, unit: 'Ward 4', hexaco, description: 'Careful.' });
  // A source the route would refuse is left out; one it takes is kept. Fields the route does not read are not sent.
  assert.deepEqual(deciderOf({ ...leader, aiAuthorship: { model: 'Written by hand, not by a model', fields: ['name'] }, traitProfile: { modelId: 'hexaco' } }), leader);
  assert.deepEqual(deciderOf({ ...leader, aiAuthorship: { model: 'gpt-6.1-terra', fields: ['name', 'instructions'] } })!.aiAuthorship, { model: 'gpt-6.1-terra', fields: ['name', 'instructions'] });
});

test('Turns takes a whole number from 1 to 6, or to a smaller cap', () => {
  assert.deepEqual(TWIN_TURN_BOUNDS, { min: 1, max: 6 });
  assert.deepEqual(['1', '2', ' 3 ', '6'].map(text => turnsOf(text)), [1, 2, 3, 6]);
  assert.deepEqual(['0', '7', '2.5', '', 'two', '-1', '1e1'].map(text => turnsOf(text)), [null, null, null, null, null, null, null]);
  // The hosted demo's turn cap, where it is under 6.
  assert.equal(turnsOf('4', 4), 4);
  assert.equal(turnsOf('5', 4), null);
  // A field at the default opens on the cap where the cap is under it, a run the route takes; a figure the visitor set stands.
  assert.equal(turnsFieldText('2', 1), '1');
  assert.equal(turnsOf(turnsFieldText('2', 1), 1), 1);
  assert.equal(turnsFieldText('2', 4), '2');
  assert.equal(turnsFieldText('2'), '2');
  assert.equal(turnsFieldText('5', 1), '5');
  assert.equal(turnsFieldText('', 1), '');
});

test('what the card keeps of the run reads back, each part on its own', () => {
  const [ines] = worldDeciders(firstWeek);
  const kept = JSON.parse(JSON.stringify({ world: FIRST_WEEK, decider: ines, turns: '3' }));
  assert.deepEqual(readRunDraft(kept), { world: FIRST_WEEK, decider: ines, turns: '3' });
  assert.equal(isDefaultRun(readRunDraft(kept)), false);
  // A draft from before the run was kept, and parts of another shape, open as the card opens.
  assert.deepEqual(readRunDraft(undefined), DEFAULT_RUN_DRAFT);
  assert.deepEqual(readRunDraft({ world: 'mars-genesis', decider: { name: 'No scores' }, turns: 3 }), DEFAULT_RUN_DRAFT);
  assert.deepEqual(readRunDraft({ world: { id: 'my-clinic' } }), { world: { id: 'my-clinic', name: 'my-clinic' }, decider: null, turns: '2' });
  assert.equal(isDefaultRun(DEFAULT_RUN_DRAFT), true);
  assert.equal(isDefaultRun({ ...DEFAULT_RUN_DRAFT, turns: '3' }), false);
});

test('the card says the world, the decider and the turns in full, and what the demo runs of the world', () => {
  assert.equal(plain(twinRunLine('First Week With a Tool', 'Ines Moreau', 3)), 'This twin runs in First Week With a Tool, decided by Ines Moreau, for 3 turns.');
  assert.equal(plain(twinRunLine('T2D + GLP-1 Care', DEFAULT_DECIDER, 1)), 'This twin runs in T2D + GLP-1 Care, decided by Cautious Methodical Evaluator, for 1 turn.');
  // While the Turns field holds none a run can take, the line leaves them out.
  assert.equal(twinRunLine('Mars Genesis', DEFAULT_DECIDER, null), 'This twin runs in Mars Genesis, decided by Cautious Methodical Evaluator.');

  // The line under the examples follows the turns: the patient's world names six.
  assert.equal(plain(twinSizeLine(TWIN_DEFAULT_WORLD.size, 2)), 'The demo runs 1 patient for 2 of 6 turns.');
  assert.equal(plain(twinSizeLine(TWIN_DEFAULT_WORLD.size, 3)), 'The demo runs 1 patient for 3 of 6 turns.');
  assert.equal(twinSizeLine(TWIN_DEFAULT_WORLD.size, 6), null);
  // A twin set to more turns than its world names runs them all: nothing is cut, so nothing is said.
  assert.deepEqual(worldSize(firstWeek), { people: 1, noun: 'people', turns: 4 });
  assert.equal(plain(twinSizeLine(worldSize(firstWeek)!, 3)), 'The demo runs 1 person for 3 of 4 turns.');
  assert.equal(twinSizeLine(worldSize(firstWeek)!, 6), null);
  // A world of many people: the hosted demo's cap on its own keys, and the route's cap of 100 on any key.
  assert.equal(plain(twinSizeLine(worldSize(mars)!, 2, 30)), 'The demo runs 30 of 100 colonists for 2 of 6 turns.');
  assert.equal(plain(twinSizeLine(worldSize(mars)!, 6, 30)), 'The demo runs 30 of 100 colonists for 6 turns.');
  assert.equal(plain(twinSizeLine({ people: 480, noun: 'people', turns: 6 }, 6)), 'The demo runs 100 of 480 people for 6 turns.');
  // A scenario that states no turns has no size to set the twin against.
  assert.equal(worldSize({ labels: {}, setup: {} } as never), null);
});

/* The request, on the twin route itself. */

function fakeRes() {
  let status = 0;
  let body = '';
  const res = {
    writeHead: (code: number) => { status = code; },
    end: (text?: string) => { if (text) body = text; },
  } as unknown as ServerResponse;
  return { res, get: () => ({ status, body: body ? JSON.parse(body) : null }) };
}

const subject = { id: 'persona-dana', name: 'Dana Okafor' };
const intervention = { id: 'three-step-setup', name: 'Three-step setup', description: 'First use asks three questions in place of twelve.' };

/** Posts a twin request to the route with a stub world, and answers what the route answered and what the engine was handed. */
async function postTwin(run: Record<string, unknown>, held: (id: string) => unknown = () => undefined) {
  const handed: Array<{ actor: { name: string; unit?: string }; maxTurns: number; seed: number; costPreset: string }> = [];
  const world = {
    scenario: t2d,
    intervene: async (options: (typeof handed)[number]) => {
      handed.push(options);
      return { metadata: { runId: 'twin-run' } };
    },
  } as unknown as WorldModel;
  const { res, get } = fakeRes();
  await handleSimulateIntervention({} as IncomingMessage, res, { subject, intervention, ...run }, {
    installCompiledScenario: () => {},
    getScenarioById: held,
    fetchSeedFromUrl: async () => ({ text: '', title: '', sourceUrl: '' }),
    defaultProvider: 'openai',
    defaultModel: 'gpt-6.1-terra',
    getDigitalTwinWorld: async () => world,
  } as unknown as QuickstartDeps);
  return { ...get(), handed };
}

test('the patient example as the card opens it posts what it always posted: no world, no leader, 2 turns', async () => {
  const request = twinRunRequest({ world: TWIN_DEFAULT_WORLD, decider: null, turns: TWIN_DEFAULT_TURNS });
  assert.deepEqual(request, { options: { maxTurns: 2, seed: 11, costPreset: 'economy' } });
  const answer = await postTwin(request);
  assert.equal(answer.status, 200);
  assert.equal(answer.handed[0].actor.name, DEFAULT_DECIDER);
  assert.equal(answer.handed[0].maxTurns, 2);
});

test('the route runs the turns and the decider the card posts, for every bundled world\'s own leaders', async () => {
  for (const scenario of withLeaders) {
    for (const decider of worldDeciders(scenario as never)) {
      const request = twinRunRequest({ world: TWIN_DEFAULT_WORLD, decider, turns: 3 });
      assert.deepEqual(request, { leader: decider, options: { maxTurns: 3, seed: 11, costPreset: 'economy' } });
      const answer = await postTwin(request);
      assert.equal(answer.status, 200, `${scenario.id}: ${decider.name}: ${JSON.stringify(answer.body)}`);
      assert.equal(answer.handed[0].actor.name, decider.name);
      assert.equal(answer.handed[0].maxTurns, 3);
      assert.equal(answer.handed[0].seed, 11);
      assert.equal(answer.handed[0].costPreset, 'economy');
    }
  }
});

test('the route reads the world the card names, and refuses one the server does not hold with its name', async () => {
  const request = twinRunRequest({ world: FIRST_WEEK, decider: null, turns: 3 });
  assert.deepEqual(request, { scenarioId: 'product-first-week', options: { maxTurns: 3, seed: 11, costPreset: 'economy' } });
  const asked: string[] = [];
  const answer = await postTwin(request, (id) => { asked.push(id); return undefined; });
  assert.deepEqual(asked, ['product-first-week']);
  assert.equal(answer.status, 404);
  assert.equal(answer.body.error, "Scenario 'product-first-week' not found.");
  assert.equal(answer.handed.length, 0);
});

test('the route takes the most turns the card offers and refuses one more', async () => {
  const most = await postTwin(twinRunRequest({ world: TWIN_DEFAULT_WORLD, decider: null, turns: TWIN_TURN_BOUNDS.max }));
  assert.equal(most.status, 200);
  assert.equal(most.handed[0].maxTurns, TWIN_TURN_BOUNDS.max);
  const over = await postTwin(twinRunRequest({ world: TWIN_DEFAULT_WORLD, decider: null, turns: TWIN_TURN_BOUNDS.max + 1 }));
  assert.equal(over.status, 400);
  assert.equal(over.handed.length, 0);
});

test('a subject or a change given no id takes one from its name, within what the route takes', () => {
  assert.equal(idFromName('  Maria Chen ', 'subject'), 'maria-chen');
  assert.equal(idFromName('12-week semaglutide + lifestyle protocol', 'change'), '12-week-semaglutide-lifestyle-protocol');
  assert.equal(idFromName('Åsa Öberg', 'subject'), 'åsa-öberg');
  assert.equal(idFromName('***', 'subject'), 'subject', 'a name with no letter or digit');
  const long = idFromName('a very long name '.repeat(20), 'subject');
  assert.ok(long.length <= 80 && !long.endsWith('-'), long);
});
