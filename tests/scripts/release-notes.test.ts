/**
 * The release post (.github/scripts/release-notes.mjs), as the Release post
 * workflow runs it for paracosm.agentos.sh: the site names no commit, so the
 * deploy run's head commit is live once the site answers.
 *
 * - After a deploy it says what went live, links the site and the npm
 *   package, tags nobody and moves the record to the deployed commit.
 * - The first run records the deployed commit and posts nothing; the same
 *   commit again posts nothing.
 * - A site that does not answer, a commit off master or a webhook Discord
 *   refuses posts nothing and leaves the record; no error holds the address.
 * - A squash merge on the deployed line is read as its pull request, whose
 *   title is listed when the summary holds no bullet; a dry run posts nothing.
 * - The workflow runs after the deploy workflow, under that workflow's name.
 *
 * GitHub, the site, Discord and the model are stubs; nothing leaves the process.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { main } from '../../.github/scripts/release-notes.mjs';

const root = resolve(import.meta.dirname, '../..');
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const SECRET = 'https://discord.example/api/webhooks/1/release-notes-test-secret';
const ENV = {
  PRODUCT: 'Paracosm',
  ABOUT: 'An example site.',
  SITES: 'paracosm.example=https://paracosm.example, npm=https://www.npmjs.com/package/paracosm',
  LIVE_URL: 'https://paracosm.example/health',
  SITE_NAMES_NO_COMMIT: 'true',
  EXPECT_SHA: B,
  REPO: 'o/r',
  GH_TOKEN: 't',
  DRY_RUN: 'false',
  DISCORD_WEBHOOK_URL: SECRET,
  RELEASE_NOTES_OPENAI_API_KEY: 'k',
};

interface Post { embeds: { title: string; description: string }[]; allowed_mentions: { parse: string[] } }

/** GitHub, the live site and Discord, answered from a small state. */
function world(state: { recorded?: string; siteDown?: boolean; discord?: number; branch?: string }) {
  const posts: Post[] = [];
  const refs: string[] = [];
  let clock = 0;
  const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
  const fetchImpl = async (url: string, init?: RequestInit): Promise<Response> => {
    const method = init?.method ?? 'GET';
    if (url.startsWith('https://paracosm.example/')) {
      return state.siteDown ? json({}, 503) : json({ status: 'ok', version: '0.9.1' });
    }
    if (url.startsWith('https://discord.example/')) {
      posts.push(JSON.parse(String(init?.body)) as Post);
      return json({}, state.discord ?? 200);
    }
    if (method !== 'GET') {
      const sha = (JSON.parse(String(init?.body ?? '{}')) as { sha?: string }).sha ?? '';
      refs.push(`${method} ${sha[0] ?? ''}`);
      return json({}, method === 'POST' ? 201 : 200);
    }
    if (url.includes('/git/ref/')) return state.recorded ? json({ object: { sha: state.recorded } }) : json({}, 404);
    if (url.includes('...master')) return json({ status: state.branch ?? 'identical' });
    if (url.includes('/compare/')) {
      return json({ status: 'ahead', total_commits: 1, commits: [
        { sha: B, parents: [{ sha: A }], commit: { message: 'Search runs by name (#7)\n\nThe Library finds a run by its name.' } },
      ] });
    }
    if (url.includes('/pulls/7')) {
      return json({ title: 'Search runs by name', merged_at: '2026-12-20T10:00:00Z', merge_commit_sha: B, labels: [], body: 'The Library finds a run by its name.' });
    }
    throw new Error(`not answered: ${url}`);
  };
  const run = (env: Record<string, string> = {}, answer = '**New for visitors and members**\n- The Library finds a run by its name.') =>
    main({
      env: { ...ENV, ...env },
      fetchImpl,
      write: () => {},
      now: () => clock,
      sleep: async (ms) => { clock += ms; },
      generate: async ({ prompt }) => {
        if (!prompt.includes('Search runs by name')) throw new Error('the pull request is not in the prompt');
        return answer;
      },
    });
  return { run, posts, refs };
}

test('after a deploy it says what went live, links the site and the package, tags nobody and moves the record', async () => {
  const w = world({ recorded: A });
  const outcome = await w.run();
  assert.equal(outcome.reason, 'posted');
  assert.equal(w.posts.length, 1);
  assert.deepEqual(w.posts[0].allowed_mentions, { parse: [] });
  assert.equal(w.posts[0].embeds[0].title, 'Paracosm release live · bbbbbbb');
  const description = w.posts[0].embeds[0].description;
  assert.ok(description.includes('The Library finds a run by its name.'), description);
  assert.ok(description.includes('[paracosm.example](https://paracosm.example) · [npm](https://www.npmjs.com/package/paracosm) · 1 pull request'), description);
  assert.deepEqual(w.refs, ['PATCH b']);
});

test('the first run records the deployed commit and posts nothing, and the same commit again posts nothing', async () => {
  const first = world({});
  assert.equal((await first.run()).reason, 'first-run');
  assert.deepEqual(first.refs, ['POST b']);
  assert.deepEqual(first.posts, []);
  const again = world({ recorded: B });
  assert.equal((await again.run()).reason, 'already-announced');
  assert.deepEqual(again.posts, []);
});

test('a site that does not answer, a commit off master or a refused webhook posts nothing and leaves the record', async () => {
  const down = world({ recorded: A, siteDown: true });
  await assert.rejects(down.run({ LIVE_WAIT_MINUTES: '1' }), /does not answer after the deploy/);
  assert.deepEqual(down.posts, []);
  assert.deepEqual(down.refs, []);

  const off = world({ recorded: A, branch: 'diverged' });
  assert.equal((await off.run()).reason, 'not-on-master');
  assert.deepEqual(off.posts, []);
  assert.deepEqual(off.refs, []);

  const refused = world({ recorded: A, discord: 404 });
  await assert.rejects(refused.run(), (err: Error) => {
    assert.match(err.message, /HTTP 404/);
    assert.ok(!err.message.includes('release-notes-test-secret'), 'the error holds no webhook address');
    return true;
  });
  assert.deepEqual(refused.refs, []);
});

test('a squash merge is read as its pull request, listed by title when the summary holds no bullet, and a dry run posts nothing', async () => {
  const w = world({ recorded: A });
  assert.equal((await w.run({}, 'no bullet')).reason, 'posted');
  assert.ok(w.posts[0].embeds[0].description.includes('Search runs by name (#7)'), w.posts[0].embeds[0].description);

  const dry = world({ recorded: A });
  assert.equal((await dry.run({ DRY_RUN: 'true' })).reason, 'dry-run');
  assert.deepEqual(dry.posts, []);
  assert.deepEqual(dry.refs, []);
});

test('the Release post workflow runs after the deploy workflow, under its name, for a run that succeeded', () => {
  const deploy = readFileSync(resolve(root, '.github/workflows/deploy.yml'), 'utf8');
  const post = readFileSync(resolve(root, '.github/workflows/release-notes.yml'), 'utf8');
  const name = /^name: (.+)$/m.exec(deploy)?.[1].trim();
  assert.ok(name, 'deploy.yml has a name');
  assert.ok(post.includes(`workflows: ['${name}']`), `release-notes.yml runs after '${name}'`);
  assert.ok(post.includes("github.event.workflow_run.conclusion == 'success'"));
  assert.ok(post.includes("SITE_NAMES_NO_COMMIT: 'true'"));
});
