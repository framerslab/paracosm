/**
 * The public count route's contract for the dashboard's numeric run events:
 * checkedRunEvent accepts one run's metrics and refuses anything that could
 * inflate the counted runs, durations, cost or tokens.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RUN_EVENT_LIMITS, FIRST_SCREEN_EVENT_FIELDS, checkedFirstScreenEvent, checkedRunEvent, countedPageOf, turnBucket, watchedBucket } from '../../src/analytics/first-screen-events.js';
import { FORGE_EVENT_FIELDS } from '../../src/dashboard/src/analytics/forgeEvents';

test('a run event with one count and a duration is accepted and copied', () => {
  const fields = { count: 1, duration_ms: 1_200 };
  const checked = checkedRunEvent('simulation_finished', fields);
  assert.deepEqual(checked, { name: 'simulation_finished', fields: { count: 1, duration_ms: 1_200 }, record: true, count: true });
  assert.notEqual(checked?.fields, fields);
  fields.duration_ms = 9;
  assert.equal(checked?.fields.duration_ms, 1_200);
  assert.equal(countedPageOf('simulation_finished'), '/sim');
});

test('cost may be a fraction and tokens a whole number', () => {
  assert.deepEqual(
    checkedRunEvent('simulation_finished', { count: 1, duration_ms: 0, cost_usd: 0.0425, tokens: 18_204 })?.fields,
    { count: 1, duration_ms: 0, cost_usd: 0.0425, tokens: 18_204 },
  );
});

test('the time from a run key’s press to its first turn on Watch is a run event of the dashboard', () => {
  assert.deepEqual(checkedRunEvent('first_turn_seen', { count: 1, duration_ms: 3_400 })?.fields, { count: 1, duration_ms: 3_400 });
  assert.equal(countedPageOf('first_turn_seen'), '/sim');
  assert.deepEqual(checkedFirstScreenEvent('saved_run_shown_instead', { reason: 'no_free_run' })?.fields, { reason: 'no_free_run' });
  assert.equal(checkedFirstScreenEvent('saved_run_shown_instead', { reason: 'compile_failed' }), null);
  // Past the demo's ceiling on the day's free runs, the two events name that limit and not the address's.
  assert.deepEqual(checkedFirstScreenEvent('saved_run_shown_instead', { reason: 'demo_limit' })?.fields, { reason: 'demo_limit' });
  assert.deepEqual(checkedFirstScreenEvent('run_failed', { reason: 'demo_limit' })?.fields, { reason: 'demo_limit' });
});

test('a run playing on Watch says how it started, each turn it reached with the time watched, and the verdict, in fixed values', () => {
  assert.deepEqual(checkedFirstScreenEvent('replay_played', { source: 'library', speed: '1' }), {
    name: 'replay_played', fields: { source: 'library', speed: '1' }, record: true, count: false, measure: true,
  });
  for (const source of ['link', 'home', 'key', 'again']) assert.ok(checkedFirstScreenEvent('replay_played', { source, speed: '4' }), source);
  assert.equal(checkedFirstScreenEvent('replay_played', { source: 'library', speed: '3' }), null);
  assert.equal(checkedFirstScreenEvent('replay_played', { source: 'https://example.com', speed: '1' }), null);
  assert.deepEqual(checkedFirstScreenEvent('turn_reached', { turn: '2', seconds: '0_15' })?.fields, { turn: '2', seconds: '0_15' });
  assert.equal(checkedFirstScreenEvent('turn_reached', { turn: '2', seconds: '7' }), null);
  assert.equal(checkedFirstScreenEvent('turn_reached', { turn: '2' }), null);
  assert.deepEqual(checkedFirstScreenEvent('verdict_seen', {}), { name: 'verdict_seen', fields: {}, record: true, count: false, measure: true });
  assert.equal(checkedFirstScreenEvent('verdict_seen', { turn: '6' }), null);
  assert.equal(countedPageOf('turn_reached'), '/sim');
});

test('a pick and its answer at the verdict are measured in fixed values, and neither counted, recorded nor named', () => {
  for (const pick of ['left', 'right', 'cleared']) {
    assert.deepEqual(checkedFirstScreenEvent('qs_pick', { pick }), { name: 'qs_pick', fields: { pick }, record: false, count: false, measure: true });
  }
  for (const matched of ['true', 'false']) {
    assert.deepEqual(checkedFirstScreenEvent('watch_pick_shown', { matched }), { name: 'watch_pick_shown', fields: { matched }, record: false, count: false, measure: true });
  }
  // A leader's name, a value off the list and a field of its own never leave the page.
  assert.equal(checkedFirstScreenEvent('qs_pick', { pick: 'Aria Chen' }), null);
  assert.equal(checkedFirstScreenEvent('qs_pick', { pick: 'left', leader: 'Aria Chen' }), null);
  assert.equal(checkedFirstScreenEvent('watch_pick_shown', { matched: 'tie' }), null);
  assert.equal(checkedFirstScreenEvent('watch_pick_shown', { matched: 'true', winner: 'Aria Chen' }), null);
  // Start says whether a pick stood when it was pressed.
  for (const picked of ['yes', 'no']) assert.ok(checkedFirstScreenEvent('qs_start', { picked, key: 'host', size: '2' }), picked);
});

test('turn numbers and seconds watched fall in turn_reached\'s ranges', () => {
  assert.deepEqual([1, 6, 7, 12, 13, 100].map(turnBucket), ['1', '6', '7_12', '7_12', '13_plus', '13_plus']);
  assert.deepEqual([0, 1.5, -1].map(turnBucket), [null, null, null]);
  assert.deepEqual([0, 14.9, 15, 59, 60, 179, 180, 4000].map(watchedBucket), ['0_15', '0_15', '15_60', '15_60', '60_180', '60_180', '180_plus', '180_plus']);
  assert.deepEqual([-1, Number.NaN, Infinity].map(watchedBucket), [null, null, null]);
});

test('only the listed run events are accepted', () => {
  const fields = { count: 1, duration_ms: 10 };
  assert.equal(checkedRunEvent('simulation_deleted', fields), null);
  assert.equal(checkedRunEvent('qs_view', fields), null);
  assert.equal(checkedRunEvent(42, fields), null);
  assert.equal(checkedRunEvent(undefined, fields), null);
});

test('fields must be a plain object', () => {
  assert.equal(checkedRunEvent('simulation_started', null), null);
  assert.equal(checkedRunEvent('simulation_started', [1, 10]), null);
  assert.equal(checkedRunEvent('simulation_started', 'count=1'), null);
});

test('an unlisted, symbol or accessor key refuses the whole event', () => {
  assert.equal(checkedRunEvent('simulation_started', { count: 1, duration_ms: 10, user: 7 }), null);
  assert.equal(checkedRunEvent('simulation_started', { count: 1, duration_ms: 10, [Symbol('x')]: 1 }), null);
  const withGetter = { count: 1 };
  Object.defineProperty(withGetter, 'duration_ms', { get: () => 10, enumerable: true });
  assert.equal(checkedRunEvent('simulation_started', withGetter), null);
});

test('count must be exactly 1 and duration_ms must be present', () => {
  assert.equal(checkedRunEvent('simulation_started', { count: 0, duration_ms: 10 }), null);
  assert.equal(checkedRunEvent('simulation_started', { count: 2, duration_ms: 10 }), null);
  assert.equal(checkedRunEvent('simulation_started', { duration_ms: 10 }), null);
  assert.equal(checkedRunEvent('simulation_started', { count: 1 }), null);
});

test('negative, non-finite, non-numeric and fractional counts are refused', () => {
  for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY, '10', 1.5]) {
    assert.equal(checkedRunEvent('simulation_finished', { count: 1, duration_ms: bad }), null, `duration_ms ${String(bad)}`);
    assert.equal(checkedRunEvent('simulation_finished', { count: 1, duration_ms: 10, tokens: bad }), null, `tokens ${String(bad)}`);
  }
  assert.equal(checkedRunEvent('simulation_finished', { count: 1, duration_ms: 10, cost_usd: -0.01 }), null);
  assert.equal(checkedRunEvent('simulation_finished', { count: 1, duration_ms: 10, cost_usd: Number.NaN }), null);
});

test('each metric is accepted up to its limit and refused past it', () => {
  const ok = (extra: Record<string, number>) => checkedRunEvent('simulation_finished', { count: 1, duration_ms: 10, ...extra });
  assert.notEqual(ok({ duration_ms: RUN_EVENT_LIMITS.duration_ms }), null);
  assert.equal(ok({ duration_ms: RUN_EVENT_LIMITS.duration_ms + 1 }), null);
  assert.notEqual(ok({ cost_usd: RUN_EVENT_LIMITS.cost_usd }), null);
  assert.equal(ok({ cost_usd: RUN_EVENT_LIMITS.cost_usd + 0.01 }), null);
  assert.notEqual(ok({ tokens: RUN_EVENT_LIMITS.tokens }), null);
  assert.equal(ok({ tokens: RUN_EVENT_LIMITS.tokens + 1 }), null);
});

test('the digital twin API page sends the landing page\'s demo-open and copy as its own, counted under its address', () => {
  assert.ok(checkedFirstScreenEvent('lp_demo_open', { from: 'twin_page', state: 'unknown' }), 'twin_page is a from value of the contract');
  assert.ok(checkedFirstScreenEvent('lp_demo_open', { from: 'twin_page_closing', state: 'unknown' }), 'twin_page_closing, the closing line\'s link, is a from value of the contract');
  assert.equal(countedPageOf('lp_demo_open', '/digital-twin'), '/digital-twin');
  assert.equal(countedPageOf('lp_copy', '/digital-twin'), '/digital-twin');
  // Every other landing event, and a landing event from any other page, counts as the landing page's.
  assert.equal(countedPageOf('lp_demo_open', '/'), '/');
  assert.equal(countedPageOf('lp_demo_open', '/about'), '/');
  assert.equal(countedPageOf('lp_replay', '/digital-twin'), '/');
  assert.equal(countedPageOf('lp_demo_open'), '/');
  assert.equal(countedPageOf('qs_view', '/digital-twin'), '/sim');
});

test("a leader's card opening names its surface and its leader's trait model alone, and counts on the page it was opened on", () => {
  assert.deepEqual(checkedFirstScreenEvent('leader_card_open', { surface: 'home', trait_model: 'hexaco' }), {
    name: 'leader_card_open', fields: { surface: 'home', trait_model: 'hexaco' }, record: false, count: true, measure: true,
  });
  for (const trait_model of ['ai_agent', 'other', 'none']) assert.ok(checkedFirstScreenEvent('leader_card_open', { surface: 'watch', trait_model }), trait_model);
  // A leader's name, a trait model's own id, a surface off the list or a missing field: none is taken.
  assert.equal(checkedFirstScreenEvent('leader_card_open', { surface: 'home', trait_model: 'ai-agent' }), null);
  assert.equal(checkedFirstScreenEvent('leader_card_open', { surface: 'reports', trait_model: 'hexaco' }), null);
  assert.equal(checkedFirstScreenEvent('leader_card_open', { surface: 'home', trait_model: 'hexaco', leader: 'Aria Chen' }), null);
  assert.equal(checkedFirstScreenEvent('leader_card_open', { surface: 'home' }), null);
  // The home page sends it as the landing page's, and Watch as the dashboard's.
  assert.equal(countedPageOf('leader_card_open', '/'), '/');
  assert.equal(countedPageOf('leader_card_open', '/sim'), '/sim');
  assert.equal(countedPageOf('leader_card_open'), '/sim');
  assert.equal(countedPageOf('leader_card_open', '/about'), '/sim');
});

test("Chat's five events take their fixed values alone, are counted and measured, and are never named to a recording", () => {
  const accepted: Array<[string, Record<string, string>]> = [
    ['chat_open', { from: 'address' }],
    ['chat_person_choose', { from: 'reports' }],
    ['chat_message_send', { how: 'question', turn: 'first' }],
    ['chat_answer', { result: 'limit_visitor' }],
    ['chat_source_follow', { where: 'spine' }],
  ];
  for (const [name, fields] of accepted) {
    assert.deepEqual(checkedFirstScreenEvent(name, fields), { name, fields, record: false, count: true, measure: true }, name);
    assert.equal(countedPageOf(name as Parameters<typeof countedPageOf>[0]), '/sim');
  }
  // Chat shows as its tab, by its address or a link, or beside the run on Watch and Visualization.
  for (const from of ['tab', 'link', 'beside']) assert.ok(checkedFirstScreenEvent('chat_open', { from }), from);
  // A value off its list, a person's name or id, a typed word, a missing or an extra field: none is taken.
  assert.equal(checkedFirstScreenEvent('chat_person_choose', { from: 'Erik Lindqvist' }), null);
  assert.equal(checkedFirstScreenEvent('chat_person_choose', { from: 'list', agent: 'col-erik-lindqvist' }), null);
  assert.equal(checkedFirstScreenEvent('chat_message_send', { how: 'typed' }), null);
  assert.equal(checkedFirstScreenEvent('chat_message_send', { how: 'typed', turn: 'first', message: 'What happened?' }), null);
  assert.equal(checkedFirstScreenEvent('chat_answer', { result: 'ok' }), null);
  assert.equal(checkedFirstScreenEvent('chat_source_follow', { where: 'turn 2' }), null);
  assert.equal(checkedFirstScreenEvent('chat_open', {}), null);
});

/** A regular expression literal the consent script names, read from its source. */
function consentPattern(name: string): RegExp {
  const source = readFileSync(new URL('../../assets/consent/consent.js', import.meta.url), 'utf8');
  const found = new RegExp(`var ${name} = /(.+)/;`).exec(source);
  assert.ok(found, `assets/consent/consent.js names ${name}`);
  return new RegExp(found[1]);
}

test('PostHog keeps every listed field the dashboard sends, and no free-form text', () => {
  const key = consentPattern('FIXED_KEY');
  const value = consentPattern('FIXED_VALUE');
  const lists = [...Object.entries(FIRST_SCREEN_EVENT_FIELDS), ...Object.entries(FORGE_EVENT_FIELDS)];
  assert.ok(lists.length > 60);
  for (const [name, fields] of lists) {
    for (const [field, values] of Object.entries(fields)) {
      assert.match(field, key, `${name}.${field}`);
      for (const allowed of values) assert.match(allowed, value, `${name}.${field} = ${allowed}`);
    }
  }
  for (const typed of [
    'What happened on turn 2?', 'Erik Lindqvist', 'Mars colony brief', 'https://paracosm.agentos.sh/sim?replay=run-1',
    '/sim?tab=sim&replay=run-1', 'run:abc', 'a'.repeat(33), '', '_hidden',
  ]) assert.doesNotMatch(typed, value, typed);
  for (const typed of ['$current_url', 'Name', 'seed text', 'a'.repeat(33)]) assert.doesNotMatch(typed, key, typed);
});
