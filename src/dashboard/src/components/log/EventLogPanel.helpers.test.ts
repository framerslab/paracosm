/**
 * Pure-logic tests for EventLogPanel's filter helpers. Helpers file
 * stays DOM-free so it runs under node:test.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { SimEvent } from '../../hooks/useSSE';
import {
  emptyFilters,
  extractAvailableFacets,
  hasLogFilter,
  hrefWithLogFilters,
  parseFiltersFromUrl,
  rowOf,
  serializeFiltersToUrl,
  sheetFilterCount,
  shownPlaces,
  turnRangeOf,
  type LogFilters,
} from './EventLogPanel.helpers.js';

/** The events the log lists under a filter set, in its order. */
const applyLogFilters = (events: SimEvent[], filters: LogFilters): SimEvent[] =>
  shownPlaces(events, filters).map(place => events[place]);

const mk = (
  type: string,
  extras: Partial<SimEvent> & { data?: Record<string, unknown> } = {},
): SimEvent =>
  ({
    type,
    leader: extras.leader,
    turn: extras.turn,
    data: extras.data ?? {},
  }) as unknown as SimEvent;

const sample: SimEvent[] = [
  mk('turn_start', { leader: 'Aria', data: { turn: 1, title: 'Turn 1 founding' } }),
  mk('specialist_done', { leader: 'Aria', data: { turn: 1, department: 'medical', summary: 'food shortage risk' } }),
  mk('decision_made', { leader: 'Aria', data: { turn: 1, title: 'Evacuate zone' } }),
  mk('turn_start', { leader: 'Vik', data: { turn: 1, title: 'Turn 1 founding' } }),
  mk('specialist_done', { leader: 'Vik', data: { turn: 1, department: 'engineering', summary: 'power grid stable' } }),
  mk('turn_done', { leader: 'Aria', data: { turn: 3 } }),
  mk('turn_done', { leader: 'Vik', data: { turn: 6 } }),
  mk('outcome', { data: { turn: 2, name: 'radiation_dose_calculator', forgedTools: [{ name: 'food_buffer' }] } }),
];

// -- emptyFilters ---------------------------------------------------------

test('emptyFilters: canonical empty state matches all events', () => {
  const filters = emptyFilters();
  assert.deepEqual(applyLogFilters(sample, filters), sample);
});

// -- applyLogFilters: query ----------------------------------------------

test('applyLogFilters: query matches title substring', () => {
  const filters = { ...emptyFilters(), query: 'evacuate' };
  const out = applyLogFilters(sample, filters);
  assert.equal(out.length, 1);
  assert.equal(out[0].type, 'decision_made');
});

test('applyLogFilters: query matches summary substring (case-insensitive)', () => {
  const filters = { ...emptyFilters(), query: 'FOOD' };
  const out = applyLogFilters(sample, filters);
  assert.equal(out.length, 1);
  assert.equal(out[0].data?.department, 'medical');
});

test('applyLogFilters: query matches type substring', () => {
  const filters = { ...emptyFilters(), query: 'turn_start' };
  const out = applyLogFilters(sample, filters);
  assert.equal(out.length, 2);
  assert.ok(out.every((e) => e.type === 'turn_start'));
});

test('applyLogFilters: query matches tool name', () => {
  const filters = { ...emptyFilters(), query: 'radiation' };
  const out = applyLogFilters(sample, filters);
  assert.equal(out.length, 1);
  assert.equal(out[0].type, 'outcome');
});

test('applyLogFilters: empty query matches all', () => {
  const filters = { ...emptyFilters(), query: '' };
  assert.deepEqual(applyLogFilters(sample, filters), sample);
});

test('applyLogFilters: a search finds what a row says, not only the fields it came from', () => {
  const events: SimEvent[] = [
    mk('decision_made', { leader: 'Aria', data: { turn: 1, decision: 'Land at Valles Marineris rim.' } }),
    mk('outcome', { leader: 'Aria', data: { turn: 1, outcome: 'risky_success' } }),
    mk('specialist_done', { leader: 'Aria', data: { turn: 1, department: 'food-systems', reportSummary: 'Store a year of grain.' } }),
  ];
  const found = (query: string) => shownPlaces(events, { ...emptyFilters(), query });
  assert.deepEqual(found('valles marineris'), [0]);
  assert.deepEqual(found('it worked'), [1]);
  assert.deepEqual(found('Food systems: store'), [2]);
  // The engine's own words find it as well, and spaces typed at either end change nothing.
  assert.deepEqual(found('risky_success'), [1]);
  assert.deepEqual(found(' outcome '), [1]);
});

