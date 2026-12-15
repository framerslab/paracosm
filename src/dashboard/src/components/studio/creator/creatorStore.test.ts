/**
 * The scenarios Studio's creator keeps in this browser: the id a file's
 * text carries, and when an id belongs to another scenario kept here, so a
 * change of the Id field writes over no other scenario. And the number a
 * form field's text stands for as it is typed, and how many characters a
 * field with a limit takes.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { idOfText, keepScenario, keptByAnother, keptScenario, type KeptScenario } from './creatorStore.js';
import { maxLengthFor, numberTyped } from './formFields.js';

/** Runs `body` with a page's localStorage in place, empty at the start. */
function withStorage(body: () => void): void {
  const held = new Map<string, string>();
  const scope = globalThis as { window?: unknown };
  const before = scope.window;
  scope.window = {
    localStorage: {
      getItem: (key: string) => held.get(key) ?? null,
      setItem: (key: string, value: string) => { held.set(key, value); },
      removeItem: (key: string) => { held.delete(key); },
    },
  };
  try {
    body();
  } finally {
    if (before === undefined) delete scope.window;
    else scope.window = before;
  }
}

const kept = (id: string, title: string): KeptScenario => ({ id, title, text: JSON.stringify({ id }), editedAt: 1, problems: 0 });

test('the id of a file is read from its text', () => {
  assert.equal(idOfText('{"id":"harbour-evacuation","labels":{}}'), 'harbour-evacuation');
  assert.equal(idOfText('{"labels":{}}'), undefined);
  assert.equal(idOfText('{"id":""}'), undefined);
  assert.equal(idOfText('{"id":'), undefined, 'text that does not parse carries none');
  assert.equal(idOfText('null'), undefined);
  assert.equal(idOfText(undefined), undefined);
});

test('an id another scenario kept here has is told from the scenario\'s own', () => {
  withStorage(() => {
    assert.equal(keepScenario(kept('first', 'First'), undefined), 'kept');
    assert.equal(keepScenario(kept('second', 'Second'), undefined), 'kept');
    // The second scenario's Id field now reads "first".
    assert.equal(keptByAnother('first', 'second'), true);
    // Its own id, an id nothing is kept under, and an id it was saved over are its own to write.
    assert.equal(keptByAnother('second', 'second'), false);
    assert.equal(keptByAnother('third', 'second'), false);
    assert.equal(keptByAnother('first', 'second', 'first'), false);
    // A scenario never kept meets the same answer.
    assert.equal(keptByAnother('first', undefined), true);
    assert.equal(keptScenario('first')?.title, 'First', 'the question writes nothing');
  });
});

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

test('a field with a limit stops at that many characters, an emoji counted as the one character the check counts', () => {
  // A browser's maxlength counts UTF-16 units: one a letter, two an emoji.
  const rocket = '\u{1F680}';
  assert.equal(maxLengthFor('', 80), 80);
  assert.equal(maxLengthFor('a'.repeat(80), 80), 80);
  // Forty emoji are forty characters in eighty units: forty more units of text fit.
  assert.equal(maxLengthFor(rocket.repeat(40), 80) - rocket.repeat(40).length, 40);
  assert.equal(maxLengthFor(rocket.repeat(80), 80) - rocket.repeat(80).length, 0, 'eighty emoji fill it');
});
