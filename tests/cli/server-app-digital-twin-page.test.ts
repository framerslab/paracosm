/**
 * The digital twin API page at /digital-twin, served by the real server.
 *
 * It answers 200 in the small-page frame of /about (src/server/site-pages.ts)
 * with the words FEATURES.md of its design round gives
 * (docs/design/digital-twin-page-2026-12-08/): one title of 63 characters,
 * a description of 159 that starts "Digital twin API", one canonical link,
 * Open Graph tags whose picture is the site's share card, and one JSON-LD
 * block of type TechArticle whose dateModified is the date the sitemap's
 * entry for the page carries. Its first screen holds one h1, the lead and
 * the quiet line that says which kind of twin the page means. It is under
 * the one header and over the one foot, counts as its own path in the
 * site's page views, and an address with a trailing slash answers a
 * permanent redirect to it.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createMarsServer } from '../../src/server/server-app.js';
import { countedPage } from '../../src/server/site-analytics.js';
import { DIGITAL_TWIN_UPDATED, DIGITAL_TWIN_WORDS, SITE_PAGE_PATHS, sitePageAt } from '../../src/server/site-pages.js';

const root = resolve(import.meta.dirname, '..', '..');
const ORIGIN = 'https://paracosm.agentos.sh';
const PATH = '/digital-twin';
const ADDRESS = `${ORIGIN}${PATH}`;
const FOOT_OPEN = '<footer class="ft" role="contentinfo">';

/** The words of the round's FEATURES.md, feature 8 and feature 1, as the page must carry them. */
const TITLE = 'Digital twin API in TypeScript, for people and teams | Paracosm';
const DESCRIPTION = 'Digital twin API in TypeScript. Describe one person, team or market and one change, then run it with the change and without it from the same seed. Open source.';
const H1 = 'Digital twin API: run one person with your change and without it';
const LEAD = 'Paracosm is an open-source digital twin API. Describe one person, team or market and the change you are weighing. AI agents play it forward turn by turn, once with the change and once without it, from the same seed.';
const KIND = 'A twin here is a person, a team or a market, and it models decisions. The machine kind of digital twin, fed by sensors, is a different tool.';

let site = '';
let closeServer: () => Promise<void> = async () => {};
const served = new Map<string, { status: number; type: string; location: string | null; html: string }>();

before(async () => {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-digital-twin-page-'));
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
  for (const path of ['/', '/about', PATH, `${PATH}/`, `${PATH}/?from=search`]) {
    const res = await fetch(`${site}${path}`, { redirect: 'manual' });
    served.set(path, {
      status: res.status,
      type: res.headers.get('content-type') ?? '',
      location: res.headers.get('location'),
      html: await res.text(),
    });
  }
});

after(() => closeServer());

function page(path: string): string {
  const answer = served.get(path);
  assert.ok(answer, `${path} was not fetched`);
  return answer.html;
}

