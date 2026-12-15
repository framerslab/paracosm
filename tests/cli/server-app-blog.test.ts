/**
 * The blog's old addresses, as the real server answers them. Paracosm's posts
 * live on the AgentOS blog (https://agentos.sh/blog/), so every address under
 * /blog answers a permanent redirect there (src/server/blog-redirects.ts):
 *
 * - /blog, /blog/ and /blog?page=N go to https://agentos.sh/blog/;
 * - each post that moved goes to its own page there, at the same slug, with
 *   or without a trailing slash;
 * - the feed and any other slug go to https://agentos.sh/blog/.
 *
 * The header's Blog key and the foot's Blog link open the same address, the
 * sitemap lists no /blog address, and no visit under /blog counts as a page.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createMarsServer } from '../../src/server/server-app.js';
import { AGENTOS_BLOG, MOVED_POSTS, blogRedirect } from '../../src/server/blog-redirects.js';
import { countedPage } from '../../src/server/site-analytics.js';
import { FOOT_LINKS } from '../../src/server/site-footer-links.js';
import { BLOG_HREF, ROW_LINKS } from '../../assets/site-header.js';

const root = resolve(import.meta.dirname, '..', '..');
const BLOG = 'https://agentos.sh/blog/';

/** Each old address and where it answers, as the issue's map gives it. */
const MAP: ReadonlyArray<readonly [string, string]> = [
  ['/blog', BLOG],
  ['/blog/', BLOG],
  ['/blog?page=2', BLOG],
  ['/blog?page=1', BLOG],
  ['/blog?page=zero', BLOG],
  ['/blog/feed.xml', BLOG],
  ['/blog/digital-twin-playtesting', 'https://agentos.sh/blog/digital-twin-playtesting/'],
  ['/blog/digital-twin-playtesting/', 'https://agentos.sh/blog/digital-twin-playtesting/'],
  ['/blog/digital-twin-playtesting?utm_source=x', 'https://agentos.sh/blog/digital-twin-playtesting/'],
  ['/blog/llm-multi-agent-simulation-three-runs', 'https://agentos.sh/blog/llm-multi-agent-simulation-three-runs/'],
  ['/blog/llm-multi-agent-simulation-three-runs/', 'https://agentos.sh/blog/llm-multi-agent-simulation-three-runs/'],
  ['/blog/no-such-post', BLOG],
  ['/blog/Bad_Slug', BLOG],
  ['/blog/digital-twin-playtesting/more', BLOG],
];

let site = '';
let closeServer: () => Promise<void> = async () => {};
const served = new Map<string, { status: number; location: string | null }>();

before(async () => {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-blog-'));
  const env = { ...process.env, APP_DIR: appDir, PARACOSM_HOSTED_DEMO: undefined };
  const server = createMarsServer({ env, runPairSimulations: async () => {}, getDigitalTwinWorld: async () => null });
  server.listen(0);
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  closeServer = async () => {
    server.close();
    await once(server, 'close');
    rmSync(appDir, { recursive: true, force: true });
  };
  site = `http://127.0.0.1:${port}`;
  for (const [path] of MAP) {
    for (const method of ['GET', 'HEAD']) {
      const res = await fetch(`${site}${path}`, { method, redirect: 'manual', headers: { accept: 'text/html' } });
      await res.arrayBuffer();
      served.set(`${method} ${path}`, { status: res.status, location: res.headers.get('location') });
    }
  }
});

after(() => closeServer());

test('every old blog address answers 301 with its Location on agentos.sh, for GET and HEAD', () => {
  for (const [path, location] of MAP) {
    for (const method of ['GET', 'HEAD']) {
      const got = served.get(`${method} ${path}`);
      assert.ok(got, `${method} ${path} was not fetched`);
      assert.equal(got.status, 301, `${method} ${path}: status`);
      assert.equal(got.location, location, `${method} ${path}: Location`);
    }
  }
});

test('the redirect map: each moved post at its own slug, everything else under /blog at the blog, nothing else', () => {
  assert.equal(AGENTOS_BLOG, BLOG);
  assert.deepEqual([...MOVED_POSTS].sort(), ['digital-twin-playtesting', 'llm-multi-agent-simulation-three-runs']);
  for (const slug of MOVED_POSTS) {
    assert.equal(blogRedirect(`/blog/${slug}`), `${BLOG}${slug}/`, slug);
    assert.equal(blogRedirect(`/blog/${slug}/`), `${BLOG}${slug}/`, `${slug}/`);
  }
  for (const path of ['/blog', '/blog/', '/blog/feed.xml', '/blog/no-such-post', '/blog/a/b']) {
    assert.equal(blogRedirect(path), BLOG, path);
  }
  // Paths that only start with the same letters are not the blog's.
  for (const path of ['/', '/blogs', '/blog-post', '/sim', '/docs/blog', '/about']) {
    assert.equal(blogRedirect(path), null, path);
  }
});

test("the header's Blog key and the foot's Blog link open the AgentOS blog in this tab", async () => {
  assert.equal(BLOG_HREF, BLOG);
  assert.equal(ROW_LINKS.find((link) => link.id === 'blog')?.href, BLOG);
  const blog = FOOT_LINKS.find((link) => link.label === 'Blog');
  assert.deepEqual(blog && { href: blog.href, external: blog.external }, { href: BLOG, external: false });

  const html = await (await fetch(`${site}/about`)).text();
  const row = html.slice(html.indexOf('<div class="sh-keys"'), html.indexOf('</div>', html.indexOf('<div class="sh-keys"')));
  const labels = [...row.matchAll(/<span class="sh-label"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(labels, ['Run', 'Watch', 'Studio', 'Visualization', 'Library', 'Docs', 'About', 'Blog', 'More']);
  assert.match(row, /<a class="sh-key" data-fold-key="blog" href="https:\/\/agentos\.sh\/blog\/"><span class="sh-label">Blog<\/span><\/a>/);
  const foot = html.slice(html.indexOf('<nav class="ft-links"'));
  assert.match(foot, /<li><a href="https:\/\/agentos\.sh\/blog\/">Blog<\/a><\/li>/, 'the foot\'s Blog link opens in this tab');
  const labelsInFoot = FOOT_LINKS.map((link) => link.label);
  assert.equal(labelsInFoot.indexOf('Blog') + 1, labelsInFoot.indexOf('About'));
});

test('the sitemap lists no /blog address, and no visit under /blog counts as a page', () => {
  const sitemap = readFileSync(join(root, 'src', 'dashboard', 'public', 'sitemap.xml'), 'utf8');
  assert.doesNotMatch(sitemap, /\/blog/);
  for (const path of ['/blog', '/blog/digital-twin-playtesting', '/blog/feed.xml', '/blogs']) {
    assert.equal(countedPage(path), null, path);
  }
});

test('llms.txt and llms-full.txt name the posts at their addresses on agentos.sh and no Paracosm blog address', () => {
  for (const file of ['llms.txt', 'llms-full.txt']) {
    const text = readFileSync(join(root, 'src', 'dashboard', 'public', file), 'utf8');
    assert.doesNotMatch(text, /paracosm\.agentos\.sh\/blog/, `${file}: no Paracosm blog address`);
    for (const slug of MOVED_POSTS) assert.ok(text.includes(`${BLOG}${slug}/`), `${file}: ${slug}`);
  }
});
