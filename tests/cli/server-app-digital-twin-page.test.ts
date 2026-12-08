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
 *
 * Under the texts stands the row of ways on (feature 2): the run key to the
 * demo's Digital twin tab, whose second line says the free run's turns on
 * the hosted demo, read from the server's own figure, and this server's
 * keys elsewhere; API request, to the page's own "The call"; and the
 * install line with its Copy, which the page's script shows. "The call"
 * (feature 5) shows the request, the 200 response and the TypeScript
 * example in the site's code panes, each the docs' own block character for
 * character, with no provider key in any of them. The page's demo-open and
 * copy events count under its own path.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createMarsServer } from '../../src/server/server-app.js';
import { countedEvent, countedPage } from '../../src/server/site-analytics.js';
import { DIGITAL_TWIN_UPDATED, DIGITAL_TWIN_WORDS, SITE_PAGE_PATHS, sitePageAt, twinRunKeyLine } from '../../src/server/site-pages.js';
import { TWIN_REQUEST, TWIN_RESPONSE, TWIN_RUN_TURNS, TWIN_TYPESCRIPT, highlightCode } from '../../src/server/digital-twin-example.js';
import { DEMO_EXECUTION } from '../../src/cli/sim-config.js';
import { checkedFirstScreenEvent, countedPageOf } from '../../src/analytics/first-screen-events.js';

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
let hosted = '';
let closeServer: () => Promise<void> = async () => {};
let closeHosted: () => Promise<void> = async () => {};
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

  // A server started the way the hosted demo at paracosm.agentos.sh runs.
  const hostedDir = mkdtempSync(join(tmpdir(), 'paracosm-digital-twin-hosted-'));
  const hostedServer = createMarsServer({
    env: { ...process.env, APP_DIR: hostedDir, PARACOSM_HOSTED_DEMO: 'true', PARACOSM_PLATFORM_API: undefined },
    runPairSimulations: async () => {},
    getDigitalTwinWorld: async () => null,
    siteAnalyticsIds: { ga: 'G-UNIT0TEST0', clarity: 'unitconsent' },
  });
  hostedServer.listen(0);
  await once(hostedServer, 'listening');
  const hostedPort = (hostedServer.address() as { port: number }).port;
  closeHosted = async () => {
    hostedServer.close();
    await once(hostedServer, 'close');
    rmSync(hostedDir, { recursive: true, force: true });
  };
  hosted = `http://127.0.0.1:${hostedPort}`;
  const res = await fetch(`${hosted}${PATH}`);
  served.set(`hosted:${PATH}`, { status: res.status, type: res.headers.get('content-type') ?? '', location: null, html: await res.text() });

  for (const path of ['/', '/about', PATH, `${PATH}/`, `${PATH}/?from=search`, '/brand/digital-twin-page.js']) {
    const res = await fetch(`${site}${path}`, { redirect: 'manual' });
    served.set(path, {
      status: res.status,
      type: res.headers.get('content-type') ?? '',
      location: res.headers.get('location'),
      html: await res.text(),
    });
  }
});

after(async () => {
  await closeServer();
  await closeHosted();
});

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

/** The fenced block that follows `marker` in a document, without its closing newline. */
function fencedAfter(document: string, marker: string, language: string): string {
  const start = document.indexOf(marker);
  assert.notEqual(start, -1, `no ${marker}`);
  const open = document.indexOf('```' + language + '\n', start);
  assert.notEqual(open, -1, `no ${language} block after ${marker}`);
  const from = open + language.length + 4;
  return document.slice(from, document.indexOf('```', from)).replace(/\n$/, '');
}

