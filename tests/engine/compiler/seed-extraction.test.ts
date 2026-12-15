/**
 * A model that answers a brief's fact extraction with less than it was asked
 * for does not stop the compile: the compile goes on with the parts it
 * wrote, and the log names the parts it left out. A small local model can
 * answer `{}`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileScenario } from '../../../src/engine/compiler/index.js';
import { ingestSeed } from '../../../src/engine/compiler/seed-ingestion.js';
import { templateScenario } from '../../cli/helpers/scenario-template.js';
import { compileSeedOnStub, loadCompilerFixture } from './helpers/stub-model-compile.js';

const SEED = 'A research station on a frozen moon loses its supply ship and must ration power, air and food. '.repeat(3);

/** Reads the seed with a model that answers `answer`, and returns the bundle and the warnings logged. */
async function read(answer: string): Promise<{ bundle: Awaited<ReturnType<typeof ingestSeed>>; warned: string[] }> {
  const { warn } = console;
  const warned: string[] = [];
  console.warn = (...args: unknown[]): void => { warned.push(args.map(String).join(' ')); };
  try {
    return { bundle: await ingestSeed(SEED, { generateText: async () => answer, webSearch: false }), warned };
  } finally {
    console.warn = warn;
  }
}

test('an empty object, a list, null and text that is not JSON each read as no facts, and the log says what was missing', async () => {
  for (const answer of ['{}', '[]', 'null', '"none"', 'I could not find any facts.']) {
    const { bundle, warned } = await read(answer);
    assert.deepEqual(bundle, { topics: {}, categoryMapping: {} }, answer);
    assert.equal(warned.length, 1, `${answer} is said once`);
    assert.match(warned[0], /topics, facts, searchQueries, crisisCategories.*The compile goes on without them/, answer);
  }
});

test('the parts a model did write are kept: wrong entries are left out, and facts with no topic list keep their own topics', async () => {
  const { bundle, warned } = await read(JSON.stringify({
    facts: [{ topic: 'Power', claim: 'The reactor gives half its rated power.' }, { topic: 'Power' }, null, 'cold', { topic: 4, claim: 'x' }],
    crisisCategories: ['power loss', 7],
  }));
  assert.deepEqual(Object.keys(bundle.topics), ['Power']);
  assert.deepEqual(bundle.topics.Power.canonicalFacts.map(fact => fact.claim), ['The reactor gives half its rated power.']);
  assert.deepEqual(bundle.categoryMapping, { 'power loss': ['Power'] });
  assert.equal(warned.length, 1);
  assert.match(warned[0], /left out topics, searchQueries\./);
});

test('a whole answer is read as before and nothing is logged', async () => {
  const { bundle, warned } = await read(JSON.stringify(loadCompilerFixture('extraction-orchard.json')));
  assert.ok(Object.keys(bundle.topics).length > 0);
  assert.deepEqual(warned, []);
});

test('a compile from a seed ends when the model answers the extraction with an empty object', async () => {
  const { scenario } = await compileSeedOnStub({ draft: loadCompilerFixture('draft-orchard-with-tables.json'), extraction: {}, hooks: 'working' });
  assert.ok(scenario.id);
  assert.ok(scenario.knowledge, 'the scenario has a knowledge bundle, with no fact from the seed');
});

for (const [what, reading] of [['nothing', '{}'], ['topics with no fact', '{"topics":["Power"],"facts":[],"searchQueries":[],"crisisCategories":[]}']] as const) test(`a reading with ${what} is asked for again by the next compile of the same seed`, async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'paracosm-seed-cache-'));
  const answers = [reading, JSON.stringify(loadCompilerFixture('extraction-orchard.json'))];
  let asked = 0;
  // Only the extraction is answered; every hook takes its fallback.
  const generateText = async (prompt: unknown): Promise<string> => (JSON.stringify(prompt).includes('extract domain knowledge') ? answers[asked++] ?? '{}' : 'no hook');
  try {
    const compile = () => compileScenario(templateScenario('seed-read-twice'), { seedText: SEED, webSearch: false, cache: true, cacheDir, generateText });
    await compile();
    const second = await compile();
    assert.equal(asked, 2, 'the reading with no fact was not kept');
    assert.ok(Object.values(second.knowledge.topics).some(topic => topic.canonicalFacts.length > 0), 'the second compile has the facts');
    await compile();
    assert.equal(asked, 2, 'a reading with facts is kept');
  } finally {
    rmSync(cacheDir, { recursive: true, force: true });
  }
});