test('shownPlaces: a row keeps its event\'s own number under a filter', () => {
  assert.deepEqual(shownPlaces(sample, { ...emptyFilters(), types: new Set(['turn_done']) }), [5, 6]);
  assert.deepEqual(shownPlaces(sample, emptyFilters()), sample.map((_, place) => place));
});

test('rowOf: finds an event\'s row among the rows shown, and none for an event the filter leaves out', () => {
  const places = [0, 3, 5, 6, 40];
  assert.deepEqual(places.map(place => rowOf(places, place)), [0, 1, 2, 3, 4]);
  for (const absent of [-1, 1, 4, 41]) assert.equal(rowOf(places, absent), -1, String(absent));
  assert.equal(rowOf([], 0), -1);
});

// -- applyLogFilters: types ----------------------------------------------

test('applyLogFilters: empty type set means all pass', () => {
  const filters = { ...emptyFilters(), types: new Set<string>() };
  assert.deepEqual(applyLogFilters(sample, filters), sample);
});

test('applyLogFilters: non-empty type set restricts', () => {
  const filters = { ...emptyFilters(), types: new Set(['turn_start', 'turn_done']) };
  const out = applyLogFilters(sample, filters);
  assert.equal(out.length, 4);
  assert.ok(out.every((e) => e.type === 'turn_start' || e.type === 'turn_done'));
});

// -- applyLogFilters: leader ---------------------------------------------

test('applyLogFilters: null leader filter includes all events (with or without leader)', () => {
  const filters = { ...emptyFilters(), leader: null };
  assert.deepEqual(applyLogFilters(sample, filters), sample);
});

test('applyLogFilters: specific leader excludes other leaders + events without leader', () => {
  const filters = { ...emptyFilters(), leader: 'Aria' };
  const out = applyLogFilters(sample, filters);
  assert.equal(out.length, 4);
  assert.ok(out.every((e) => e.leader === 'Aria'));
});

// -- applyLogFilters: turn range -----------------------------------------

test('applyLogFilters: null turn range includes all events', () => {
  const filters = { ...emptyFilters(), turnRange: null };
  assert.deepEqual(applyLogFilters(sample, filters), sample);
});

test('applyLogFilters: turn range includes events inside + excludes outside', () => {
  const filters = { ...emptyFilters(), turnRange: [2, 5] as [number, number] };
  const out = applyLogFilters(sample, filters);
  // Only `outcome` (turn 2) and `turn_done` Aria (turn 3) qualify.
  assert.equal(out.length, 2);
  assert.ok(out.every((e) => {
    const t = e.data?.turn as number | undefined;
    return typeof t === 'number' && t >= 2 && t <= 5;
  }));
});

test('applyLogFilters: turn range excludes events without a data.turn when range is set', () => {
  const events: SimEvent[] = [
    mk('status', { data: {} }),
    mk('turn_start', { data: { turn: 1 } }),
  ];
  const filters = { ...emptyFilters(), turnRange: [1, 1] as [number, number] };
  const out = applyLogFilters(events, filters);
  assert.equal(out.length, 1);
  assert.equal(out[0].type, 'turn_start');
});

// -- applyLogFilters: tool hash ------------------------------------------

test('applyLogFilters: tool hash substring match on data.name', () => {
  const filters = { ...emptyFilters(), toolHash: 'radiation' };
  const out = applyLogFilters(sample, filters);
  assert.equal(out.length, 1);
});

test('applyLogFilters: tool hash substring match on forgedTools entries', () => {
  const filters = { ...emptyFilters(), toolHash: 'food_buffer' };
  const out = applyLogFilters(sample, filters);
  assert.equal(out.length, 1);
  assert.equal(out[0].type, 'outcome');
});

// -- applyLogFilters: a tool by its whole name ----------------------------

