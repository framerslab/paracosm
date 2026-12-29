/**
 * The records an answer of `POST /chat` drew on: which of a person's
 * records the route gives the model for a question, what the model is
 * sent, and what the route keeps of the ids the model names. Read against
 * a saved pair run's record kept for tests (tests/fixtures/example-run/chat-example-run.json).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractColonistMemories } from '../runtime/agents/chat-agents.js';
import { answerLengthSoFar, questionWithRecords, readNamedRecords, recordsForQuestion, sourcesOf } from './chat-sources.js';

const record = JSON.parse(
  readFileSync(new URL('../../tests/fixtures/example-run/chat-example-run.json', import.meta.url), 'utf-8'),
) as { events: Array<{ type: string; leader: string; data: Record<string, unknown> }> };
const underAria = record.events.filter(event => event.leader === 'Aria Chen');
const erik = extractColonistMemories('col-erik-lindqvist', underAria, 'year');
const idsFor = (question: string) => recordsForQuestion(erik, question).map(memory => memory.id);

test("each of a person's records has an id: its turn, its kind and its place among that turn's records of that kind", () => {
  assert.equal(erik.length, 36);
  assert.equal(new Set(erik.map(memory => memory.id)).size, 36, 'no two records share an id');
  assert.deepEqual(
    erik.filter(memory => memory.turn === 5).map(memory => memory.id),
    ['t5-crisis-1', 't5-department-1', 't5-department-2', 't5-department-3', 't5-decision-1', 't5-outcome-1', 't5-reaction-1'],
  );
  const own = erik.find(memory => memory.id === 't5-reaction-1')!;
  assert.match(own.words, /^My body doesn’t care about morale/, "a reaction's words are the person's own");
  assert.equal(erik.find(memory => memory.id === 't2-decision-1')!.words, 'Run the full cycle and re-calibrate on the fly.');
});

test('a question is given the records that bear on it, at most five, in the order of their turns', () => {
  // A turn named: its event, the leader's decision and the reports of that turn.
  assert.deepEqual(idsFor('What happened to you at turn 2?'), ['t2-crisis-1', 't2-department-1', 't2-department-2', 't2-department-3', 't2-decision-1']);
  // Two turns named: each turn's event and decision, and the person's own words.
  assert.deepEqual(idsFor('What happened at turn 2 and turn 5?'), ['t2-crisis-1', 't2-decision-1', 't5-crisis-1', 't5-decision-1', 't5-reaction-1']);
  // A year the run counts a turn by names that turn.
  assert.deepEqual(idsFor('What happened in 2043?'), idsFor('What happened to you at turn 2?'));
  // Words shared with a record bring it in, across turns.
  assert.deepEqual(idsFor('What did the perchlorate do to the water loop?'), ['t2-crisis-1', 't3-crisis-1', 't3-department-3', 't4-crisis-1', 't5-crisis-1']);
  // A report that shares a word with the question comes before a turn's
  // event that shares none: the two reports that name Arcadia are given.
  assert.deepEqual(idsFor('Arcadia?'), ['t1-department-1', 't1-department-2', 't4-crisis-1', 't5-crisis-1', 't6-crisis-1']);
  // Nothing bears on the question: the person's own words, then the latest turn.
  assert.deepEqual(idsFor('How are you?'), ['t5-reaction-1', 't6-crisis-1', 't6-department-1', 't6-department-2', 't6-reaction-1']);
  assert.deepEqual(idsFor('What happened to you at turn 2?'), idsFor('What happened to you at turn 2?'), 'the same question is given the same records');
  assert.equal(recordsForQuestion(erik, 'What happened to you at turn 2?', 2).length, 2);
  assert.deepEqual(recordsForQuestion([], 'Anything?'), []);
});

test('the model is sent the records under their ids, the question, and how to name what it used', () => {
  const given = recordsForQuestion(erik, 'What happened to you at turn 2?');
  const sent = questionWithRecords('What happened to you at turn 2?', given);
  for (const memory of given) assert.ok(sent.includes(`[${memory.id}] ${memory.text}`), memory.id);
  assert.match(sent, /^You are asked: What happened to you at turn 2\?$/m);
  assert.match(sent, /Drew on:/);
  assert.equal(questionWithRecords('Hello?', []), 'Hello?', 'with no record to give, the question goes as it was typed');
});

test("the reply's last line names the records it rests on; only ids among those given are kept, and the line leaves the answer", () => {
  const given = recordsForQuestion(erik, 'What happened to you at turn 2?');
  const read = readNamedRecords(
    'We ran the full cycle anyway.\nIt failed.\nDrew on: [t2-crisis-1], [T2-DECISION-1], [t5-reaction-1], [t99-crisis-1], [t2-crisis-1]',
    given,
  );
  assert.equal(read.answer, 'We ran the full cycle anyway.\nIt failed.');
  // t5-reaction-1 is a record of his that was not given for this question; t99-crisis-1 is no record at all.
  assert.deepEqual(read.named, ['t2-crisis-1', 't2-decision-1']);

  assert.deepEqual(readNamedRecords('I do not remember.\nDrew on: none', given), { answer: 'I do not remember.', named: [] });
  assert.deepEqual(readNamedRecords('  No line at all.  ', given), { answer: 'No line at all.', named: [] });
  assert.deepEqual(readNamedRecords('An answer.\n**Drew on:** [t2-crisis-1]\n', given), { answer: 'An answer.', named: ['t2-crisis-1'] });
  // An earlier line that only speaks of what the person drew on is part of the answer.
  // A sentence of the answer that begins with the same words is the answer's, with or without a line that names records after it.
  assert.deepEqual(readNamedRecords('Drew on: my years on the water loop, mostly.', given), { answer: 'Drew on: my years on the water loop, mostly.', named: [] });
  assert.deepEqual(
    readNamedRecords('Drew on: my years on the water loop.\nThat is all.\nDrew on: [t2-crisis-1]', given),
    { answer: 'Drew on: my years on the water loop.\nThat is all.', named: ['t2-crisis-1'] },
  );
  // What the model writes after the line stays in the answer, and an id in it names nothing.
  assert.deepEqual(
    readNamedRecords('An answer.\nDrew on: [t2-crisis-1],\n[t2-decision-1]\n\nAsk me about t2-department-1 next.', given),
    { answer: 'An answer.\n\nAsk me about t2-department-1 next.', named: ['t2-crisis-1', 't2-decision-1'] },
  );
  const spoken = readNamedRecords('I drew on what I saw that year.\nDrew on: [t2-department-1]', given);
  assert.deepEqual(spoken, { answer: 'I drew on what I saw that year.', named: ['t2-department-1'] });
});

test('an answer carries every record the model was given, each marked named or not, with its turn\'s title', () => {
  const given = recordsForQuestion(erik, 'What happened at turn 2 and turn 5?');
  const titles = new Map([[2, 'Perchlorate in the Water Loop: Quiet Poison, Slow Fallout'], [5, 'Perchlorate Recall Knob: The Bone-Density Debt Catch-Up']]);
  const sources = sourcesOf(given, ['t2-crisis-1', 't5-reaction-1'], titles);
  assert.deepEqual(sources.map(source => [source.id, source.turn, source.year, source.kind, source.named]), [
    ['t2-crisis-1', 2, 2043, 'crisis', true],
    ['t2-decision-1', 2, 2043, 'decision', false],
    ['t5-crisis-1', 5, 2067, 'crisis', false],
    ['t5-decision-1', 5, 2067, 'decision', false],
    ['t5-reaction-1', 5, 2067, 'reaction', true],
  ]);
  assert.equal(sources[0].title, 'Perchlorate in the Water Loop: Quiet Poison, Slow Fallout');
  assert.match(sources[4].words, /^My body doesn’t care about morale/);
});

test('a reply still being written is sent as far as it is answer: the line that names the records is held back from its first letter', () => {
  const sent = (soFar: string) => soFar.slice(0, answerLengthSoFar(soFar));
  assert.equal(sent('We ran the full'), 'We ran the full');
  assert.equal(sent('We ran the full cycle.\nIt failed.'), 'We ran the full cycle.\nIt failed.');
  // A last line that could yet become the naming line waits, with the blank lines before it.
  assert.equal(sent('It failed.\n\nD'), 'It failed.');
  assert.equal(sent('It failed.\n\nDrew'), 'It failed.');
  assert.equal(sent('It failed.\nDrew on'), 'It failed.');
  assert.equal(sent('It failed.\nDrew on: [t2-crisis-1], [t2-dec'), 'It failed.');
  assert.equal(sent('It failed.\n**Drew on:** [t2-crisis-1]'), 'It failed.');
  assert.equal(sent('It failed.\n  drew on : none'), 'It failed.');
  // A line that only begins like it is answer once it reads otherwise.
  assert.equal(sent('It failed.\nDrewer'), 'It failed.\nDrewer');
  assert.equal(sent('It failed.\nDrew on what I saw'), 'It failed.\nDrew on what I saw');
  assert.equal(sent('It failed.\nDr. Tanaka said so.'), 'It failed.\nDr. Tanaka said so.');
  assert.equal(sent(''), '');
  // What is sent never passes what readNamedRecords keeps as the answer.
  const whole = 'We ran the full cycle anyway.\nIt failed.\n\nDrew on: [t2-crisis-1]';
  const { answer } = readNamedRecords(whole, []);
  for (let end = 0; end <= whole.length; end++) assert.ok(answer.startsWith(sent(whole.slice(0, end))), whole.slice(0, end));
});

test('the line that names records stays held back when the model writes on after it', () => {
  const answer = 'We ran the full cycle.';
  // A newline after the line, and a list of ids that runs on to the next line.
  assert.equal(answerLengthSoFar(`${answer}\nDrew on: [t2-crisis-1],\n`), answer.length);
  assert.equal(answerLengthSoFar(`${answer}\nDrew on: [t2-crisis-1],\n[t2-dec`), answer.length);
  assert.equal(answerLengthSoFar(`${answer}\n\nDrew on: none\n\nOne more thing`), answer.length);
  // A sentence of the answer that begins with the same words is held while it is written, and shown once it is whole.
  const spoken = `${answer}\nDrew on: my years on the loop.`;
  assert.equal(answerLengthSoFar(spoken), answer.length);
  assert.equal(answerLengthSoFar(`${spoken}\nThat is all`), `${spoken}\nThat is all`.length);
});
