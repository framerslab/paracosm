/**
 * The site's blog (src/server/blog/blog.ts and markdown.ts), as the real
 * server serves it.
 *
 * - The Markdown subset the posts use renders with every character escaped,
 *   a `#` heading as an h2 under the page's one h1, unique heading ids, code
 *   kept as written, tables in a box of their own, a picture with a title as
 *   a figure, and a link whose address is not a web address, a path or an
 *   anchor printed as words.
 * - A post's file fails loudly without a title, a description or a day.
 * - /blog lists the posts newest first, with a pager only past ten posts
 *   (Previous, numbered keys, Next and a field to jump to a page) and the
 *   page in the address; /blog/<slug> is one post with its canonical link,
 *   Open Graph and Twitter cards, BlogPosting and BreadcrumbList structured
 *   data that parse, a table of contents when it is long and its related
 *   posts; /blog/feed.xml is an Atom feed of the posts.
 * - /blog/, /blog?page=1 and /blog/<slug>/ redirect to the one address;
 *   a page past the last and a slug that names no post answer 404.
 * - Every post's description is 140 to 160 characters, and the sitemap lists
 *   /blog and each post with the post's updated day.
 * - The header's row carries Blog after About, marked on the blog's pages,
 *   and the foot links Blog before About.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createMarsServer } from '../../src/server/server-app.js';
import {
  BLOG_WORDS, POSTS_PER_PAGE, blogFeedXml, blogIndexHtml, blogRequestAt, isBlogPage, isDay, pageCount, pageHref, pagerHtml, parsePost, pictureSize,
  readPosts, tocHtml, type BlogPost,
} from '../../src/server/blog/blog.js';
import { renderMarkdown, splitFrontMatter } from '../../src/server/blog/markdown.js';
import { countedPage } from '../../src/server/site-analytics.js';
import { FOOT_LINKS } from '../../src/server/site-footer-links.js';

const root = resolve(import.meta.dirname, '..', '..');
const ORIGIN = 'https://paracosm.agentos.sh';
const POSTS = readPosts(join(root, 'src', 'server', 'blog', 'posts'));
/** A page of the list past the last, whatever the number of posts. */
const PAST_LAST = `/blog?page=${pageCount(POSTS ?? []) + 1}`;

let site = '';
let closeServer: () => Promise<void> = async () => {};
const served = new Map<string, { status: number; type: string; location: string | null; body: string }>();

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
  const paths = [
    '/blog', '/blog/', '/blog?page=1', PAST_LAST, '/blog?page=zero', '/blog/feed.xml', '/blog/no-such-post', '/blog/Bad_Slug',
    ...(POSTS ?? []).flatMap((post) => [`/blog/${post.slug}`, `/blog/${post.slug}/`]),
  ];
  for (const path of paths) {
    const res = await fetch(`${site}${path}`, { redirect: 'manual', headers: { accept: 'text/html' } });
    served.set(path, { status: res.status, type: res.headers.get('content-type') ?? '', location: res.headers.get('location'), body: await res.text() });
  }
});

after(() => closeServer());

function answer(path: string) {
  const got = served.get(path);
  assert.ok(got, `${path} was not fetched`);
  return got;
}

/** Text matched as itself inside a regular expression. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The structured data blocks of a page, parsed. */
function structuredData(html: string): Array<Record<string, unknown>> {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]) as Record<string, unknown>);
}

function attribute(html: string, pattern: RegExp): string {
  return html.match(pattern)?.[1] ?? '';
}

/** A post for the list's tests, made in memory. */
function fakePost(n: number): BlogPost {
  const day = `2026-${String(1 + (n % 12)).padStart(2, '0')}-${String(1 + (n % 27)).padStart(2, '0')}`;
  return parsePost(`post-${n}`, `---\ntitle: "Post ${n}"\ndescription: "The words of post ${n}."\ndate: ${day}\n---\n\nBody of post ${n}.\n`);
}

