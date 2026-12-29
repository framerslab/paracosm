/**
 * What the Event Log says of each event, on the example run the hosted demo
 * plays (tests-e2e/fixtures/example-run.jsonl.gz, 221 events of 15 kinds) and
 * on the events that run holds none of.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { SimEvent } from '../../hooks/useSSE';
import { SPOKEN_EACH, countWords, eventTurn, eventWords, holdsModelWords, kindsWords, newEventsSaid } from './eventLogWords.js';

/** The example run's events as the page holds them: its `sim` frames, and its `status` frames as events with no leader. */
const example: SimEvent[] = gunzipSync(readFileSync(new URL('../../../../../tests-e2e/fixtures/example-run.jsonl.gz', import.meta.url)))
  .toString('utf8').trim().split('\n')
  .map(line => JSON.parse(line) as [string, Record<string, unknown>])
  .flatMap(([frame, data]) => (frame === 'sim' ? [data as unknown as SimEvent]
    : frame === 'status' ? [{ type: 'status', leader: '', data } as SimEvent] : []));

const event = (type: string, data: Record<string, unknown> = {}, leader = 'Aria Chen'): SimEvent => ({ type, leader, data }) as unknown as SimEvent;
const said = (one: SimEvent): string => { const { lead, text } = eventWords(one); return lead + text; };

