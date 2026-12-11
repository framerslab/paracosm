/**
 * The site's blog: the list of posts at /blog, each post at /blog/<slug>
 * and the Atom feed at /blog/feed.xml.
 *
 * Posts are Markdown files with front matter in src/server/blog/posts/,
 * one file a post, its name the post's address (`<slug>.md`). The folder
 * ships to the hosted server with src/ (the deploy copies src/), and the
 * npm package carries none of it: on an install the server sends /blog and
 * every address under it to the hosted blog, as it sends /docs to the
 * hosted reference.
 *
 * Each page is the site's other pages' look: the landing page's stylesheet
 * (assets/landing.css) and the blog's own (assets/blog.css), with one small
 * script that sorts a post's tables (assets/blog.js), under the one
 * header (assets/site-header.js) and over the one foot
 * (src/server/site-footer-links.ts). A post's head carries its title,
 * description, canonical link, Open Graph and Twitter cards, and
 * BlogPosting and BreadcrumbList structured data; the list's head carries
 * Blog structured data naming its posts. The sitemap
 * (src/dashboard/public/sitemap.xml) lists /blog and each post, with the
 * post's updated day as its lastmod (tests/cli/server-app-blog.test.ts
 * holds the two together).
 */
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { siteHeaderHtml, siteLookScript, siteSkipHtml } from '../../../assets/site-header.js';
import { siteFootHtml } from '../site-footer-links.js';
import { escapeHtml, renderMarkdown, splitFrontMatter, type Heading } from './markdown.js';

/** The site's address, which every canonical link names. */
export const BLOG_ORIGIN = 'https://paracosm.agentos.sh';
/** The blog's address on the site. */
export const BLOG_PATH = '/blog';
/** The feed's address on the site. */
export const BLOG_FEED_PATH = '/blog/feed.xml';
/** Where an install without the posts sends the blog's addresses. */
export const HOSTED_BLOG = `${BLOG_ORIGIN}${BLOG_PATH}`;
/** How many posts a page of the list holds; the pager shows once there are more. */
export const POSTS_PER_PAGE = 10;
/** How many posts the feed carries, newest first. */
export const FEED_SIZE = 20;
/** Words a minute for a post's reading time. */
const WORDS_PER_MINUTE = 230;
/** A post with at least this many h2 headings shows a table of contents. */
const TOC_FROM = 4;

/** The folder the posts are read from: src/server/blog/posts/, from this file in src/ or in dist/. */
export const POSTS_DIR = fileURLToPath(new URL('../../../src/server/blog/posts/', import.meta.url));
/** The folder the site serves at /brand/, where a post's pictures are. */
const ASSETS_DIR = fileURLToPath(new URL('../../../assets/', import.meta.url));

const SOCIAL_IMAGE = `${BLOG_ORIGIN}/brand/social/paracosm-social-1200x630.png`;
const PUBLISHER = { '@id': `${BLOG_ORIGIN}/#publisher` };

/** The blog's own words. */
export const BLOG_WORDS = Object.freeze({
  title: 'Paracosm blog: digital twin and multi-agent simulation notes',
  description: 'Posts from the team behind Paracosm: digital twin playtesting, LLM multi-agent simulation runs, the code behind each run and what each run cannot show.',
  h1: 'Paracosm blog',
  lead: 'Notes from the team that builds Paracosm. Each post names the run it comes from, the day it ran, what it cost and what it cannot show, with the code that ran it.',
  empty: 'There are no posts yet.',
  feed: 'Atom feed',
});

/** A link to a related post on another site, from a post's `further` list, with the site's host name. */
export interface FurtherLink { title: string; href: string; host: string }

