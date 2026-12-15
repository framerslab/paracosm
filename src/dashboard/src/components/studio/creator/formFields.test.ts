/**
 * The form's fields: the number a field's text stands for as it is typed,
 * and how many characters a field with a limit takes.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { numberTyped, withinLimit } from './formFields.js';

test('a number field writes a number as soon as its text is one', () => {
  assert.equal(numberTyped('12'), 12);
  assert.equal(numberTyped('0.25'), 0.25);
  assert.equal(numberTyped('.5'), 0.5);
  assert.equal(numberTyped('-.5'), -0.5);
  assert.equal(numberTyped('5.'), 5);
  assert.equal(numberTyped('-3'), -3);
  assert.equal(numberTyped(''), 'empty');
  for (const partial of ['-', '.', '-.']) assert.equal(numberTyped(partial), 'partial', partial);
  for (const refused of ['1e3', 'abc', '1.2.3', '--1', '1-']) assert.equal(numberTyped(refused), 'refused', refused);
});

test('a field with a limit takes that many characters, an emoji counted as the one character the check counts', () => {
  const rocket = '\u{1F680}';
  assert.equal(withinLimit(rocket.repeat(80), rocket.length * 80, 80), rocket.repeat(80), 'eighty emoji fit');
  assert.equal(withinLimit(rocket.repeat(81), rocket.length * 81, 80), rocket.repeat(80));
  assert.equal(withinLimit('a'.repeat(200), 200, 80), 'a'.repeat(80), 'a longer paste is cut to the limit');
  // What was typed or pasted gives way, and the text round it stays.
  assert.equal(withinLimit('startXYend', 7, 8), 'startend');
  assert.equal(withinLimit(`start${rocket}Yend`, 8, 9), `start${rocket}end`);
});