/** The code a pane of the page holds, as a visitor selects or copies it. */
function paneCode(html: string, id: string): string {
  const pre = html.match(new RegExp(`<pre class="lp-code-body" id="${id}"[^>]*><code>([\\s\\S]*?)</code></pre>`))?.[1];
  assert.ok(pre !== undefined, `no pane #${id}`);
  return pre.replace(/<[^<>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

test('under the texts stands one row: the run key to the Digital twin tab, API request to the call, and the install line with its Copy', () => {
  const html = page(PATH);
  const row = between(html, '<div class="sp-ways">', '<section class="lp-sec sp-call"');
  // The run key: the page's one filled key, to the demo's Digital twin tab, counted by its own from value.
  assert.equal(html.match(/class="lp-key[ "]/g)?.length, 1, 'one filled key on the page');
  assert.match(row, /<a class="lp-key sp-run" href="\/sim\?tab=quickstart&amp;make=twin" data-lp-demo="twin_page" aria-label="Run a digital twin, on this server&#39;s keys"><span class="lp-key-label">Run a digital twin<\/span><span class="lp-key-line">On this server&#39;s keys<\/span><\/a>/);
  // API request, outlined, to the page's own section.
  assert.match(row, /<a class="lp-star sp-request" href="#the-call">API request<\/a>/);
  assert.match(html, /<h2 class="lp-h2" id="the-call" tabindex="-1" data-text="heading">The call<\/h2>/);
  // The install line, a named region, with a Copy key the script shows: without the script it is absent.
  assert.match(row, /<code class="lp-install-line" tabindex="0" role="region" aria-label="Install command" translate="no">npm install paracosm<\/code>/);
  assert.match(row, /<button type="button" class="lp-copy" aria-label="Copy the install command" hidden>Copy<\/button>/);
  assert.match(row, /<p class="lp-copy-status" role="status"><\/p>/);
  // The page's script, which shows the Copy keys and counts the presses, is served.
  assert.match(html, /<script src="\/brand\/digital-twin-page\.js\?v=[^"]+" defer><\/script>/);
  assert.equal(served.get('/brand/digital-twin-page.js')!.status, 200);
  assert.match(served.get('/brand/digital-twin-page.js')!.type, /^application\/javascript/);
});

test('on the hosted demo the run key says a free run and its turns, the server\'s own figure under the demo\'s cap', () => {
  const html = page(`hosted:${PATH}`);
  const turns = Math.min(TWIN_RUN_TURNS, DEMO_EXECUTION.maxTurns);
  assert.equal(turns, 2, 'the demo\'s twin run is 2 turns, as FEATURES.md gives the key');
  assert.ok(html.includes(`aria-label="Run a digital twin, a free run, ${turns} turns"><span class="lp-key-label">Run a digital twin</span><span class="lp-key-line">A free run, ${turns} turns</span></a>`));
  assert.equal(twinRunKeyLine({ hostedDemo: true, twinTurns: 1 }), 'A free run, 1 turn');
  assert.equal(twinRunKeyLine({ hostedDemo: false, twinTurns: 2 }), "On this server's keys");
  // The tab runs the same figure: its request asks for the route's own turns.
  const card = readFileSync(join(root, 'src', 'dashboard', 'src', 'components', 'digital-twin', 'InterventionDemoCard.tsx'), 'utf-8');
  assert.equal(Number(card.match(/const TWIN_TURNS = (\d+);/)?.[1]), TWIN_RUN_TURNS, 'the Digital twin tab asks for the turns the page says');
});

test('the call shows the request, the 200 response and the TypeScript example, each the docs\' own block character for character', () => {
  const html = page(PATH);
  const readme = readFileSync(join(root, 'README.md'), 'utf-8');
  const http = readFileSync(join(root, 'docs', 'HTTP_API.md'), 'utf-8');
  const section = http.slice(http.indexOf('## `POST /api/quickstart/simulate-intervention`'));
  assert.equal(TWIN_REQUEST, fencedAfter(section, '**Request body**', 'json'), 'the request is docs/HTTP_API.md\'s request body');
  assert.equal(TWIN_RESPONSE, fencedAfter(section, '**200 response**', 'json'), 'the response is the docs\' 200 response');
  assert.equal(TWIN_TYPESCRIPT, fencedAfter(readme, '## Digital twins: subjects and interventions', 'typescript'), 'the TypeScript example is the README\'s');
  assert.equal(paneCode(html, 'twin-request'), TWIN_REQUEST);
  assert.equal(paneCode(html, 'twin-response'), TWIN_RESPONSE);
  assert.equal(paneCode(html, 'twin-typescript'), TWIN_TYPESCRIPT);
  assert.ok(TWIN_REQUEST.includes('"id": "persona-dana"'), 'the subject is Dana Okafor');
  assert.ok(TWIN_TYPESCRIPT.includes('twin.simulate('), 'the example runs the control arm');
  // Each pane is a named region with its own Copy and status line.
  for (const [id, region, copy] of [['twin-request', 'The request', 'Copy the request'], ['twin-response', 'The 200 response', 'Copy the response'], ['twin-typescript', 'The TypeScript example', 'Copy the TypeScript example']]) {
    assert.match(html, new RegExp(`<pre class="lp-code-body" id="${id}" tabindex="0" role="region" aria-label="${region}" translate="no">`));
    assert.ok(html.includes(`<button type="button" class="lp-code-copy" aria-label="${copy}" hidden>Copy</button>`), copy);
  }
  // No provider key in any sample.
  for (const sample of [TWIN_REQUEST, TWIN_RESPONSE, TWIN_TYPESCRIPT]) {
    assert.doesNotMatch(sample, /sk-[A-Za-z0-9]|sk-ant-|apiKey"?\s*:\s*['"][^'"Y]/);
  }
  const call = wordsOf(between(html, '<section class="lp-sec sp-call"', '</section>'));
  for (const words of [
    'The call',
    'Over HTTP',
    'POST /api/quickstart/simulate-intervention',
    '200 response',
    'Send it to a server you run with npx paracosm dashboard, at http://localhost:3456. A run takes 1 to 6 turns, 2 unless you ask.',
    "artifact is the run's whole RunArtifact, with the subject and the intervention recorded.",
    'Every field and status code',
    'In TypeScript, with the control arm',
    'Install with npm install paracosm. It needs Node.js 22 or newer and an OpenAI or Anthropic API key.',
  ]) {
    assert.ok(call.includes(words), `the call says "${words}"`);
  }
  assert.ok(http.includes('`maxTurns` from 1 to 6 (default 2)'), 'the route\'s bounds are the docs\'');
  assert.match(html, /<a href="https:\/\/github\.com\/framerslab\/paracosm\/blob\/master\/docs\/HTTP_API\.md#post-apiquickstartsimulate-intervention">Every field and status code<\/a>/);
  // The highlighter draws the code and adds no character to it.
  assert.equal(highlightCode('const a = \'x\'; // b', 'typescript'), '<span class="kw">const</span> a = <span class="str">&#39;x&#39;</span>; <span class="cm">// b</span>');
});

test('the page\'s demo-open and copy events count under its own path, the landing page\'s under its own', () => {
  assert.ok(checkedFirstScreenEvent('lp_demo_open', { from: 'twin_page', state: 'unknown' }), 'twin_page is a from value of the contract');
  assert.equal(countedPageOf('lp_demo_open', '/digital-twin'), '/digital-twin');
  assert.equal(countedPageOf('lp_copy', '/digital-twin'), '/digital-twin');
  assert.equal(countedPageOf('lp_demo_open', '/'), '/');
  assert.equal(countedPageOf('lp_replay', '/digital-twin'), '/');
  assert.equal(countedPageOf('lp_demo_open'), '/');
  const demo = countedEvent(JSON.stringify({ n: 'lp_demo_open', u: '/digital-twin', p: { from: 'twin_page', state: 'unknown' } }));
  assert.ok(demo && demo !== 'unlisted');
  assert.equal(demo.url, 'https://paracosm.agentos.sh/digital-twin');
  const copy = countedEvent(JSON.stringify({ n: 'lp_copy', u: '/digital-twin', p: { what: 'install', result: 'copied' } }));
  assert.ok(copy && copy !== 'unlisted');
  assert.equal(copy.url, 'https://paracosm.agentos.sh/digital-twin');
  // A landing event the page does not send stays the landing page's, and from elsewhere is not counted.
  assert.equal(countedEvent(JSON.stringify({ n: 'lp_replay', u: '/digital-twin', p: { action: 'play', motion: 'full' } })), 'unlisted');
  const home = countedEvent(JSON.stringify({ n: 'lp_demo_open', u: '/', p: { from: 'hero', state: 'unknown' } }));
  assert.ok(home && home !== 'unlisted');
  assert.equal(home.url, 'https://paracosm.agentos.sh/');
});
