import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { KEPT_OUT_OF_PROMPTS, PROMPT_TEMPLATES } from '../../../src/runtime/conversation-twin/index.js';
import { fill } from '../../../src/runtime/conversation-twin/prompt-templates.js';

/** Every string of the templates. */
function sentences(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(sentences) : [];
}

describe('the prompt templates', () => {
  it('hold no word that says what a conversation is for, no order and no caricature', () => {
    const all = sentences(PROMPT_TEMPLATES);
    assert.ok(all.length > 40);
    for (const text of all) {
      for (const word of KEPT_OUT_OF_PROMPTS) assert.doesNotMatch(text, new RegExp(`\\b${word}s?\\b`, 'i'), text);
      assert.doesNotMatch(text, /\bMUST\b|pronounced|inventory|questionnaire|hexaco|ipip/i, text);
    }
  });

  it('are filled once: a slot inside a value stays as it is written', () => {
    assert.equal(fill('{who} says {what}.', { who: 'Dalia', what: '{who} & $1' }), 'Dalia says {who} & $1.');
    assert.throws(() => fill('Hi {name}', {}), /no value for \{name\}/);
  });
});