test('the Markdown subset escapes every character and keeps one h1 for the page', () => {
  const { html, headings, firstParagraph } = renderMarkdown([
    '# A heading',
    '',
    'Text with <script>alert(1)</script>, a [link](https://example.com/a?b=1&c=2), a [bad link](javascript:void) and `code <b>`.',
    '',
    '## A heading',
    '',
    '```ts',
    'const a = "<x>" && 1;',
    '```',
    '',
    '| Name | Value |',
    '|---|---:|',
    '| `a|b` | 2 |',
    '',
    '![A picture](/brand/blog/scenarios/05-tab-library.png "Its caption")',
    '',
    '- one',
    '- two',
  ].join('\n'), { origin: ORIGIN });
  assert.doesNotMatch(html, /<script|<h1/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<a href="https:\/\/example.com\/a\?b=1&amp;c=2" target="_blank" rel="noopener">link<\/a>/);
  assert.match(html, /, a bad link and <code>/);
  assert.match(html, /<code>code &lt;b&gt;<\/code>/);
  assert.deepEqual(headings.map((h) => `${h.level} ${h.id}`), ['2 a-heading', '2 a-heading-2']);
  assert.match(html, /<pre tabindex="0" data-language="ts"><code>const a = &quot;&lt;x&gt;&quot; &amp;&amp; 1;<\/code><\/pre>/);
  assert.match(html, /<div class="bl-table"[^>]*><table>/);
  assert.match(html, /<td><code>a\|b<\/code><\/td><td style="text-align:right">2<\/td>/);
  assert.match(html, /<figure class="bl-figure"><img src="\/brand\/blog\/scenarios\/05-tab-library.png" alt="A picture" loading="lazy" decoding="async"><figcaption data-text="other">Its caption<\/figcaption><\/figure>/);
  assert.match(html, /<ul class="bl-list"><li data-text="body">one<\/li><li data-text="body">two<\/li><\/ul>/);
  assert.match(firstParagraph, /^Text with <script>/);
});

test('every heading id on a post page is its own: repeated words, a numbered heading, a quoted heading and the page\'s ids', () => {
  const { headings } = renderMarkdown(['## Results', '## Results', '## Results 2', '> ## Results', '## SP title', '## Main content'].join('\n\n'), { origin: ORIGIN });
  const ids = headings.map((h) => h.id);
  assert.deepEqual(ids, ['results', 'results-2', 'results-2-2', 'sp-title-2', 'main-content-2']);
  const all = renderMarkdown(['## Results', '## Results', '## Results 2', '> ## Results'].join('\n\n'), { origin: ORIGIN }).html;
  const written = [...all.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(written).size, written.length, `ids ${written.join(', ')} are all different`);
});

test('front matter reads quoted values, lists on one line and lists of lines', () => {
  const { data, body } = splitFrontMatter('---\ntitle: "A: title"\ntags: [a, b]\nfurther:\n  - "One | https://a.example"\n---\nBody\n');
  assert.deepEqual(data, { title: 'A: title', tags: ['a', 'b'], further: ['One | https://a.example'] });
  assert.equal(body, 'Body\n');
});

test('a post without a title, a description or a day fails with its name and the field', () => {
  assert.throws(() => parsePost('a-post', '---\ndescription: "d"\ndate: 2026-12-08\n---\nx'), /a-post: no title/);
  assert.throws(() => parsePost('a-post', '---\ntitle: "t"\ndate: 2026-12-08\n---\nx'), /a-post: no description/);
  assert.throws(() => parsePost('a-post', '---\ntitle: "t"\ndescription: "d"\ndate: 8 Dec\n---\nx'), /a-post: date 8 Dec/);
  assert.throws(() => parsePost('A_Post', '---\ntitle: "t"\ndescription: "d"\ndate: 2026-12-08\n---\nx'), /file name/);
  assert.throws(() => parsePost('a-post', '---\ntitle: "t"\ndescription: "d"\ndate: 2026-12-08\nfurther:\n  - "No address"\n---\nx'), /further/);
  assert.throws(() => parsePost('a-post', '---\ntitle: "t"\ndescription: "d"\ndate: 2026-12-08\nfurther:\n  - "A site | https://"\n---\nx'), /further/);
  assert.throws(() => parsePost('a-post', '---\ntitle: "t"\ndescription: "d"\ndate: 2026-13-08\n---\nx'), /a-post: date 2026-13-08/);
  assert.throws(() => parsePost('a-post', '---\ntitle: "t"\ndescription: "d"\ndate: 2026-12-08\nupdated: 2026-02-30\n---\nx'), /a-post: updated 2026-02-30/);
  assert.equal(isDay('2028-02-29'), true);
  assert.equal(isDay('2026-02-29'), false);
  assert.equal(isDay('2026-04-31'), false);
  const linked = parsePost('a-post', '---\ntitle: "t"\ndescription: "d"\ndate: 2026-12-08\nfurther:\n  - "A post | https://agentos.sh/blog/a"\n---\nx');
  assert.deepEqual(linked.further, [{ title: 'A post', href: 'https://agentos.sh/blog/a', host: 'agentos.sh' }]);
});