/** One post, read from its file. */
export interface BlogPost {
  slug: string;
  title: string;
  description: string;
  /** The day it was published, YYYY-MM-DD. */
  date: string;
  /** The day its text last changed, YYYY-MM-DD: its date when it has not changed. */
  updated: string;
  author: string;
  tags: string[];
  /** Slugs of related posts on this blog. */
  related: string[];
  /** Related posts on other sites. */
  further: FurtherLink[];
  /** The share picture's address on the site, or a full address; the site's share card when none. */
  image: string | null;
  imageAlt: string | null;
  html: string;
  headings: Heading[];
  words: number;
  /** Reading time in whole minutes, at least 1. */
  minutes: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Whether a day is written YYYY-MM-DD and is a day of the calendar (no 31 April, no 29 February outside a leap year). */
export function isDay(value: string): boolean {
  if (!DAY.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function text(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value : '';
}

function list(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value;
  return typeof value === 'string' && value ? value.split(',').map((part) => part.trim()).filter(Boolean) : [];
}

/**
 * One post from its file's text and its slug. Throws when a field the pages
 * need is missing or malformed, naming the file's slug and the field, so a
 * broken post fails the tests rather than the page.
 */
export function parsePost(slug: string, source: string): BlogPost {
  if (!SLUG.test(slug)) throw new Error(`blog: ${slug}: a post's file name is lower-case words joined by dashes`);
  const { data, body } = splitFrontMatter(source);
  const title = text(data.title);
  const description = text(data.description);
  const date = text(data.date);
  const updated = text(data.updated) || date;
  if (!title) throw new Error(`blog: ${slug}: no title`);
  if (!description) throw new Error(`blog: ${slug}: no description`);
  if (!isDay(date)) throw new Error(`blog: ${slug}: date ${date || '(none)'} is not a day written YYYY-MM-DD`);
  if (!isDay(updated) || updated < date) throw new Error(`blog: ${slug}: updated ${updated} is not a day on or after ${date}`);
  const further = list(data.further).map((entry) => {
    const at = entry.lastIndexOf('|');
    const href = at === -1 ? '' : entry.slice(at + 1).trim();
    let url: URL | null = null;
    try { url = new URL(href); } catch { url = null; }
    if (!url || url.protocol !== 'https:' || !url.hostname.includes('.') || !entry.slice(0, at).trim()) {
      throw new Error(`blog: ${slug}: further "${entry}" is not "Title | https://address"`);
    }
    return { title: entry.slice(0, at).trim(), href: url.href, host: url.hostname };
  });
  const rendered = renderMarkdown(body, { origin: BLOG_ORIGIN });
  return {
    slug,
    title,
    description,
    date,
    updated,
    author: text(data.author) || 'Frame.dev',
    tags: list(data.tags),
    related: list(data.related),
    further,
    image: text(data.image) || null,
    imageAlt: text(data.imageAlt) || null,
    html: withPictureSizes(rendered.html),
    headings: rendered.headings,
    words: rendered.words,
    minutes: Math.max(1, Math.ceil(rendered.words / WORDS_PER_MINUTE)),
  };
}

/**
 * A PNG's or GIF's width and height from the first bytes of its file, or
 * null for another kind of file or one that cannot be read.
 */
export function pictureSize(file: string): { width: number; height: number } | null {
  let fd: number | null = null;
  try {
    fd = openSync(file, 'r');
    const head = Buffer.alloc(24);
    const read = readSync(fd, head, 0, 24, 0);
    if (read >= 24 && head.readUInt32BE(0) === 0x89504e47) return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
    if (read >= 10 && head.toString('latin1', 0, 4) === 'GIF8') return { width: head.readUInt16LE(6), height: head.readUInt16LE(8) };
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== null) closeSync(fd);
  }
}

/**
 * A post's markup with each picture served from /brand/ given its width and
 * height, so the page keeps the picture's room before it loads and the text
 * under it does not move.
 */
export function withPictureSizes(html: string, assetsDir: string = ASSETS_DIR): string {
  const root = assetsDir.replace(/\/?$/, '/');
  return html.replace(/<img src="\/brand\/([^"?#]+)"/g, (whole, path: string) => {
    if (path.split('/').includes('..')) return whole;
    const size = pictureSize(`${root}${path}`);
    return size ? `${whole} width="${size.width}" height="${size.height}"` : whole;
  });
}

/** Posts newest first; posts of one day by title. */
function newestFirst(a: BlogPost, b: BlogPost): number {
  return b.date.localeCompare(a.date) || a.title.localeCompare(b.title);
}

/**
 * Every post in a folder, newest first, or null when the folder is not
 * there (an npm install). A related slug that names no post is dropped.
 */
export function readPosts(dir: string = POSTS_DIR): BlogPost[] | null {
  if (!existsSync(dir)) return null;
  const posts = readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .map((name) => parsePost(name.slice(0, -3), readFileSync(`${dir.replace(/\/?$/, '/')}${name}`, 'utf8')))
    .sort(newestFirst);
  const slugs = new Set(posts.map((post) => post.slug));
  for (const post of posts) post.related = post.related.filter((slug) => slug !== post.slug && slugs.has(slug));
  return posts;
}

let cached: { dir: string; posts: BlogPost[] | null } | null = null;

/** The posts the server serves, read once a process: posts change only with a deploy. */
export function servedPosts(dir: string = POSTS_DIR): BlogPost[] | null {
  if (cached?.dir !== dir) cached = { dir, posts: readPosts(dir) };
  return cached.posts;
}

/** What a request to the blog asks for. */
export type BlogRequest =
  | { kind: 'index'; page: number }
  | { kind: 'post'; slug: string }
  | { kind: 'feed' }
  | { kind: 'redirect'; location: string };

/**
 * What an address under /blog asks for, or null for an address outside
 * the blog. `/blog/` and `/blog/<slug>/` answer a redirect to the address
 * without the slash; a page of the list is `/blog?page=N`, and page 1 is
 * `/blog`. Nothing else of the request goes into a redirect's address.
 */
export function blogRequestAt(pathname: string, search: string): BlogRequest | null {
  if (pathname !== BLOG_PATH && !pathname.startsWith(`${BLOG_PATH}/`)) return null;
  if (pathname === `${BLOG_PATH}/`) return { kind: 'redirect', location: BLOG_PATH };
  if (pathname === BLOG_FEED_PATH) return { kind: 'feed' };
  if (pathname === BLOG_PATH) {
    const asked = new URLSearchParams(search).get('page');
    if (asked === null) return { kind: 'index', page: 1 };
    const page = /^\d{1,4}$/.test(asked) ? Number(asked) : NaN;
    if (!Number.isFinite(page) || page <= 1) return { kind: 'redirect', location: BLOG_PATH };
    // A page written with leading zeros answers the page's one address.
    if (asked !== String(page)) return { kind: 'redirect', location: pageHref(page) };
    return { kind: 'index', page };
  }
  const rest = pathname.slice(BLOG_PATH.length + 1);
  const slug = rest.endsWith('/') ? rest.slice(0, -1) : rest;
  if (!SLUG.test(slug)) return { kind: 'post', slug: '' };
  if (rest.endsWith('/')) return { kind: 'redirect', location: `${BLOG_PATH}/${slug}` };
  return { kind: 'post', slug };
}

/** How many pages the list has: at least 1. */
export function pageCount(posts: readonly BlogPost[]): number {
  return Math.max(1, Math.ceil(posts.length / POSTS_PER_PAGE));
}

/** The address of a page of the list. */
export function pageHref(page: number): string {
  return page <= 1 ? BLOG_PATH : `${BLOG_PATH}?page=${page}`;
}

/** A day as the pages write it: "8 December 2026". */
export function dayWords(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const month = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1];
  return `${d} ${month} ${y}`;
}

