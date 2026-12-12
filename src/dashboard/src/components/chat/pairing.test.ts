/**
 * Where the other conversation holds the asking a pairing stands beside
 * (docs/design/chat-redesign-2026-12-06, FEATURES.md feature 8).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { pairedAskingAt, type PairedMessage } from './pairing.js';

const QUESTION = 'What happened at turn 2?';
const asked = (id: string, text = QUESTION): PairedMessage => ({ role: 'user', text, id });
const answer = (text: string): PairedMessage => ({ role: 'person', text });

test('a pairing finds its own asking by its id, wherever it stands', () => {
  const list = [asked('a1', 'Hello?'), answer('Hello.'), asked('a2'), answer('The water loop.')];
  assert.equal(pairedAskingAt(list, { asking: 'a2', at: 2 }, QUESTION), 2);
});

test('the same words asked again after a refusal took the question back are another asking', () => {
  // The question was refused and taken back: the conversation is empty, then the visitor asks the same words there.
  assert.equal(pairedAskingAt([], { asking: 'a1', at: 0 }, QUESTION), -1);
  const askedAgain = [asked('a9'), answer('Another answer.')];
  assert.equal(pairedAskingAt(askedAgain, { asking: 'a1', at: 0 }, QUESTION), -1);
});

test('after a Clear the same question asked first in the new conversation is another asking', () => {
  const afterClear = [asked('b1'), answer('A new answer.')];
  assert.equal(pairedAskingAt(afterClear, { asking: 'a1', at: 0 }, QUESTION), -1);
});

test('a pairing kept before askings had ids reads the place it recorded, or the latest asking of the words', () => {
  const list: PairedMessage[] = [{ role: 'user', text: QUESTION }, answer('First.'), { role: 'user', text: QUESTION }, answer('Second.')];
  assert.equal(pairedAskingAt(list, { at: 0 }, QUESTION), 0);
  assert.equal(pairedAskingAt(list, { at: 1 }, QUESTION), -1, 'the place holds an answer, not the question');
  assert.equal(pairedAskingAt(list, {}, QUESTION), 2);
  assert.equal(pairedAskingAt(list, {}, 'Something else?'), -1);
});
