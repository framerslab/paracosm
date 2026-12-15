/**
 * The scenarios Studio's creator keeps in this browser: the id a file's
 * text carries, when an id belongs to another scenario kept here, so a
 * change of the Id field writes over no other scenario, and the id a copy
 * is offered.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyIdOf, idOfText, keepScenario, keptByAnother, keptScenario, type KeptScenario } from './creatorStore.js';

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

test('a copy is offered an id the schema takes, however long the first one is, that nothing named holds', () => {
  assert.equal(copyIdOf('reef-station', new Set(['reef-station'])), 'reef-station-copy');
  assert.equal(copyIdOf('reef-station', new Set(['reef-station', 'reef-station-copy'])), 'reef-station-copy-2');
  const long = 'x'.repeat(64);
  const first = copyIdOf(long, new Set([long]));
  assert.equal(first, `${'x'.repeat(59)}-copy`);
  const second = copyIdOf(long, new Set([long, first]));
  assert.equal(second.length, 64);
  assert.ok(second.endsWith('-2'));
});