/** A full address for a picture a post names by its path on the site. */
function absolute(address: string): string {
  return /^https?:\/\//.test(address) ? address : `${BLOG_ORIGIN}${address.startsWith('/') ? '' : '/'}${address}`;
}

/** Structured data as a script's text, safe inside the page. */
function jsonLd(value: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(value).replace(/</g, '\\u003c')}</script>`;
}

/** What a blog page is written with. */
export interface BlogPageContext {
  /** The package version, for the asset addresses. */
  version: string;
}

function assetLinks(version: string): string {
  const v = encodeURIComponent(version);
  return `<link rel="preload" href="/brand/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link href="/brand/fonts/fonts.css" rel="stylesheet">
<link rel="stylesheet" href="/brand/landing.css?v=${v}">
<link rel="stylesheet" href="/brand/site-header.css?v=${v}">
<link rel="stylesheet" href="/brand/blog.css?v=${v}">
<script type="module">
  import { mountSiteHeader } from '/brand/site-header.js?v=${v}';
  const bar = document.querySelector('.sh-bar'); if (bar) mountSiteHeader(bar);
</script>
<script type="module" src="/brand/blog.js?v=${v}"></script>`;
}

interface Head {
  title: string;
  description: string;
  url: string;
  type: 'website' | 'article';
  image: string;
  imageAlt?: string;
  schema: unknown[];
  extra?: string;
}

function page(head: Head, main: string, ctx: BlogPageContext): string {
  const title = escapeHtml(head.title);
  const description = escapeHtml(head.description);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="author" content="Frame">
<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">
<link rel="canonical" href="${escapeHtml(head.url)}">
<link rel="alternate" type="application/atom+xml" title="Paracosm blog" href="${BLOG_FEED_PATH}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:type" content="${head.type}">
<meta property="og:url" content="${escapeHtml(head.url)}">
<meta property="og:site_name" content="Paracosm by AgentOS">
<meta property="og:image" content="${escapeHtml(head.image)}">
${head.imageAlt ? `<meta property="og:image:alt" content="${escapeHtml(head.imageAlt)}">\n` : ''}${head.extra ?? ''}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${escapeHtml(head.image)}">
<meta name="theme-color" content="#0a0806">
${siteLookScript('blog')}
<link rel="icon" href="/favicon.png" sizes="32x32">
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
${head.schema.map(jsonLd).join('\n')}
${assetLinks(ctx.version)}
</head>
<body class="sp-body bl-body">
${siteSkipHtml('sp-title')}
${siteHeaderHtml({ page: 'blog' })}
<main id="main-content" class="sp-main bl-main">
${main}
</main>
${siteFootHtml({ choices: 'control' })}
</body>
</html>
`;
}