/** A forge and a report of a tool, beside a forge and a report of a tool whose name holds the first one's. */
const twoNames: SimEvent[] = [
  mk('forge_attempt', { leader: 'Aria', data: { turn: 2, name: 'habitat_pressure_check' } }),
  mk('forge_attempt', { leader: 'Aria', data: { turn: 2, name: 'habitat_pressure_check_backup' } }),
  mk('specialist_done', { leader: 'Aria', data: { turn: 2, forgedTools: [{ name: 'habitat_pressure_check' }] } }),
  mk('specialist_done', { leader: 'Aria', data: { turn: 2, forgedTools: [{ name: 'habitat_pressure_check_backup' }] } }),
];

test('applyLogFilters: a whole tool name keeps that tool\'s rows alone', () => {
  const out = applyLogFilters(twoNames, { ...emptyFilters(), toolHash: 'habitat_pressure_check', toolExact: true });
  assert.deepEqual(out, [twoNames[0], twoNames[2]]);
});

test('applyLogFilters: a whole tool name keeps a forge and a report whose name has spaces at its ends, as the toolbox reads that name', () => {
  const spaced: SimEvent[] = [
    mk('forge_attempt', { leader: 'Aria', data: { turn: 1, name: ' habitat_pressure_check ' } }),
    mk('specialist_done', { leader: 'Aria', data: { turn: 1, forgedTools: [{ name: 'habitat_pressure_check ' }] } }),
    mk('forge_attempt', { leader: 'Aria', data: { turn: 1, name: ' habitat_pressure_check_backup' } }),
  ];
  const out = applyLogFilters(spaced, { ...emptyFilters(), toolHash: 'habitat_pressure_check', toolExact: true });
  assert.deepEqual(out, [spaced[0], spaced[1]]);
});

test('applyLogFilters: the same name as a part keeps every tool whose name holds it', () => {
  const out = applyLogFilters(twoNames, { ...emptyFilters(), toolHash: 'habitat_pressure_check', toolExact: false });
  assert.deepEqual(out, twoNames);
});

test('parseFiltersFromUrl: logExact=1 beside log= names the tool by its whole name', () => {
  const f = parseFiltersFromUrl('', '#log=habitat_pressure_check&logExact=1');
  assert.equal(f.toolHash, 'habitat_pressure_check');
  assert.equal(f.toolExact, true);
});

test('parseFiltersFromUrl: a #log= typed by hand is a part of a name', () => {
  const f = parseFiltersFromUrl('', '#log=habitat');
  assert.equal(f.toolHash, 'habitat');
  assert.equal(f.toolExact, false);
});

// -- applyLogFilters: combined -------------------------------------------

test('applyLogFilters: combined filters AND together', () => {
  const filters = {
    ...emptyFilters(),
    types: new Set(['specialist_done']),
    leader: 'Aria',
  };
  const out = applyLogFilters(sample, filters);
  assert.equal(out.length, 1);
  assert.equal(out[0].data?.department, 'medical');
});

// -- extractAvailableFacets ----------------------------------------------

test('extractAvailableFacets: empty events -> empty facets + maxTurn 0', () => {
  const f = extractAvailableFacets([]);
  assert.deepEqual(f.types, []);
  assert.deepEqual(f.actors, []);
  assert.equal(f.maxTurn, 0);
});

test('extractAvailableFacets: collects unique types + actors + max turn', () => {
  const f = extractAvailableFacets(sample);
  assert.deepEqual(f.types.sort(), ['decision_made', 'outcome', 'specialist_done', 'turn_done', 'turn_start']);
  assert.deepEqual(f.actors, ['Aria', 'Vik']);
  assert.equal(f.maxTurn, 6);
  assert.deepEqual(Object.fromEntries(f.counts), { turn_start: 2, specialist_done: 2, decision_made: 1, turn_done: 2, outcome: 1 });
});

// -- the turns typed ------------------------------------------------------

test('turnRangeOf: two typed turns filter in either order, and every turn of the run filters nothing', () => {
  assert.deepEqual(turnRangeOf(2, 4, 6), [2, 4]);
  assert.deepEqual(turnRangeOf(4, 2, 6), [2, 4]);
  assert.deepEqual(turnRangeOf(1, 6, 6), [1, 6]);
  assert.equal(turnRangeOf(0, 6, 6), null);
  assert.equal(turnRangeOf(0, 12, 6), null);
});

