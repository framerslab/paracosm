/**
 * The Chat tab's reading of what an answer drew on, and the words it says
 * about it (docs/design/chat-redesign-2026-12-06, FEATURES.md feature 7).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FROM_COLONY_RECORD, answeredBy, copyHead, copyText, drewOn, eventsOf, givenLine, moreGiven, ownWordsAt, readSources, recordsGiven,
  type AnswerSource,
} from './answerEvents.js';
import type { ChatPerson } from './chatRun.js';

const erik = { id: 'col-erik-lindqvist', name: 'Erik Lindqvist' } as ChatPerson;
const source = (id: string, turn: number, kind: string, named: boolean): AnswerSource =>
  ({ id, turn, year: 2027 + turn * 8, kind, title: `Event ${turn}`, words: `Words of ${id}`, named });

test('sources are read from an answer, and an answer of an older server carries none', () => {
  assert.equal(readSources(undefined), null);
  assert.deepEqual(readSources([]), []);
  const read = readSources([
    { id: 't2-crisis-1', turn: 2, year: 2043, kind: 'crisis', title: 'Perchlorate', words: 'A slow poison.', named: true },
    { id: 't2-decision-1', turn: 2 },
    { turn: 3 },
    null,
  ])!;
  assert.deepEqual(read.map(entry => [entry.id, entry.named, entry.year, entry.words]), [
    ['t2-crisis-1', true, 2043, 'A slow poison.'],
    ['t2-decision-1', false, 0, ''],
  ]);
});

test('the records an answer named are grouped into the turns they belong to', () => {
  const events = eventsOf([source('t5-reaction-1', 5, 'reaction', true), source('t2-crisis-1', 2, 'crisis', true), source('t2-decision-1', 2, 'decision', true)]);
  assert.deepEqual(events.map(event => [event.turn, event.records.map(record => record.id)]), [
    [2, ['t2-crisis-1', 't2-decision-1']],
    [5, ['t5-reaction-1']],
  ]);
});

test("a turn's own words are the words of the reaction the answer named, not the person's first quote of that turn", () => {
  // Two reactions of Erik at turn 3; the answer named the second.
  const [turn3] = eventsOf([source('t3-reaction-2', 3, 'reaction', true), source('t3-crisis-1', 3, 'crisis', true)]);
  assert.deepEqual(ownWordsAt(turn3, 'Words of t3-reaction-1'), ['Words of t3-reaction-2']);
  // A record that came without its words takes the quote at that turn; a turn with no reaction has none.
  const [bare] = eventsOf([{ ...source('t4-reaction-1', 4, 'reaction', true), words: '' }]);
  assert.deepEqual(ownWordsAt(bare, 'The quote at turn 4.'), ['The quote at turn 4.']);
  assert.deepEqual(ownWordsAt(bare), []);
  const [crisisOnly] = eventsOf([source('t2-crisis-1', 2, 'crisis', true)]);
  assert.deepEqual(ownWordsAt(crisisOnly, 'Unused.'), []);
});

test('the words under an answer', () => {
  assert.equal(drewOn(2), 'Drew on 2 events');
  assert.equal(drewOn(1), 'Drew on 1 event');
  assert.equal(drewOn(0), 'Drew on no event of this run');
  assert.equal(recordsGiven(5), '5 records it was given');
  assert.equal(recordsGiven(1), '1 record it was given');
  assert.equal(moreGiven(3), '3 more it was given');
  assert.equal(moreGiven(1), '1 more it was given');
  assert.equal(givenLine(erik, 5, 2), "The model was given 5 of Erik's records for this question and named 2 of them. Open a turn on Watch to check the answer against it.");
  assert.equal(givenLine(erik, 5, 0), "The model was given 5 of Erik's records for this question and named none of them.");
  assert.equal(answeredBy('gpt-4o-mini', 2.1, 1204), 'Answered by gpt-4o-mini in 2.1 s, 1,204 tokens.');
  assert.equal(answeredBy('gpt-4o-mini', 3, undefined), 'Answered by gpt-4o-mini in 3.0 s.');
  assert.equal(answeredBy(undefined, undefined, undefined), 'Answered.');
  // The cost stands in the line where the answer was written on the visitor's own key.
  assert.equal(answeredBy('gpt-4o-mini', 2.1, 1204, 0.0031), 'Answered by gpt-4o-mini in 2.1 s, 1,204 tokens, $0.003 on your key.');
  assert.equal(answeredBy('gpt-4o-mini', 2.1, 1204, 0.0002), 'Answered by gpt-4o-mini in 2.1 s, 1,204 tokens, under $0.001 on your key.');
  assert.equal(answeredBy('gpt-4o-mini', 2.1, 1204, 0), 'Answered by gpt-4o-mini in 2.1 s, 1,204 tokens.');
  assert.equal(FROM_COLONY_RECORD, "From the colony's record of this turn");
});

test('a copied answer opens on the line that says it is a simulated person\'s, then the question, the answer and its events', () => {
  const head = copyHead(erik, 'Aria Chen', 'Mars Genesis');
  assert.equal(head, "A simulated person's answer, from Paracosm: Erik Lindqvist under Aria Chen, Mars Genesis.");
  const events = eventsOf([source('t2-crisis-1', 2, 'crisis', true), source('t5-reaction-1', 5, 'reaction', true)]);
  assert.equal(copyText(head, 'What happened?', 'We ran the full cycle.', events), [
    head, '', 'Question: What happened?', '', 'We ran the full cycle.', '',
    'Drew on 2 events:', '- Turn 2, 2043: Event 2', '- Turn 5, 2067: Event 5',
  ].join('\n'));
  assert.ok(copyText(head, 'Q', 'A', []).endsWith('Drew on no event of this run.'));
  // An answer whose events did not arrive does not say it drew on none.
  assert.ok(copyText(head, 'Q', 'A', null).endsWith("This answer's events could not be read."));
});