test('every event of the example run says what happened in words, with no id of the engine\'s in them', () => {
  assert.equal(example.length, 221);
  for (const [place, one] of example.entries()) {
    const words = said(one);
    assert.ok(words.length > 3, `event ${place} (${one.type}) says nothing`);
    // A tool's name is its own; nothing else is written with underscores.
    const own = one.type === 'forge_attempt' ? words.replace(String(one.data?.name), '') : words;
    assert.doesNotMatch(own, /_|\bundefined\b|\bnull\b|\bNaN\b|\[object/, `event ${place} (${one.type}): ${words}`);
  }
});

test('the example run\'s kinds each read as the row does', () => {
  const rows: Array<[number, string]> = [
    [0, 'The run is starting: 6 turns.'],
    [1, 'Aria Chen and Dietrich Voss start.'],
    [2, 'Medical: Chief Medical Officer named.'],
    [5, 'Landfall'],
    [6, 'Landfall'],
    [7, 'Medical: report started.'],
    [17, 'Engineering forged mars_landing_site_score. The judge approved it.'],
    [20, 'Engineering: Arcadia Planitia is the correct bootstrap landing choice. It scores 73 with a g…'],
    [23, 'Aria Chen is deciding.'],
    [24, 'Land at Valles Marineris rim and force the colony onto the high-upside frontier position.'],
    [25, 'Risky choice, it worked.'],
    [26, 'Trait scores of 3 people and the leader.'],
    [29, '30 people reacted.'],
    [30, '4 posts on the bulletin.'],
    [31, 'The turn is over: population 30, morale 99%.'],
    [32, 'Snapshot: population 30, morale 99%.'],
    [33, 'The director is writing the turn’s event.'],
    [35, 'Cautious choice, it worked.'],
    [37, 'Perchlorate in the Water Loop: Quiet Poison, Slow Fallout'],
  ];
  for (const [place, words] of rows) assert.equal(said(example[place]), words, `event ${place} (${example[place].type})`);
});

test('the events the example run holds none of read in words too', () => {
  const rows: Array<[SimEvent, string]> = [
    [event('status', { phase: 'parallel', actors: Array.from({ length: 300 }, (_, i) => ({ name: `Leader ${i + 1}` })) }, ''), '300 leaders start.'],
    [event('status', { phase: 'fork-running', leader: { name: 'Aria Chen' }, atTurn: 3 }, ''), 'A fork from turn 3, led by Aria Chen.'],
    [event('status', { phase: 'turn-opening', leader: 'Aria Chen', opening: { turn: 1, title: 'Landfall', aiWrittenFields: [] } }, ''), 'Aria Chen opens the first turn: Landfall'],
    [event('status', { phase: 'turn-opening', leader: 'Aria Chen', opening: null }, ''), 'Aria Chen’s first turn was taken back.'],
    [event('forge_attempt', { department: 'food-systems', name: 'grain_score', approved: false }), 'Food systems forged grain_score. It did not pass.'],
    [event('forge_attempt', { department: 'medical', name: 'dose', approved: false, forgeOutcome: 'rejected', stage: 'judge_rejected', trace: null }), 'Medical forged dose. The judge rejected it.'],
    [event('forge_attempt', { department: 'medical', name: 'dose', approved: false, forgeOutcome: 'refused', stage: 'host_refused' }), 'Medical forged dose. It was refused.'],
    [event('forge_attempt', { department: 'medical', name: 'dose', approved: false, forgeOutcome: 'failed', stage: 'thrown' }), 'Medical forged dose. It failed.'],
    [event('forge_attempt', { department: 'medical', name: 'dose', approved: false, trace: { outcome: 'rejected', stage: 'judge_rejected', judgeDetail: { judgeError: 'llm_call_failed' } } }), 'Medical forged dose. The judge gave no verdict.'],
    [event('specialist_done', { department: 'medical', summary: 'medical report: Rest the crew.', reportSummary: 'Rest the crew. Then check them again.' }), 'Medical: Rest the crew. Then check them again.'],
    [event('outcome', { outcome: 'no_change' }), 'no change'],
    [event('turn_done', { error: 'The director timed out.' }), 'The turn ended with an error: The director timed out.'],
    [event('provider_error', { message: 'Incorrect API key provided.' }), 'The model provider returned an error: Incorrect API key provided.'],
    [event('validation_fallback', { schemaName: 'DepartmentReport', salvaged: true }), 'DepartmentReport: kept without the parts that did not fit its form.'],
    [event('validation_fallback', { schemaName: 'DepartmentReport' }), 'DepartmentReport: the reply did not fit its form, so an empty one stands in.'],
    [event('sim_aborted', { reason: 'client_disconnected' }), 'The run stopped: client disconnected.'],
    [event('sim_saved', { status: 'saved' }, ''), 'The run was saved.'],
    [event('sim_saved', { status: 'skipped', reason: 'below_min_turns' }, ''), 'The run was not saved: below min turns.'],
    [event('sim_saved', { status: 'failed', error: 'disk full' }, ''), 'The run could not be saved: disk full.'],
    [event('a_new_kind', { summary: 'Something new.' }), 'Something new.'],
    [event('a_new_kind'), 'a new kind.'],
  ];
  for (const [one, words] of rows) assert.equal(said(one), words, one.type);
});

test('a model\'s own words are told apart from Paracosm\'s, in the row and in the open data', () => {
  const authored = (one: SimEvent) => [eventWords(one).authored, holdsModelWords(one)];
  // A saved run with no list of model-written fields: a decision and a report are the model's, a title is not claimed.
  assert.deepEqual(authored(example[24]), [true, true]);
  assert.deepEqual(authored(example[20]), [true, true]);
  assert.deepEqual(authored(example[37]), [false, false]);
  // Rows in Paracosm's words over data that quotes a model: a tool's description, what people said and posted.
  assert.deepEqual([17, 29, 30].map(place => authored(example[place])), [[false, true], [false, true], [false, true]]);
  assert.deepEqual(authored(example[25]), [false, false]);
  // A record that lists its fields answers from the list.
  assert.deepEqual(authored(event('turn_start', { title: 'Dust Season', aiWrittenFields: ['title'] })), [true, true]);
  assert.deepEqual(authored(event('decision_made', { decision: 'Wait.', aiWrittenFields: [] })), [false, false]);
  // The runner's own words for a call that failed are not a model's.
  assert.deepEqual(authored(event('specialist_done', { department: 'medical', summary: 'Medical report unavailable this turn.' })), [false, false]);
});

test('the turn an event belongs to, and none for an event outside the turns', () => {
  assert.equal(eventTurn(example[24]), '1');
  assert.equal(eventTurn(example[0]), '');
  assert.equal(eventTurn(event('promotion', { turn: 0 })), '0');
});

test('the counts read in words, singular for one, with a comma at a thousand', () => {
  assert.equal(countWords(221, 221, false), '221 events');
  assert.equal(countWords(12, 221, true), '12 of 221 events');
  assert.equal(countWords(1, 1, false), '1 event');
  assert.equal(countWords(33_150, 33_150, false), '33,150 events');
  assert.equal(kindsWords(15, 0), 'All 15 kinds');
  assert.equal(kindsWords(1, 0), 'All kinds');
  assert.equal(kindsWords(15, 3), '3 kinds');
  assert.equal(kindsWords(15, 1), '1 kind');
});

test('a screen reader hears each new event up to ten a second, and past that how many came', () => {
  assert.equal(newEventsSaid(example.slice(24, 26)),
    'Turn 1, Aria Chen: Land at Valles Marineris rim and force the colony onto the high-upside frontier position. Turn 1, Aria Chen: Risky choice, it worked.');
  assert.equal(newEventsSaid(example.slice(0, 1)), 'The run is starting: 6 turns.');
  assert.doesNotMatch(newEventsSaid(example.slice(0, SPOKEN_EACH)), /new events/);
  assert.equal(newEventsSaid(example.slice(0, SPOKEN_EACH + 1)), '11 new events');
});