/** A post's line of facts: its author, its day, its updated day when it changed, and its reading time. */
function metaLine(post: BlogPost, withAuthor: boolean): string {
  const parts = [
    ...(withAuthor ? [`By ${escapeHtml(post.author)}`] : []),
    `<time datetime="${post.date}">${dayWords(post.date)}</time>`,
    ...(post.updated !== post.date ? [`Updated <time datetime="${post.updated}">${dayWords(post.updated)}</time>`] : []),
    `${post.minutes} min read`,
  ];
  return parts.join(' · ');
}

/**
 * The list's pager: Previous, a key for each page, Next, then "Page N of M"
 * and a field to jump to a page, which works with no script (a form sent
 * to /blog). The open page's key is marked as the page. Absent with one page.
 */
export function pagerHtml(current: number, pages: number): string {
  if (pages <= 1) return '';
  const key = (n: number) => n === current
    ? `<li><a class="bl-page" href="${pageHref(n)}" aria-current="page">${n}</a></li>`
    : `<li><a class="bl-page" href="${pageHref(n)}">${n}</a></li>`;
  const previous = current > 1
    ? `<a class="bl-page bl-step" href="${pageHref(current - 1)}" rel="prev">Previous</a>`
    : '<span class="bl-page bl-step" aria-disabled="true">Previous</span>';
  const next = current < pages
    ? `<a class="bl-page bl-step" href="${pageHref(current + 1)}" rel="next">Next</a>`
    : '<span class="bl-page bl-step" aria-disabled="true">Next</span>';
  const numbers = Array.from({ length: pages }, (_, index) => key(index + 1)).join('');
  return `<nav class="bl-pager" aria-label="Pages of posts" data-text="other">
  ${previous}
  <ol class="bl-pages" role="list">${numbers}</ol>
  ${next}
  <form class="bl-jump" action="${BLOG_PATH}" method="get">
    <span class="bl-of">Page ${current} of ${pages}</span>
    <label for="bl-jump-page">Go to page</label>
    <input id="bl-jump-page" name="page" type="number" inputmode="numeric" min="1" max="${pages}" value="${current}" required>
    <button type="submit">Go</button>
  </form>
</nav>`;
}

