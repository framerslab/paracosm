/**
 * What Chat holds of the server's answers: the example run's record, checked
 * before it is kept, and the hour's free messages, whose figures can arrive
 * out of order.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import {
  askExampleRun, isChatExampleRecord, newerAllowance, readAllowance, refusedAllowance, useChatAllowance, type ChatAllowance, type ChatExampleState,
} from './useChatSources.js';

test("the example run's own record is one the panel can read", () => {
  const record = JSON.parse(readFileSync(new URL('../../landing/chat-example-run.json', import.meta.url), 'utf-8'));
  assert.equal(isChatExampleRecord(record), true);
});

test('a response that is no run record is not kept', () => {
  const event = { type: 'turn_start', leader: 'Aria Chen', data: { turn: 1 } };
  const good = { scenario: 'Mars Genesis', leaders: [{ name: 'Aria Chen' }], events: [event] };
  assert.equal(isChatExampleRecord(good), true);
  for (const [why, bad] of [
    ['no leader', { ...good, leaders: [] }],
    ['a leader that is null', { ...good, leaders: [null] }],
    ['a leader with no name', { ...good, leaders: [{ archetype: 'The Visionary' }] }],
    ['no event', { ...good, events: [] }],
    ['an event that is null', { ...good, events: [event, null] }],
    ['an event with no data', { ...good, events: [{ type: 'turn_start', leader: 'Aria Chen' }] }],
    ['an event with no leader', { ...good, events: [{ type: 'turn_start', data: {} }] }],
    ['no scenario', { leaders: good.leaders, events: good.events }],
    ['a list', [good]],
    ['nothing', null],
  ] as const) {
    assert.equal(isChatExampleRecord(bad), false, why);
  }
});

test('Try again lets go of a request that has gone quiet: the record is asked for anew, and nothing of the first request lands', async t => {
  const record = { scenario: 'Mars Genesis', leaders: [{ name: 'Aria Chen' }], events: [{ type: 'turn_start', leader: 'Aria Chen', data: { turn: 1 } }] };
  const answers: Array<(response: Response) => void> = [];
  t.mock.method(globalThis, 'fetch', () => new Promise<Response>(resolve => { answers.push(resolve); }));
  const landed: string[] = [];
  const letGo = askExampleRun(next => { landed.push(next.status); });
  letGo();
  const again = new Promise<ChatExampleState>(resolve => { askExampleRun(resolve); });
  assert.equal(answers.length, 2, 'the second is a request of its own');
  answers[0](new Response('', { status: 500 }));
  answers[1](Response.json(record));
  assert.deepEqual(await again, { status: 'ready', record });
  assert.deepEqual(landed, []);
});

test("the hour's figures never go back an hour, and within an hour the count left never rises", () => {
  const hour = 1_800_000_000_000;
  const at = (remaining: number, resetAt = hour) => ({ limit: 30, remaining, resetAt });
  assert.deepEqual(newerAllowance(null, at(30)), at(30));
  // Two answers of one hour, the earlier charge arriving last: the lower count stands.
  assert.deepEqual(newerAllowance(at(27), at(28)), at(27));
  assert.deepEqual(newerAllowance(at(28), at(27)), at(27));
  // An answer charged in the hour before arrives after the new hour's figures were read.
  const nextHour = hour + 3_600_000;
  assert.deepEqual(newerAllowance(at(30, nextHour), at(0, hour)), at(30, nextHour));
  // The new hour's figures replace the old hour's, whatever the counts.
  assert.deepEqual(newerAllowance(at(0, hour), at(30, nextHour)), at(30, nextHour));
  // A refusal in the same hour says none is left.
  assert.deepEqual(newerAllowance(at(3), at(0)), at(0));
});

test('an answer with no figures holds none', () => {
  assert.equal(readAllowance({ reply: 'Yes.' }), null);
  assert.equal(readAllowance(undefined), null);
  assert.deepEqual(readAllowance({ limit: 30, remaining: 29, resetAt: 5, reply: 'Yes.' }), { limit: 30, remaining: 29, resetAt: 5 });
});

test("a refusal's figures are held as they are, unless they are of an hour already past", () => {
  const at = (remaining: number, resetAt = 1_000) => ({ limit: 30, remaining, resetAt });
  // The server's word as it stands: held also where it shows more left than was held.
  assert.deepEqual(refusedAllowance(at(0), at(3)), at(3));
  assert.deepEqual(refusedAllowance(null, at(0)), at(0));
  // A refusal of the hour before, arriving after the new hour's figures, changes nothing.
  assert.deepEqual(refusedAllowance(at(30, 2_000), at(0, 1_000)), at(30, 2_000));
});

/** What Chat holds of the hour's count while its first read is out; `answered` are the figures a question's own answer has brought by then. */
function whileAsked(answered?: ChatAllowance) {
  let seen: { asked: boolean; left?: number } | undefined;
  function Probe() {
    const { allowance, asked, setAllowance } = useChatAllowance(true);
    if (answered && allowance === null) setAllowance(answered);
    seen = { asked, left: allowance?.remaining };
    return null;
  }
  renderToString(createElement(Probe));
  return seen;
}

test('the count keeps its place only while there is no count: an answer that brings one ends the wait for the read', () => {
  assert.deepEqual(whileAsked(), { asked: true, left: undefined });
  assert.deepEqual(whileAsked({ limit: 30, remaining: 28, resetAt: 1_800_000_000_000 }), { asked: false, left: 28 });
});
