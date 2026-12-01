/**
 * A seed compile from a URL alone: `compileFromSeed({ seedText: '', sourceUrl })`,
 * the compile `runMany(new URL(...))` and `WorldModel.fromPrompt` ask for
 * (src/api/run.ts).
 *
 * The real `compileFromSeed` runs on the stub model
 * (tests/engine/compiler/helpers/stub-model-compile.ts) with a stub page: a
 * reader handed to the compile in place of its own, so no network is
 * reached. These hold that the page's text is the seed the draft is written
 * from and the text the seed extraction reads, that the page is read once,
 * that the draft's seed stops at 50,000 characters of it, that a page that
 * cannot be read or holds no text ends the compile in words that name the
 * URL before any model call, that a seed text given with a URL is still
 * the seed, and that such a compile goes on from the text when the page
 * cannot be read.
 *
 * The last test runs the compiler's own reader on a loopback address, which
 * it refuses before any connection.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileSeedOnStub,
  isDraftRequest,
  isExtractionRequest,
  loadCompilerFixture,
  ORCHARD_SEED_TEXT,
} from './helpers/stub-model-compile.js';

const PAGE_URL = 'https://orchard.example/almanac';
const PAGE_OPENING = 'Saltmarsh Orchard almanac: a late frost took a third of the Bramley crop on the east terrace, '
  + 'and the growers must choose between replanting and selling the terrace.';
const PAGE_END = 'LAST-LINE-OF-THE-ALMANAC';

const draft = loadCompilerFixture('draft-orchard-with-tables.json');

/** A stub page: answers every read with `text` and keeps the URLs read. */
function stubPage(text: string) {
  const reads: string[] = [];
  return { reads, read: async (url: string) => { reads.push(url); return text; } };
}

test('a compile from a URL alone drafts and extracts from the page\'s text, read once', async () => {
  const page = stubPage(PAGE_OPENING);
  const compiled = await compileSeedOnStub({ draft, seedText: '', sourceUrl: PAGE_URL, readSeedUrl: page.read, hooks: 'working' });

  const draftCalls = compiled.seen.filter(isDraftRequest);
  assert.equal(draftCalls.length, 1);
  assert.ok(
    draftCalls[0].text.includes(PAGE_OPENING),
    `the draft is written from the page's text (the draft call read ${JSON.stringify(draftCalls[0].lastUser.slice(0, 200))})`,
  );
  const extractions = compiled.seen.filter(isExtractionRequest);
  assert.equal(extractions.length, 1);
  assert.ok(extractions[0].text.includes(PAGE_OPENING), 'the seed extraction reads the same page');
  assert.deepEqual(page.reads, [PAGE_URL], 'the page is read once, at the URL given');
  assert.ok(compiled.scenario.id, 'the compile ends in a scenario');
});

test('a long page is the seed up to 50,000 characters', async () => {
  const long = `${PAGE_OPENING} ${'apple '.repeat(10_000)}${PAGE_END}`;
  assert.ok(long.length > 60_000);
  const page = stubPage(long);
  const compiled = await compileSeedOnStub({ draft, seedText: '', sourceUrl: PAGE_URL, readSeedUrl: page.read, hooks: 'working' });

  const [draftCall] = compiled.seen.filter(isDraftRequest);
  assert.ok(draftCall.text.includes(PAGE_OPENING));
  assert.ok(!draftCall.text.includes(PAGE_END), 'the page\'s end, past 50,000 characters, is not in the draft\'s seed');
  const seed = /Seed source material:\n"""\n([\s\S]*?)\n"""/.exec(draftCall.text)?.[1] ?? '';
  assert.equal(seed.length, 50_000, 'the draft\'s seed is the first 50,000 characters of the page');
});

test('a page that cannot be read ends the compile in words that name the URL, before any model call', async () => {
  const failing = async () => { throw new Error('HTTP 404'); };
  await assert.rejects(
    compileSeedOnStub({ draft, seedText: '', sourceUrl: PAGE_URL, readSeedUrl: failing, hooks: 'working' }),
    (err: Error) => {
      assert.match(err.message, /could not read the page at https:\/\/orchard\.example\/almanac: HTTP 404/);
      assert.match(err.message, /received 0 requests/, 'no draft is asked for');
      return true;
    },
  );
});

test('a page with no text ends the compile in words that name the URL, before any model call', async () => {
  const page = stubPage('  \n ');
  await assert.rejects(
    compileSeedOnStub({ draft, seedText: '', sourceUrl: PAGE_URL, readSeedUrl: page.read, hooks: 'working' }),
    (err: Error) => {
      assert.match(err.message, /the page at https:\/\/orchard\.example\/almanac has no text to read/);
      assert.match(err.message, /received 0 requests/);
      return true;
    },
  );
});

test('a seed text given with a URL is the seed the draft is written from', async () => {
  const page = stubPage(PAGE_OPENING);
  const compiled = await compileSeedOnStub({ draft, sourceUrl: PAGE_URL, readSeedUrl: page.read, hooks: 'working' });

  const [draftCall] = compiled.seen.filter(isDraftRequest);
  assert.ok(draftCall.text.includes(ORCHARD_SEED_TEXT), 'the text given is the draft\'s seed');
  assert.ok(!draftCall.text.includes(PAGE_OPENING), 'the page does not replace it');
});

test('a seed text given with a URL whose page cannot be read still compiles, and the extraction reads the text', async () => {
  // The page a visitor pasted can refuse the server's own fetch (a 403 to a
  // script). Their text is in hand: the compile goes on from it.
  const failing = async () => { throw new Error('HTTP 403'); };
  const compiled = await compileSeedOnStub({ draft, sourceUrl: PAGE_URL, readSeedUrl: failing, hooks: 'working' });

  const [draftCall] = compiled.seen.filter(isDraftRequest);
  assert.ok(draftCall.text.includes(ORCHARD_SEED_TEXT), 'the text given is the draft\'s seed');
  const extractions = compiled.seen.filter(isExtractionRequest);
  assert.equal(extractions.length, 1);
  assert.ok(extractions[0].text.includes(ORCHARD_SEED_TEXT), 'the seed extraction reads the text given');
  assert.ok(compiled.scenario.id, 'the compile ends in a scenario');
});

test('the compiler\'s own reader refuses a loopback URL, and the compile says so', async () => {
  const loopback = 'http://127.0.0.1:9/almanac';
  await assert.rejects(
    compileSeedOnStub({ draft, seedText: '', sourceUrl: loopback, hooks: 'working' }),
    (err: Error) => {
      assert.match(err.message, /could not read the page at http:\/\/127\.0\.0\.1:9\/almanac: .*does not fetch/);
      assert.match(err.message, /received 0 requests/);
      return true;
    },
  );
});