test('an address under /blog names the list, a page of it, a post, the feed or a redirect', () => {
  assert.deepEqual(blogRequestAt('/blog', ''), { kind: 'index', page: 1 });
  assert.deepEqual(blogRequestAt('/blog', '?page=3'), { kind: 'index', page: 3 });
  assert.deepEqual(blogRequestAt('/blog', '?page=1'), { kind: 'redirect', location: '/blog' });
  assert.deepEqual(blogRequestAt('/blog', '?page=-2'), { kind: 'redirect', location: '/blog' });
  assert.deepEqual(blogRequestAt('/blog', '?page=02'), { kind: 'redirect', location: '/blog?page=2' });
  assert.deepEqual(blogRequestAt('/blog', '?page=12345'), { kind: 'redirect', location: '/blog' });
  assert.deepEqual(blogRequestAt('/blog/', ''), { kind: 'redirect', location: '/blog' });
  assert.deepEqual(blogRequestAt('/blog/a-post', ''), { kind: 'post', slug: 'a-post' });
  assert.deepEqual(blogRequestAt('/blog/a-post/', ''), { kind: 'redirect', location: '/blog/a-post' });
  assert.deepEqual(blogRequestAt('/blog/feed.xml', ''), { kind: 'feed' });
  assert.deepEqual(blogRequestAt('/blog/%2F%2Fevil.example', ''), { kind: 'post', slug: '' });
  assert.equal(blogRequestAt('/blogs', ''), null);
  assert.equal(blogRequestAt('/about', ''), null);
});

test('the pager shows only past one page: Previous, numbered keys, Next and a field to jump to a page', () => {
  assert.equal(pagerHtml(1, 1), '');
  const pager = pagerHtml(2, 3);
  assert.match(pager, /<a class="bl-page bl-step" href="\/blog" rel="prev">Previous<\/a>/);
  assert.match(pager, /<a class="bl-page" href="\/blog\?page=2" aria-current="page">2<\/a>/);
  assert.match(pager, /<a class="bl-page bl-step" href="\/blog\?page=3" rel="next">Next<\/a>/);
  assert.match(pager, /<form class="bl-jump" action="\/blog" method="get">[\s\S]*<input id="bl-jump-page" name="page" type="number"[^>]* max="3" value="2" required>/);
  assert.match(pagerHtml(1, 3), /<span class="bl-page bl-step" aria-disabled="true">Previous<\/span>/);
});