/** The words of a piece of markup, its tags removed, with entities read and spaces folded. */
function wordsOf(markup: string): string {
  let words = markup;
  let previous: string;
  do {
    previous = words;
    words = words.replace(/<[^<>]*>/g, '');
  } while (words !== previous);
  return words
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The markup from the first `open` up to the first `close` after it. */
function between(html: string, open: string, close: string): string {
  const start = html.indexOf(open);
  assert.notEqual(start, -1, `no ${open}`);
  const end = html.indexOf(close, start);
  assert.notEqual(end, -1, `no ${close} after ${open}`);
  return html.slice(start, end + close.length);
}

/** The head of the page. */
function head(): string {
  return between(page(PATH), '<head>', '</head>');
}

test('/digital-twin answers 200 as a page of the small-page frame, at the address the pages table names', () => {
  assert.equal(SITE_PAGE_PATHS['digital-twin'], PATH);
  assert.equal(sitePageAt(PATH), 'digital-twin');
  const answer = served.get(PATH)!;
  assert.equal(answer.status, 200, `${PATH} must answer 200`);
  assert.match(answer.type, /^text\/html/);
  // No placeholder is left unfilled.
  assert.deepEqual(answer.html.match(/__[A-Z_]+__/g) ?? [], []);
  assert.match(answer.html, /^<!DOCTYPE html>\s*<html lang="en">/);
});

test('its title is the 63 characters FEATURES.md gives, once', () => {
  assert.equal(DIGITAL_TWIN_WORDS.title, TITLE);
  assert.equal(TITLE.length, 63);
  const titles = [...head().matchAll(/<title>([\s\S]*?)<\/title>/g)].map((m) => wordsOf(m[1]));
  assert.deepEqual(titles, [TITLE]);
});

test('its description starts "Digital twin API", is 159 characters and is under 160', () => {
  assert.equal(DIGITAL_TWIN_WORDS.description, DESCRIPTION);
  const descriptions = [...head().matchAll(/<meta name="description" content="([^"]*)">/g)].map((m) => wordsOf(m[1]));
  assert.deepEqual(descriptions, [DESCRIPTION]);
  assert.ok(DESCRIPTION.startsWith('Digital twin API'));
  assert.equal(DESCRIPTION.length, 159);
  assert.ok(DESCRIPTION.length < 160, 'a description of 160 characters or more fails before it ships');
});

test('its canonical link names https://paracosm.agentos.sh/digital-twin, once', () => {
  const canonicals = [...head().matchAll(/<link rel="canonical" href="([^"]*)">/g)].map((m) => m[1]);
  assert.deepEqual(canonicals, [ADDRESS]);
  assert.match(head(), /<meta name="robots" content="index, follow[^"]*">/);
  assert.doesNotMatch(head(), /noindex/i);
});

test('its Open Graph tags carry the title, the description, the address and the site\'s share card', () => {
  const meta = (property: string) => [...head().matchAll(new RegExp(`<meta property="${property}" content="([^"]*)">`, 'g'))].map((m) => wordsOf(m[1]));
  assert.deepEqual(meta('og:title'), [TITLE]);
  assert.deepEqual(meta('og:description'), [DESCRIPTION]);
  assert.deepEqual(meta('og:url'), [ADDRESS]);
  assert.deepEqual(meta('og:image'), [`${ORIGIN}/brand/social/paracosm-social-1200x630.png`]);
  // The share card is the one the About page carries.
  assert.ok(page('/about').includes(`<meta property="og:image" content="${ORIGIN}/brand/social/paracosm-social-1200x630.png">`));
  assert.match(head(), /<meta name="twitter:card" content="summary_large_image">/);
  assert.ok(head().includes(`<meta name="twitter:title" content="${TITLE}">`));
});

test('its JSON-LD is one TechArticle with headline, description, url, dateModified, the site, the software, the publisher and a picture', () => {
  const blocks = [...head().matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(blocks.length, 1, 'one JSON-LD block');
  const data = JSON.parse(blocks[0]) as Record<string, unknown>;
  assert.equal(data['@context'], 'https://schema.org');
  assert.equal(data['@type'], 'TechArticle');
  assert.equal(data.headline, H1);
  assert.ok((data.headline as string).length <= 110, 'a headline Google reads whole');
  assert.equal(data.description, DESCRIPTION);
  assert.equal(data.url, ADDRESS);
  assert.equal(data.dateModified, DIGITAL_TWIN_UPDATED);
  assert.match(DIGITAL_TWIN_UPDATED, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(DIGITAL_TWIN_UPDATED <= new Date().toISOString().slice(0, 10), 'the date is not in the future');
  assert.deepEqual(data.isPartOf, { '@id': `${ORIGIN}/#website` });
  assert.deepEqual(data.about, { '@id': `${ORIGIN}/#software` });
  assert.deepEqual(data.publisher, { '@id': `${ORIGIN}/#publisher` });
  assert.match(String(data.image), /^https:\/\/paracosm\.agentos\.sh\/.+\.(png|jpg|webp)$/);
  // The ids it names are the ones the home page's own structured data defines.
  const home = page('/');
  for (const id of ['#website', '#software', '#publisher']) {
    assert.ok(home.includes(`"@id":"${ORIGIN}/${id}"`), `the home page defines ${id}`);
  }
});

test('the sitemap lists https://paracosm.agentos.sh/digital-twin with the lastmod the page\'s structured data names', () => {
  const xml = readFileSync(join(root, 'src', 'dashboard', 'public', 'sitemap.xml'), 'utf-8');
  const entries = [...xml.matchAll(new RegExp(`<url>\\s*<loc>${ADDRESS}</loc>[\\s\\S]*?</url>`, 'g'))].map((m) => m[0]);
  assert.equal(entries.length, 1, 'one sitemap entry for the page');
  assert.equal(entries[0].match(/<lastmod>([^<]+)<\/lastmod>/)?.[1], DIGITAL_TWIN_UPDATED);
});

test('its first screen holds one h1, the lead and the quiet line that says which kind of twin', () => {
  const html = page(PATH);
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => wordsOf(m[1]));
  assert.deepEqual(h1s, [H1]);
  const head = between(html, '<section class="lp-sec sp-head"', '</section>');
  assert.match(head, /<h1 class="sp-title" id="sp-title" data-text="heading">/);
  assert.equal(wordsOf(head.match(/<p class="lp-sec-lead" data-text="body">([\s\S]*?)<\/p>/)?.[1] ?? ''), LEAD);
  assert.equal(wordsOf(head.match(/<p class="sp-kind" data-text="other">([\s\S]*?)<\/p>/)?.[1] ?? ''), KIND);
  // The skip link is the first stop and lands on the heading.
  assert.match(html, /<a class="sh-skip" href="#sp-title">Skip to the page<\/a>/);
  // No accuracy, parity or prediction claim (DECISIONS.md, decision 8).
  const main = wordsOf(between(html, '<main', '</main>'));
  assert.doesNotMatch(main, /predict/i);
  assert.doesNotMatch(main, /\d\s?%/);
});

test('it is under the one header and over the one foot, mark for mark the landing page\'s', () => {
  const html = page(PATH);
  assert.match(html, /<header class="sh-bar" role="banner" data-page="digital-twin"/);
  assert.equal(html.split('<header class="sh-bar"').length - 1, 1, 'one header');
  assert.match(html, /<link rel="stylesheet" href="\/brand\/landing\.css\?v=[^"]+">/);
  assert.match(html, /import \{ mountSiteHeader \} from '\/brand\/site-header\.js\?v=[^']+';/);
  const foot = between(html, FOOT_OPEN, '</footer>');
  assert.equal(foot, between(page('/'), FOOT_OPEN, '</footer>'));
  assert.equal(html.split('<footer').length - 1, 1, 'one foot');
});

test('/digital-twin/ answers a permanent redirect to /digital-twin, with nothing of the request in it', () => {
  for (const path of [`${PATH}/`, `${PATH}/?from=search`]) {
    const answer = served.get(path)!;
    assert.equal(answer.status, 301, path);
    assert.equal(answer.location, PATH, path);
  }
});

test('the page counts as its own path in the site\'s page views', () => {
  assert.equal(countedPage(PATH), PATH);
  assert.equal(countedPage(`${PATH}/x`), null);
});
