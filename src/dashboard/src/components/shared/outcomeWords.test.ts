import { it } from 'node:test';
import assert from 'node:assert/strict';
import { outcomeWords } from './outcomeWords';

it('says each outcome the engine names in a sentence, and nothing for any other', () => {
  assert.equal(outcomeWords('risky_success'), 'Risky choice, it worked.');
  assert.equal(outcomeWords('risky_failure'), 'Risky choice, it failed.');
  assert.equal(outcomeWords('conservative_success'), 'Cautious choice, it worked.');
  assert.equal(outcomeWords('conservative_failure'), 'Cautious choice, it failed.');
  for (const other of ['', 'toString', 'neutral', null, undefined]) assert.equal(outcomeWords(other), '');
});