/** The list of posts at /blog: page `page` of it, newest first. */
export function blogIndexHtml(posts: readonly BlogPost[], pageNumber: number, ctx: BlogPageContext): string {
  const pages = pageCount(posts);
  const current = Math.min(Math.max(1, pageNumber), pages);
  const shown = posts.slice((current - 1) * POSTS_PER_PAGE, current * POSTS_PER_PAGE);
  const url = `${BLOG_ORIGIN}${pageHref(current)}`;
  const items = shown.map((post) => `<li class="bl-item">
        <article aria-labelledby="post-${post.slug}">
          <h2 class="bl-item-title" id="post-${post.slug}" data-text="heading"><a href="${BLOG_PATH}/${post.slug}">${escapeHtml(post.title)}</a></h2>
          <p class="bl-meta" data-text="other">${metaLine(post, false)}</p>
          <p class="bl-excerpt" data-text="body">${escapeHtml(post.description)}</p>
        </article>
      </li>`).join('\n      ');
  const listing = posts.length === 0
    ? `<p class="bl-empty" data-text="body">${BLOG_WORDS.empty} Read the <a href="/docs">docs</a> or try the <a href="/sim">demo</a>.</p>`
    : `<ol class="bl-items" role="list">
      ${items}
    </ol>
    ${pagerHtml(current, pages)}`;
  const main = `<section class="lp-sec sp-head" aria-labelledby="sp-title">
  <div class="lp-sec-col">
    <h1 class="sp-title" id="sp-title" data-text="heading">${BLOG_WORDS.h1}${current > 1 ? `, page ${current}` : ''}</h1>
    <p class="lp-sec-lead" data-text="body">${BLOG_WORDS.lead}</p>
    <p class="bl-feed" data-text="other"><a href="${BLOG_FEED_PATH}">${BLOG_WORDS.feed}</a></p>
  </div>
</section>
<section class="lp-sec bl-index" aria-label="Posts">
  <div class="lp-sec-col">
    ${listing}
  </div>
</section>`;
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    '@id': `${BLOG_ORIGIN}${BLOG_PATH}#blog`,
    name: BLOG_WORDS.title,
    description: BLOG_WORDS.description,
    url,
    inLanguage: 'en',
    isPartOf: { '@id': `${BLOG_ORIGIN}/#website` },
    publisher: PUBLISHER,
    blogPost: shown.map((post) => ({
      '@type': 'BlogPosting',
      headline: post.title,
      url: `${BLOG_ORIGIN}${BLOG_PATH}/${post.slug}`,
      datePublished: post.date,
      dateModified: post.updated,
    })),
  };
  const relLinks = [
    current > 1 ? `<link rel="prev" href="${BLOG_ORIGIN}${pageHref(current - 1)}">` : '',
    current < pages ? `<link rel="next" href="${BLOG_ORIGIN}${pageHref(current + 1)}">` : '',
  ].filter(Boolean).map((tag) => `${tag}\n`).join('');
  return page({
    title: current > 1 ? `${BLOG_WORDS.title}, page ${current}` : BLOG_WORDS.title,
    description: current > 1 ? `Page ${current} of ${pages}. ${BLOG_WORDS.description}` : BLOG_WORDS.description,
    url,
    type: 'website',
    image: SOCIAL_IMAGE,
    schema: [schema],
    extra: relLinks,
  }, main, ctx);
}

/** The table of contents of a long post: its h2 headings, each a link to its place. Empty for a short post. */
export function tocHtml(headings: readonly Heading[]): string {
  const top = headings.filter((heading) => heading.level === 2);
  if (top.length < TOC_FROM) return '';
  return `<nav class="bl-toc" aria-labelledby="bl-toc-title">
      <h2 class="bl-toc-title" id="bl-toc-title" data-text="heading">On this page</h2>
      <ol role="list">${top.map((heading) => `<li data-text="other"><a href="#${heading.id}">${escapeHtml(heading.text)}</a></li>`).join('')}</ol>
    </nav>`;
}