test('a list of more than ten posts pages them newest first, with the page in the address and the head', () => {
  const posts = Array.from({ length: POSTS_PER_PAGE + 2 }, (_, n) => fakePost(n)).sort((a, b) => b.date.localeCompare(a.date));
  const first = blogIndexHtml(posts, 1, { version: 'test' });
  const second = blogIndexHtml(posts, 2, { version: 'test' });
  assert.equal([...first.matchAll(/<li class="bl-item">/g)].length, POSTS_PER_PAGE);
  assert.equal([...second.matchAll(/<li class="bl-item">/g)].length, 2);
  assert.match(first, /<link rel="next" href="https:\/\/paracosm.agentos.sh\/blog\?page=2">/);
  assert.match(second, /<link rel="canonical" href="https:\/\/paracosm.agentos.sh\/blog\?page=2">/);
  assert.match(second, /<link rel="prev" href="https:\/\/paracosm.agentos.sh\/blog">/);
  assert.match(second, /<h1 class="sp-title" id="sp-title" data-text="heading">Paracosm blog, page 2<\/h1>/);
  const days = [...first.matchAll(/<time datetime="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(days, [...days].sort().reverse(), 'newest first');
});

test('a long post shows a table of contents of its h2 headings; a short one shows none', () => {
  const four = [1, 2, 3, 4].map((n) => ({ level: 2 as const, id: `h${n}`, text: `Heading ${n}` }));
  assert.match(tocHtml(four), /<a href="#h4">Heading 4<\/a>/);
  assert.equal(tocHtml(four.slice(0, 3)), '');
});

test('the posts in the repository parse, with a description of 140 to 160 characters and the sitemap listing each', () => {
  assert.ok(POSTS && POSTS.length >= 2, 'the blog has its posts');
  const sitemap = readFileSync(join(root, 'src', 'dashboard', 'public', 'sitemap.xml'), 'utf8');
  const lastmod = (loc: string) => sitemap.match(new RegExp(`<loc>${escapeRegExp(loc)}</loc>\\s*<lastmod>([^<]+)</lastmod>`))?.[1];
  for (const post of POSTS) {
    assert.ok(post.description.length >= 140 && post.description.length <= 160, `${post.slug}: its description is ${post.description.length} characters`);
    assert.equal(lastmod(`${ORIGIN}/blog/${post.slug}`), post.updated, `${post.slug}: the sitemap carries its updated day`);
    assert.ok(post.related.length > 0 || post.further.length > 0, `${post.slug}: it links related posts`);
  }
  const newest = POSTS.map((post) => post.updated).sort().at(-1);
  assert.equal(lastmod(`${ORIGIN}/blog`), newest, 'the sitemap carries the newest post\'s day for /blog');
  const listed = [...sitemap.matchAll(/<loc>https:\/\/paracosm\.agentos\.sh\/blog\/([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
  assert.deepEqual(listed, POSTS.map((post) => post.slug).sort(), 'the sitemap lists exactly the posts');
});

test('a picture served from /brand/ gets its width and height from its file', () => {
  assert.deepEqual(pictureSize(join(root, 'assets', 'blog', 'scenarios', '05-tab-library.png')), { width: 2940, height: 1400 });
  assert.equal(pictureSize(join(root, 'assets', 'no-such-picture.png')), null);
  const withFigure = POSTS?.find((post) => post.html.includes('<figure'));
  assert.ok(withFigure, 'a post has a figure');
  assert.match(withFigure.html, /<img src="\/brand\/blog\/scenarios\/[^"]+\.png" width="2940" height="1400" alt=/);
});

test('/blog answers 200 with one h1, its canonical link, its posts newest first and Blog structured data that parses', () => {
  const { status, type, body } = answer('/blog');
  assert.equal(status, 200);
  assert.match(type, /^text\/html/);
  assert.equal([...body.matchAll(/<h1\b/g)].length, 1);
  assert.match(body, /<link rel="canonical" href="https:\/\/paracosm.agentos.sh\/blog">/);
  assert.match(body, /<link rel="alternate" type="application\/atom\+xml" title="Paracosm blog" href="\/blog\/feed.xml">/);
  assert.equal(attribute(body, /<title>([^<]+)<\/title>/), BLOG_WORDS.title);
  const [blog] = structuredData(body);
  assert.equal(blog['@type'], 'Blog');
  const listed = [...body.matchAll(/<h2 class="bl-item-title" id="post-([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(listed, POSTS!.slice(0, POSTS_PER_PAGE).map((post) => post.slug));
  // The pager shows only once there are more posts than one page holds.
  if (POSTS!.length > POSTS_PER_PAGE) assert.match(body, /class="bl-pager"/);
  else assert.doesNotMatch(body, /class="bl-pager"/);
  assert.match(body, /<header class="sh-bar" role="banner" data-page="blog"/);
});

test('each post answers 200 as one article with its head, its structured data and its related posts', () => {
  for (const post of POSTS!) {
    const path = `/blog/${post.slug}`;
    const { status, body } = answer(path);
    assert.equal(status, 200, path);
    const h1s = [...body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)];
    assert.equal(h1s.length, 1, `${path}: one h1`);
    assert.match(body, new RegExp(`<link rel="canonical" href="${ORIGIN}${path}">`));
    assert.match(body, new RegExp(`<meta property="og:url" content="${ORIGIN}${path}">`));
    assert.match(body, /<meta property="og:type" content="article">/);
    assert.match(body, /<meta name="twitter:card" content="summary_large_image">/);
    assert.match(body, new RegExp(`<meta property="article:published_time" content="${post.date}">`));
    const description = attribute(body, /<meta name="description" content="([^"]+)">/);
    assert.ok(description.length >= 140 && description.length <= 170, `${path}: description of ${description.length}`);
    const data = structuredData(body);
    const posting = data.find((block) => block['@type'] === 'BlogPosting');
    const crumbs = data.find((block) => block['@type'] === 'BreadcrumbList');
    assert.ok(posting, `${path}: BlogPosting`);
    assert.equal(posting.headline, post.title);
    assert.equal(posting.datePublished, post.date);
    assert.equal(posting.dateModified, post.updated);
    assert.equal(posting.url, `${ORIGIN}${path}`);
    assert.ok(crumbs, `${path}: BreadcrumbList`);
    assert.deepEqual((crumbs.itemListElement as Array<{ item: string }>).map((item) => item.item), [`${ORIGIN}/`, `${ORIGIN}/blog`, `${ORIGIN}${path}`]);
    for (const slug of post.related) assert.match(body, new RegExp(`<a href="/blog/${slug}">`), `${path} links ${slug}`);
    for (const link of post.further) assert.ok(body.includes(`href="${link.href}"`), `${path} links ${link.href}`);
    assert.match(body, /<a class="sh-key" data-fold-key="blog" href="\/blog" aria-current="page">/, `${path}: the Blog key carries the page's mark`);
    assert.deepEqual(answer(`${path}/`), { ...answer(`${path}/`), status: 301, location: path });
  }
});

test('the blog\'s other addresses redirect to the one address, and a post that is not there answers 404', () => {
  assert.equal(answer('/blog/').status, 301);
  assert.equal(answer('/blog/').location, '/blog');
  assert.equal(answer('/blog?page=1').location, '/blog');
  assert.equal(answer('/blog?page=zero').location, '/blog');
  assert.equal(answer(PAST_LAST).status, 301, 'a page past the last answers the last page\'s address');
  assert.equal(answer(PAST_LAST).location, pageHref(pageCount(POSTS!)));
  assert.equal(answer('/blog/no-such-post').status, 404);
  assert.equal(answer('/blog/Bad_Slug').status, 404);
});

test('/blog/feed.xml is an Atom feed with an entry for each post', () => {
  const { status, type, body } = answer('/blog/feed.xml');
  assert.equal(status, 200);
  assert.match(type, /^application\/atom\+xml/);
  assert.match(body, /^<\?xml version="1.0" encoding="utf-8"\?>\n<feed xmlns="http:\/\/www.w3.org\/2005\/Atom">/);
  for (const post of POSTS!.slice(0, 20)) {
    assert.ok(body.includes(`<id>${ORIGIN}/blog/${post.slug}</id>`), post.slug);
    // A reader resolves the post's links and pictures against the post's own address.
    assert.ok(body.includes(`<content type="html" xml:base="${ORIGIN}/blog/${post.slug}">`), `${post.slug}: xml:base`);
  }
  assert.equal(blogFeedXml(POSTS!), body);
});

test('the header carries Blog after About and the foot links Blog before About', () => {
  const html = answer('/blog').body;
  const row = html.slice(html.indexOf('<div class="sh-keys"'), html.indexOf('</div>', html.indexOf('<div class="sh-keys"')));
  const labels = [...row.matchAll(/<span class="sh-label"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(labels, ['Run', 'Watch', 'Studio', 'Visualization', 'Library', 'Docs', 'About', 'Blog', 'More']);
  const labelsInFoot = FOOT_LINKS.map((link) => link.label);
  assert.equal(labelsInFoot.indexOf('Blog') + 1, labelsInFoot.indexOf('About'));
  assert.equal(FOOT_LINKS.find((link) => link.label === 'Blog')?.href, '/blog');
});

test('a visit to the blog\'s list or to a post counts under its own path; the feed and an unknown post do not', () => {
  const first = POSTS![0];
  assert.equal(isBlogPage('/blog', POSTS), true);
  assert.equal(countedPage('/blog'), '/blog');
  assert.equal(countedPage(`/blog/${first.slug}`), `/blog/${first.slug}`);
  for (const path of ['/blog/feed.xml', '/blog/no-such-post', '/blog/', '/blogs']) assert.equal(countedPage(path), null, path);
  // An install with no posts counts none of the blog's paths: it sends them to the hosted blog.
  assert.equal(isBlogPage('/blog', null), false);
});
