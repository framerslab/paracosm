/**
 * The Run page's words for the notice before a free run and for Make or
 * choose a scenario, and the brief a chosen scenario's text takes the place
 * of: what is kept for Undo through the reload the choice starts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOMAIN_HELP,
  DOMAIN_LABEL,
  DOMAIN_PLACEHOLDER,
  NBSP,
  NOTICE_COUNT_UNAVAILABLE,
  loadedNoText,
  loadedShown,
  loadedWithDraft,
  noticeAfter,
  noticeCount,
  readyLoaded,
  replacedByScenario,
} from '../../../src/dashboard/src/components/quickstart/first-screen/words.js';
import * as words from '../../../src/dashboard/src/components/quickstart/first-screen/words.js';
import {
  readReplacedBrief,
  replacedOnChoice,
  writeDraft,
  writeReplacedBrief,
} from '../../../src/dashboard/src/components/quickstart/builder-draft.js';

/** The words as a reader sees them: the no-break spaces read as spaces. */
const plain = (said: string): string => said.replaceAll(NBSP, ' ');

test('noticeCount: the day’s count, with the reset time only when the server gave one', () => {
  assert.equal(plain(noticeCount({ remaining: 1, limit: 1 })), 'You have 1 of 1 free runs left today.');
  assert.equal(plain(noticeCount({ remaining: 2, limit: 3, resetTime: '4:00 PM PST' })), 'You have 2 of 3 free runs left today. They reset at 4:00 PM PST.');
  // The figures and the clock time each hold together on one line.
  assert.ok(noticeCount({ remaining: 2, limit: 3 }).includes(`2${NBSP}of${NBSP}3`));
  assert.ok(noticeCount({ remaining: 2, limit: 3, resetTime: '4:00 PM PST' }).endsWith(`4:00${NBSP}PM${NBSP}PST.`));
});

test('noticeCount: no sentence says who pays, whose address it is, or what a run uses', () => {
  const said = plain(noticeCount({ remaining: 1, limit: 1, resetTime: '4:00 PM PST' }));
  for (const gone of ['we pay', 'internet address', 'shared by everyone', 'uses one', 'fork']) assert.ok(!said.includes(gone), gone);
});

test('noticeAfter: one line, with the replay clause only while a saved run is listed', () => {
  assert.equal(noticeAfter(false), 'After that, add your own API key in Settings.');
  assert.equal(noticeAfter(true), 'After that, replay a saved run for free, or add your own API key in Settings.');
  assert.equal(NOTICE_COUNT_UNAVAILABLE, 'Free runs left today could not be read.');
});

test('the host notice’s old sentences are gone from the words', () => {
  const exported = words as unknown as Record<string, unknown>;
  for (const name of ['NOTICE_FREE', 'AI_AGENTS', 'hostRunPolicy']) assert.equal(exported[name], undefined, name);
  // The page's one AI note stays.
  assert.equal(words.NOTE_AI, 'The leaders are AI agents. Everything they say is written by a language model and can be wrong.');
});

test('Make or choose a scenario names the loaded scenario and says whose words the brief holds', () => {
  assert.equal(loadedShown('Mars Genesis'), 'Mars Genesis is loaded. The brief shows its text: Start runs it, and an edit makes it your draft.');
  assert.equal(loadedWithDraft('Mars Genesis'), 'Mars Genesis is loaded. The brief holds your draft: Compile it, or clear it to show Mars Genesis’s text.');
  assert.equal(loadedWithDraft('Atlas Lab', false), 'Atlas Lab is loaded. The brief holds your draft: Compile it to make a scenario from it.');
  assert.equal(loadedNoText('Atlas Lab'), 'Atlas Lab is loaded. Its file states no premise, so the brief is empty.');
  assert.equal(readyLoaded('Lunar Outpost'), 'Lunar Outpost is the loaded scenario.');
  assert.equal(replacedByScenario('Lunar Outpost'), 'Replaced your brief with Lunar Outpost’s text.');
});

test('the optional input reads Industry or domain, with three examples and one line under it', () => {
  assert.equal(DOMAIN_LABEL, 'Industry or domain (optional)');
  assert.equal(DOMAIN_PLACEHOLDER, 'Shipping, hospital care, a Mars colony');
  assert.match(DOMAIN_HELP, /^The compile adds this to your brief as a hint when it drafts the scenario/);
});

test('replacedOnChoice: a draft of the visitor’s own is kept under the chosen scenario’s name', () => {
  assert.deepEqual(
    replacedOnChoice({ draft: 'A harbour town loses its ferry.', kept: null, scenario: 'Lunar Outpost' }),
    { brief: 'A harbour town loses its ferry.', scenario: 'Lunar Outpost' },
  );
  assert.deepEqual(
    replacedOnChoice({ draft: 'From a page.', link: 'https://example.org/a', kept: null, scenario: 'Lunar Outpost' }),
    { brief: 'From a page.', link: 'https://example.org/a', scenario: 'Lunar Outpost' },
  );
});

test('replacedOnChoice: with no draft, a brief kept from an earlier choice takes the new name, and with neither nothing is kept', () => {
  const kept = { brief: 'A harbour town loses its ferry.', scenario: 'Lunar Outpost' };
  assert.deepEqual(replacedOnChoice({ draft: '   ', kept, scenario: 'Mars Genesis' }), { brief: kept.brief, scenario: 'Mars Genesis' });
  assert.equal(replacedOnChoice({ draft: '', kept: null, scenario: 'Mars Genesis' }), null);
});

test('readReplacedBrief: reads what writeReplacedBrief kept, and nothing that is not a kept brief', () => {
  writeReplacedBrief({ brief: 'A harbour town loses its ferry.', link: 'https://example.org/a', scenario: 'Lunar Outpost' });
  assert.deepEqual(readReplacedBrief(), { brief: 'A harbour town loses its ferry.', link: 'https://example.org/a', scenario: 'Lunar Outpost' });
  writeReplacedBrief(null);
  assert.equal(readReplacedBrief(), null);
  writeDraft('simulation:replaced', 'not json');
  assert.equal(readReplacedBrief(), null);
  writeDraft('simulation:replaced', JSON.stringify({ brief: '  ', scenario: 'Lunar Outpost' }));
  assert.equal(readReplacedBrief(), null);
  writeDraft('simulation:replaced', JSON.stringify({ brief: 'Kept.', scenario: '' }));
  assert.equal(readReplacedBrief(), null);
  writeReplacedBrief(null);
});
