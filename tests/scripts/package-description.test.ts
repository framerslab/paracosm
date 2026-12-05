import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * npm keeps at most 255 characters of a package's description and drops the rest mid-word:
 * 0.9.1190's description was 312 characters, and npm served it ending "Deterministic kernel, runti".
 */
const NPM_DESCRIPTION_LIMIT = 255;

/**
 * The one sentence npm, the README and llms.txt repeat word for word, so every source that
 * describes Paracosm says the same thing, the GitHub description included. It opens with the
 * search phrase and never promises fork or replay for any run.
 */
const SUMMARY =
  'Digital twin API in TypeScript. Run what-ifs for people, teams and worlds with AI agents, ' +
  'then fork and compare the futures.';

const root = resolve(import.meta.dirname, '..', '..');

test("the package description is the summary sentence, whole within npm's 255 characters", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as { description?: string };
  const description = pkg.description ?? '';
  assert.equal(description, SUMMARY);
  assert.doesNotMatch(description, /replay any run|fork any turn/);
  assert.ok(description.length <= NPM_DESCRIPTION_LIMIT, `the description is ${description.length} characters; npm keeps ${NPM_DESCRIPTION_LIMIT}`);
  assert.match(description, /[.!?]$/, 'the description ends on a whole sentence');
});

test('the README opens with the package description and leads with digital twins', () => {
  const readme = readFileSync(resolve(root, 'README.md'), 'utf8');
  assert.equal(readme.match(/<em>([^<]*)<\/em>/)?.[1], SUMMARY);
  const twinAt = readme.indexOf('\n## Digital twins: subjects and interventions\n');
  assert.ok(twinAt > readme.indexOf('assets/blog/readme/paracosm-hero.gif'));
  assert.equal(twinAt, readme.indexOf('\n## '), 'the digital twin section is the first section');
  assert.match(readme, /docs\/HTTP_API\.md#post-apiquickstartsimulate-intervention/, 'the twin section links the twin endpoint');
});
