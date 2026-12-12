/** Ground it: what a preparation is grounded in, the Searches field and the panel's sentences. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUNDED_ELSEWHERE, NO_GROUNDING, dayUsed, groundKey, groundLine, isUngrounded, linkLimitWords, mostSearchesWords, readGrounding, searchesTyped } from './grounding.js';

const brief = { ...NO_GROUNDING, seedText: 'A harbour town floods every spring.' };

test('a brief, a link or a change of either is another grounding; a search alone grounds nothing', () => {
  assert.equal(groundKey(NO_GROUNDING), '');
  assert.equal(groundKey({ ...NO_GROUNDING, webSearch: true }), '');
  assert.equal(groundKey({ ...NO_GROUNDING, seedText: '  ' }), '');
  assert.notEqual(groundKey(brief), '');
  assert.notEqual(groundKey(brief), groundKey({ ...brief, webSearch: true }));
  assert.notEqual(groundKey(brief), groundKey({ ...brief, seedUrl: 'https://example.org/harbour' }));
  // With no search the most searches change nothing.
  assert.equal(groundKey(brief), groundKey({ ...brief, maxSearches: '2' }));
});

test('Searches takes digits, and stops at the most the server runs', () => {
  assert.equal(searchesTyped('6', 5), '5');
  assert.equal(searchesTyped('3', 5), '3');
  assert.equal(searchesTyped('0', 5), '0');
  assert.equal(searchesTyped('1a2', null), '12');
  assert.equal(searchesTyped('', 5), '');
  assert.equal(mostSearchesWords(5), '5 searches at most on the hosted demo.');
});

test('what Ground it holds is read back from the browser\'s record, and a record that cannot be read holds nothing', () => {
  assert.equal(isUngrounded(NO_GROUNDING), true);
  assert.equal(isUngrounded(brief), false);
  assert.equal(isUngrounded({ ...NO_GROUNDING, webSearch: true }), false);
  assert.deepEqual(readGrounding(JSON.parse(JSON.stringify(brief))), brief);
  for (const held of [undefined, null, 'brief', {}, { ...brief, maxSearches: 5 }]) assert.deepEqual(readGrounding(held), NO_GROUNDING);
});

test('the day\'s count is used until its reset, and no longer', () => {
  assert.equal(dayUsed({ remaining: 0, resetAt: 2_000 }, 1_000), true);
  assert.equal(dayUsed({ remaining: 0, resetAt: 2_000 }, 2_000), false);
  assert.equal(dayUsed({ remaining: 1, resetAt: 2_000 }, 1_000), false);
  assert.equal(dayUsed(null), false);
});

test('a preparation grounded in another browser matches nothing this one holds', () => {
  for (const held of [NO_GROUNDING, brief, { ...brief, webSearch: true }]) assert.notEqual(groundKey(held), GROUNDED_ELSEWHERE);
});

test('the panel says what its fields will not do as they stand', () => {
  const free = { remaining: 0, limit: 5 };
  assert.equal(groundLine({ grounding: brief, ownKeyOnHosted: false, free }), null);
  assert.equal(groundLine({ grounding: { ...NO_GROUNDING, webSearch: true }, ownKeyOnHosted: false, free }), 'A search starts from the brief or the link. Add one.');
  assert.equal(groundLine({ grounding: { ...brief, seedUrl: 'https://example.org/harbour' }, ownKeyOnHosted: false, free }), "The link's page is read. If it cannot be, the brief is read instead.");
  assert.equal(groundLine({ grounding: { ...brief, webSearch: true }, ownKeyOnHosted: true, free }), "Past today's 5, this preparation searches nothing.");
  assert.equal(groundLine({ grounding: { ...brief, webSearch: true }, ownKeyOnHosted: true, free: { remaining: 1, limit: 5 } }), null);
});

test('past the day\'s link reads, Run names the count, the time they come back and the way on', () => {
  assert.equal(linkLimitWords(5, '4:00 PM PST'), "Today's 5 preparations that read a link through this server are used. Put the page's text in Brief, or try again after 4:00 PM PST.");
  assert.equal(linkLimitWords(undefined, undefined), "Today's preparations that read a link through this server are used. Put the page's text in Brief, or try again tomorrow.");
});