test('hasLogFilter and sheetFilterCount: what counts as set, and what a phone\'s Filters key counts', () => {
  assert.equal(hasLogFilter(emptyFilters()), false);
  // Spaces alone in Find match every event, so nothing is set.
  assert.equal(hasLogFilter({ ...emptyFilters(), query: '  ' }), false);
  const set: Array<[Partial<LogFilters>, number]> = [
    [{ query: 'food' }, 0],
    [{ toolHash: 'radiation' }, 0],
    [{ types: new Set(['outcome']) }, 1],
    [{ leader: 'Aria', turnRange: [2, 4] }, 2],
  ];
  for (const [patch, sheet] of set) {
    const filters = { ...emptyFilters(), ...patch };
    assert.equal(hasLogFilter(filters), true, JSON.stringify(patch));
    assert.equal(sheetFilterCount(filters), sheet, JSON.stringify(patch));
  }
});

// -- URL round-trip -------------------------------------------------------

test('parseFiltersFromUrl: empty search + hash -> empty filters', () => {
  const f = parseFiltersFromUrl('', '');
  assert.deepEqual(f, emptyFilters());
});

test('parseFiltersFromUrl: populated params -> matching filters', () => {
  const f = parseFiltersFromUrl(
    '?logQuery=food&logTypes=turn_start,specialist_done&logLeader=Aria%20Chen&logTurnMin=2&logTurnMax=5',
    '',
  );
  assert.equal(f.query, 'food');
  assert.deepEqual([...f.types].sort(), ['specialist_done', 'turn_start']);
  assert.equal(f.leader, 'Aria Chen');
  assert.deepEqual(f.turnRange, [2, 5]);
});

test('parseFiltersFromUrl: legacy #log hash is picked up as toolHash', () => {
  const f = parseFiltersFromUrl('', '#log=radiation_calc');
  assert.equal(f.toolHash, 'radiation_calc');
});

test('serializeFiltersToUrl: empty filters -> empty string', () => {
  assert.equal(serializeFiltersToUrl(emptyFilters()), '');
});

test('serializeFiltersToUrl: round-trips via parse', () => {
  const original: LogFilters = {
    query: 'food',
    types: new Set(['turn_start', 'specialist_done']),
    leader: 'Aria Chen',
    turnRange: [2, 5],
    toolHash: '',
    toolExact: false,
  };
  const qs = serializeFiltersToUrl(original);
  const reparsed = parseFiltersFromUrl(qs, '');
  assert.equal(reparsed.query, original.query);
  assert.deepEqual([...reparsed.types].sort(), [...original.types].sort());
  assert.equal(reparsed.leader, original.leader);
  assert.deepEqual(reparsed.turnRange, original.turnRange);
});

test('serializeFiltersToUrl: URL-encodes spaces + unicode', () => {
  const filters: LogFilters = {
    ...emptyFilters(),
    leader: 'Aria Chen',
    query: 'food & water',
  };
  const qs = serializeFiltersToUrl(filters);
  assert.ok(qs.includes('Aria%20Chen') || qs.includes('Aria+Chen'));
  const reparsed = parseFiltersFromUrl(qs, '');
  assert.equal(reparsed.leader, 'Aria Chen');
  assert.equal(reparsed.query, 'food & water');
});

test('hrefWithLogFilters: replaces the log parameters and keeps the replay, tab, sub view and hash', () => {
  const href = 'https://example.test/sim?replay=abc&tab=settings&logQuery=old&logLeader=Aria&sub=log#log=mars_landing_site_score';
  const filters: LogFilters = { ...emptyFilters(), query: 'forge_attempt' };
  const next = new URL(hrefWithLogFilters(href, filters, false), 'https://example.test');
  assert.equal(next.pathname, '/sim');
  assert.equal(next.searchParams.get('replay'), 'abc');
  assert.equal(next.searchParams.get('tab'), 'settings');
  assert.equal(next.searchParams.get('sub'), 'log');
  assert.equal(next.searchParams.get('logQuery'), 'forge_attempt');
  assert.equal(next.searchParams.has('logLeader'), false);
  assert.equal(next.hash, '#log=mars_landing_site_score');
});

test('hrefWithLogFilters: empty filters and a cleared tool chip leave only the other parameters', () => {
  const href = 'https://example.test/sim?replay=abc&tab=settings&sub=log&logTypes=decision_made#log=mars_landing_site_score';
  assert.equal(hrefWithLogFilters(href, emptyFilters(), true), '/sim?replay=abc&tab=settings&sub=log');
});