/** One post's page at /blog/<slug>. */
export function blogPostHtml(post: BlogPost, posts: readonly BlogPost[], ctx: BlogPageContext): string {
  const url = `${BLOG_ORIGIN}${BLOG_PATH}/${post.slug}`;
  const image = post.image ? absolute(post.image) : SOCIAL_IMAGE;
  const related = post.related.map((slug) => posts.find((other) => other.slug === slug)).filter((other): other is BlogPost => !!other);
  const relatedItems = [
    ...related.map((other) => `<li data-text="body"><a href="${BLOG_PATH}/${other.slug}">${escapeHtml(other.title)}</a></li>`),
    ...post.further.map((link) => `<li data-text="body"><a href="${escapeHtml(link.href)}" target="_blank" rel="noopener">${escapeHtml(link.title)}</a> <span class="bl-site" data-text="other">${escapeHtml(link.host)}</span></li>`),
  ];
  const tags = post.tags.length > 0
    ? `<ul class="bl-tags" role="list" aria-label="Tags">${post.tags.map((tag) => `<li data-text="other">${escapeHtml(tag)}</li>`).join('')}</ul>`
    : '';
  const toc = tocHtml(post.headings);
  const main = `<article class="bl-article" aria-labelledby="sp-title">
<section class="lp-sec sp-head">
  <div class="lp-sec-col">
    <h1 class="sp-title" id="sp-title" data-text="heading">${escapeHtml(post.title)}</h1>
    <p class="lp-sec-lead" data-text="body">${escapeHtml(post.description)}</p>
    <p class="bl-meta" data-text="other">${metaLine(post, true)}</p>
    ${tags}
  </div>
</section>
<section class="lp-sec bl-post" aria-label="The post">
  <div class="lp-sec-col bl-layout${toc ? ' bl-has-toc' : ''}">
    ${toc}
    <div class="bl-text">
${post.html}
    </div>
  </div>
</section>
<section class="lp-sec bl-more" aria-labelledby="bl-more-title">
  <div class="lp-sec-col">
    <h2 class="lp-h2" id="bl-more-title" data-text="heading">${relatedItems.length > 0 ? 'Related posts' : 'More from the blog'}</h2>
    ${relatedItems.length > 0 ? `<ul class="bl-related" role="list">${relatedItems.join('')}</ul>` : ''}
    <p class="bl-all" data-text="body"><a href="${BLOG_PATH}">All posts</a> · <a href="${BLOG_FEED_PATH}">${BLOG_WORDS.feed}</a></p>
  </div>
</section>
</article>`;
  const posting = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': `${url}#post`,
    headline: post.title,
    description: post.description,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    datePublished: post.date,
    dateModified: post.updated,
    author: { '@type': 'Organization', name: post.author, url: 'https://frame.dev' },
    publisher: PUBLISHER,
    image: [image],
    inLanguage: 'en',
    wordCount: post.words,
    ...(post.tags.length > 0 && { keywords: post.tags.join(', ') }),
    isPartOf: { '@id': `${BLOG_ORIGIN}${BLOG_PATH}#blog` },
    about: { '@id': `${BLOG_ORIGIN}/#software` },
  };
  const crumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Paracosm', item: `${BLOG_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: `${BLOG_ORIGIN}${BLOG_PATH}` },
      { '@type': 'ListItem', position: 3, name: post.title, item: url },
    ],
  };
  const extra = `<meta property="article:published_time" content="${post.date}">
<meta property="article:modified_time" content="${post.updated}">
${post.tags.map((tag) => `<meta property="article:tag" content="${escapeHtml(tag)}">\n`).join('')}`;
  return page({
    title: `${post.title} | Paracosm`,
    description: post.description,
    url,
    type: 'article',
    image,
    imageAlt: post.imageAlt ?? undefined,
    schema: [posting, crumbs],
    extra,
  }, main, ctx);
}

function xml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c] as string));
}

/** The Atom feed of the newest posts, each with its summary and its whole text. */
export function blogFeedXml(posts: readonly BlogPost[]): string {
  const newest = posts.slice(0, FEED_SIZE);
  const updated = newest.reduce((latest, post) => (post.updated > latest ? post.updated : latest), newest[0]?.updated ?? '2026-12-08');
  const entries = newest.map((post) => {
    const url = `${BLOG_ORIGIN}${BLOG_PATH}/${post.slug}`;
    return `  <entry>
    <title>${xml(post.title)}</title>
    <link rel="alternate" type="text/html" href="${url}"/>
    <id>${url}</id>
    <published>${post.date}T00:00:00Z</published>
    <updated>${post.updated}T00:00:00Z</updated>
    <author><name>${xml(post.author)}</name></author>
    <summary>${xml(post.description)}</summary>
    <content type="html" xml:base="${url}">${xml(post.html)}</content>
${post.tags.map((tag) => `    <category term="${xml(tag)}"/>\n`).join('')}  </entry>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Paracosm blog</title>
  <subtitle>${xml(BLOG_WORDS.description)}</subtitle>
  <link rel="self" type="application/atom+xml" href="${BLOG_ORIGIN}${BLOG_FEED_PATH}"/>
  <link rel="alternate" type="text/html" href="${BLOG_ORIGIN}${BLOG_PATH}"/>
  <id>${BLOG_ORIGIN}${BLOG_PATH}</id>
  <updated>${updated}T00:00:00Z</updated>
  <icon>${BLOG_ORIGIN}/favicon.png</icon>
${entries}
</feed>
`;
}

/**
 * Whether a path is a page of the blog the site counts a visit to: the list
 * at /blog, or a post that exists. The feed, a page of the list past the
 * first (counted as /blog by its own address's path), and an address that
 * names no post are not.
 */
export function isBlogPage(pathname: string, posts: readonly BlogPost[] | null = servedPosts()): boolean {
  if (!posts) return false;
  if (pathname === BLOG_PATH) return true;
  if (!pathname.startsWith(`${BLOG_PATH}/`)) return false;
  const slug = pathname.slice(BLOG_PATH.length + 1);
  return posts.some((post) => post.slug === slug);
}
