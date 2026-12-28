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
 *
 * "One run, two arms" (feature 4) draws the worked example's recording: the
 * shared start, then each arm's turns, each value with the other arm's
 * under it, every figure from the recording and none typed. This build holds
 * the recording (assets/digital-twin-recording.json, made by
 * scripts/record-twin-recording.ts). A page with no recording, or one that
 * fails its schema, shows the frame, the two arm names and "The recorded
 * run is not in this build.". "What a twin run
 * tells you" (feature 6) says what a run is for, what the seed fixes and the
 * demo's limits, read from the server, then the ways on.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createMarsServer } from '../../src/server/server-app.js';
import { countedEvent, countedPage } from '../../src/server/site-analytics.js';
import { DIGITAL_TWIN_UPDATED, DIGITAL_TWIN_WORDS, SITE_PAGE_PATHS, sitePageAt, sitePageHtml, twinRunKeyLine, type SitePageContext } from '../../src/server/site-pages.js';
import { TwinRecordingSchema, readTwinRecording } from '../../src/server/digital-twin-recording.js';
import { twinRecordingFixture } from '../../tests-e2e/support/twin-recording-fixture.js';
import { writeFileSync } from 'node:fs';
import { TWIN_REQUEST, TWIN_RESPONSE, TWIN_RUN_TURNS, TWIN_SCENARIO_ID, TWIN_TYPESCRIPT, highlightCode } from '../../src/server/digital-twin-example.js';
import { DEFAULT_DIGITAL_TWIN_LEADER } from '../../src/server/routes/quickstart.js';
import { DEMO_EXECUTION } from '../../src/cli/sim-config.js';
import { TWIN_DEFAULT_TURNS, TWIN_DEFAULT_WORLD, twinRunRequest } from '../../src/dashboard/src/components/digital-twin/twin-run.js';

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

test('its Open Graph tags carry the title, the description, the address and the clip\'s poster', () => {
  const meta = (property: string) => [...head().matchAll(new RegExp(`<meta property="${property}" content="([^"]*)">`, 'g'))].map((m) => wordsOf(m[1]));
  assert.deepEqual(meta('og:title'), [TITLE]);
  assert.deepEqual(meta('og:description'), [DESCRIPTION]);
  assert.deepEqual(meta('og:url'), [ADDRESS]);
  // The page's picture is its clip's poster: the worked example's result in the Digital twin tab.
  assert.deepEqual(meta('og:image'), [`${ORIGIN}/demo/digital-twin-first-week-poster.jpg`]);
  // The other pages keep the site's share card.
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
  // No accuracy, parity or prediction claim (DECISIONS.md, decision 8). The
  // recorded run's figure is left out: its values are the run's measures
  // (setup done, the chance of quitting), shown with their units.
  const main = wordsOf(between(html, '<main', '</main>').replace(/<figure class="sp-figure[\s\S]*?<\/figure>/g, ''));
  assert.doesNotMatch(main, /predict/i);
  assert.doesNotMatch(main, /\d\s?%/);
});

test('it is under the one header and over the one foot, mark for mark the landing page\'s', () => {
  const html = page(PATH);
  assert.match(html, /<header class="sh-bar" role="banner" data-page="digital-twin"/);
  assert.equal(html.split('<header class="sh-bar"').length - 1, 1, 'one header');
  assert.match(html, /<link rel="stylesheet" href="\/brand\/landing\.css\?v=[^"]+">/);
  assert.match(html, /import \{ mountSiteFoot, mountSiteHeader \} from '\/brand\/site-header\.js\?v=[^']+';/);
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
  // Tags are removed until none remains, then the entities are read, the ampersand last.
  let code = pre;
  let previous: string;
  do {
    previous = code;
    code = code.replace(/<[^<>]*>/g, '');
  } while (code !== previous);
  return code.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

test('under the texts stands one row: the run key to the Digital twin tab, API request to the call, and the install line with its Copy', () => {
  const html = page(PATH);
  const row = between(html, '<div class="sp-ways">', '<section class="lp-sec sp-call"');
  // The run key: the page's one filled key, to the demo's Digital twin tab with the worked example filled in
  // (twin=product-first-week), counted by its own from value.
  assert.equal(html.match(/class="lp-key[ "]/g)?.length, 1, 'one filled key on the page');
  assert.match(row, /<a class="lp-key sp-run" href="\/sim\?tab=quickstart&amp;make=twin&amp;twin=product-first-week" data-lp-demo="twin_page" aria-label="Run a digital twin, on this server&#39;s keys"><span class="lp-key-label">Run a digital twin<\/span><span class="lp-key-line">On this server&#39;s keys<\/span><\/a>/);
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
  // The tab opens on the same figure: its Turns field starts at the route's own turns, and its request asks for them.
  assert.equal(TWIN_DEFAULT_TURNS, TWIN_RUN_TURNS, 'the Digital twin tab opens on the turns the page says');
  assert.deepEqual(
    twinRunRequest({ world: TWIN_DEFAULT_WORLD, decider: null, turns: TWIN_DEFAULT_TURNS }).options,
    (JSON.parse(TWIN_REQUEST) as { options: unknown }).options,
    'the tab asks for the turns, seed and preset the page shows',
  );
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

/** The page written with a recording, as the server writes it on a copy that is not the hosted demo. */
function pageWith(recording: SitePageContext['twinRecording'], hostedDemo = false): string {
  return sitePageHtml('digital-twin', { version: '0.0.0-test', landingHtml: null, keyIdleMinutes: 30, hostedDemo, twinTurns: 2, twinRecording: recording });
}

test('one run, two arms: the heading, the two arms said in words, and where each arm runs', () => {
  const html = page(PATH);
  const arms = wordsOf(between(html, '<section class="lp-sec" aria-labelledby="sp-arms">', '</section>'));
  assert.ok(arms.startsWith('One run, two arms'));
  assert.ok(arms.includes('A twin run takes one subject and one change, which the API calls an intervention. Run it, then run the control arm: the same subject, the same leader and the same seed, with no change. The kernel is seeded, so both arms start alike.'));
  assert.ok(arms.includes("Over HTTP, the same request with no intervention runs the control arm. From TypeScript it is twin.simulate(). In the demo's tab, start the arm with the change, then press Run the subject with no change on its Result: both arms show in one chart for each figure."));
});

test('a page with no recording shows the figure\'s frame, the two arm names and one sentence', () => {
  const html = pageWith(null);
  const figure = between(html, '<figure class="sp-figure sp-figure-empty"', '</figure>');
  assert.match(figure, /aria-label="The worked example, turn by turn, with the change and as the control"/);
  assert.equal(wordsOf(figure), 'With the change Control The recorded run is not in this build.');
});

test('this build holds the worked example\'s recording, both arms from one subject, leader and seed in the first-week scenario, and draws it', () => {
  const recording = readTwinRecording();
  assert.ok(recording, 'assets/digital-twin-recording.json passes its schema');
  assert.equal(recording.scenario.id, TWIN_SCENARIO_ID);
  assert.equal(recording.subject.id, 'persona-dana');
  assert.equal(recording.intervention.id, 'three-step-setup');
  assert.equal(recording.leader.name, DEFAULT_DIGITAL_TWIN_LEADER.name);
  assert.equal(recording.seed, 11);
  assert.equal(recording.arms.treated.turns.length, TWIN_RUN_TURNS);
  for (const arm of [recording.arms.treated, recording.arms.control]) {
    for (const turn of arm.turns) assert.doesNotMatch(turn.decision, /option_[a-z0-9]/i, 'a decision is said in words, never an option id');
  }
  const figure = between(page(PATH), '<figure class="sp-figure"', '</figure>');
  assert.doesNotMatch(figure, /not in this build/);
  for (const turn of [...recording.arms.treated.turns, ...recording.arms.control.turns]) {
    assert.ok(figure.includes(turn.decision.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))), `turn ${turn.turn}: ${turn.decision}`);
  }
});

test('a recording that fails its schema, or whose arms do not match, is treated as absent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paracosm-twin-recording-'));
  try {
    const write = (name: string, value: unknown) => {
      const file = join(dir, name);
      writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
      return file;
    };
    assert.equal(readTwinRecording(join(dir, 'absent.json')), null);
    assert.equal(readTwinRecording(write('not-json.json', '{ nope')), null);
    assert.equal(readTwinRecording(write('empty.json', {})), null);
    const good = twinRecordingFixture(2);
    assert.deepEqual(readTwinRecording(write('good.json', good)), good);
    const uneven = twinRecordingFixture(2);
    uneven.arms.control.turns.pop();
    assert.equal(readTwinRecording(write('uneven.json', uneven)), null, 'arms of different lengths');
    const one = twinRecordingFixture(2);
    one.arms.control.runId = one.arms.treated.runId;
    assert.equal(readTwinRecording(write('one-run.json', one)), null, 'both arms one run');
    const otherSeed = twinRecordingFixture(2);
    otherSeed.arms.control.seed = 12;
    assert.equal(readTwinRecording(write('other-seed.json', otherSeed)), null, 'a control arm run from another seed');
    const otherSubject = twinRecordingFixture(2);
    otherSubject.arms.treated.subjectId = 'persona-other';
    assert.equal(readTwinRecording(write('other-subject.json', otherSubject)), null, 'an arm of another subject');
    const unlike = twinRecordingFixture(2);
    unlike.arms.control.turns[1].measures[0] = { ...unlike.arms.control.turns[1].measures[0], unit: 'days' };
    assert.equal(readTwinRecording(write('unlike.json', unlike)), null, 'a measure under another unit');
    const missing = twinRecordingFixture(2);
    missing.arms.treated.turns[0].measures.pop();
    assert.equal(readTwinRecording(write('missing.json', missing)), null, 'a turn without one of the start\'s measures');
    const seven = twinRecordingFixture(6);
    seven.arms.treated.turns.push({ ...seven.arms.treated.turns[5], turn: 7 });
    seven.arms.control.turns.push({ ...seven.arms.control.turns[5], turn: 7 });
    assert.equal(TwinRecordingSchema.safeParse(seven).success, false, 'a run over HTTP takes 6 turns at most');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('with a recording, the figure draws every decision and value from it, each arm turn by turn, and invents none', () => {
  for (const turns of [1, 2, 6]) {
    const recording = twinRecordingFixture(turns);
    const html = pageWith(recording);
    const figure = between(html, '<figure class="sp-figure"', '</figure>');
    assert.match(figure, new RegExp(`data-turns="${turns}"`));
    // The wide rows: the shared start once, then With the change over Control, each with its turns.
    const wide = between(figure, '<div class="sp-arms-wide">', '<div class="sp-arms-narrow">');
    assert.equal(wide.match(/role="group" aria-label="Start"/g)?.length, 1);
    const rows = [...wide.matchAll(/<div class="sp-arm-row" role="group" aria-label="([^"]+)">/g)].map((m) => m[1]);
    assert.deepEqual(rows, ['With the change', 'Control']);
    assert.equal(wide.match(/<li><div class="sp-turn" role="group" aria-label="Turn \d+">/g)?.length, turns * 2, 'each turn a list item holding a group named by its turn');
    // The narrow lists: a radio group of two, then one list an arm.
    const narrow = between(figure, '<div class="sp-arms-narrow">', '<figcaption');
    assert.match(narrow, /<legend class="lp-sr">Arm<\/legend>/);
    assert.match(narrow, /<input type="radio" name="sp-arm" value="treated" checked><span data-text="other">With the change<\/span>/);
    assert.match(narrow, /<input type="radio" name="sp-arm" value="control"><span data-text="other">Control<\/span>/);
    // Every decision and value the figure shows is the recording's.
    for (const arm of ['treated', 'control'] as const) {
      for (const turn of recording.arms[arm].turns) {
        assert.ok(figure.includes(turn.decision), `the decision of turn ${turn.turn}, ${arm}`);
      }
    }
    const values = [...figure.matchAll(/<span class="sp-(?:value|other)" data-text="other">(?:With the change |Control )?([^<]+)<\/span>/g)].map((m) => m[1]);
    const recorded = new Set([recording.start, ...recording.arms.treated.turns.map((t) => t.measures), ...recording.arms.control.turns.map((t) => t.measures)]
      .flat().map((m) => `${m.value}${m.unit ? (m.unit === '%' ? '' : ' ') + m.unit : ''}`));
    for (const value of values) assert.ok(recorded.has(value), `${value} is a value of the recording`);
    // Each value carries the other arm's for the same turn.
    assert.equal(figure.match(/<span class="sp-other"/g)?.length, turns * 2 * 3 * 2, 'each value of each arm, in the wide rows and the lists, carries the other arm\'s');
    assert.ok(wordsOf(figure).includes(`Recorded from real runs on ${recording.recordedAt}`));
    // No clinical measure.
    assert.doesNotMatch(wordsOf(figure), /HbA1c|glucose|BMI|weight|mortality|dose/i);
  }
});

test('a value shows as the recording holds it, so near values keep their difference and their order', () => {
  const recording = twinRecordingFixture(1);
  // Pairs a rounding would merge or turn round: [with the change, control].
  const pairs = [[10004, 10004.9], [50.001, 50.002], [0.45, 0.4]] as const;
  pairs.forEach(([treated, control], i) => {
    recording.arms.treated.turns[0].measures[i] = { ...recording.arms.treated.turns[0].measures[i], value: treated };
    recording.arms.control.turns[0].measures[i] = { ...recording.arms.control.turns[0].measures[i], value: control };
  });
  const figure = between(pageWith(recording), '<figure class="sp-figure"', '</figure>');
  const wide = between(figure, '<div class="sp-arms-wide">', '<div class="sp-arms-narrow">');
  const treatedRow = between(wide, '<div class="sp-arm-row" role="group" aria-label="With the change">', '</ol>');
  const controlRow = between(wide, '<div class="sp-arm-row" role="group" aria-label="Control">', '</ol>');
  const texts = (row: string, kind: 'value' | 'other') => [...row.matchAll(new RegExp(`<span class="sp-${kind}" data-text="other">([^<]+)</span>`, 'g'))].map((m) => m[1]);
  assert.deepEqual(texts(treatedRow, 'value'), ['10004%', '50.001', '0.45']);
  assert.deepEqual(texts(treatedRow, 'other'), ['Control 10004.9%', 'Control 50.002', 'Control 0.4']);
  assert.deepEqual(texts(controlRow, 'value'), ['10004.9%', '50.002', '0.4']);
  assert.deepEqual(texts(controlRow, 'other'), ['With the change 10004%', 'With the change 50.001', 'With the change 0.45']);
  // The phone lists show the same texts.
  const narrow = between(figure, '<div class="sp-arms-narrow">', '<figcaption');
  const controlList = between(narrow, '<ol class="sp-turns sp-arm-list" data-arm="control"', '</ol>');
  assert.deepEqual(texts(controlList, 'value'), ['10004.9%', '50.002', '0.4']);
});

test('what a twin run tells you: what it is for, what the seed fixes, the demo\'s limits from the server, and the ways on', () => {
  const tells = (html: string) => wordsOf(between(html, '<section class="lp-sec" aria-labelledby="sp-tells">', '</section>'));
  const here = tells(page(PATH));
  assert.ok(here.startsWith('What a twin run tells you'));
  assert.ok(here.includes('Use it before research, to find the objections and edge cases worth testing with real people.'));
  assert.ok(here.includes('A language model writes each turn, so read a difference between the arms as a lead to check. A second pair of runs with another seed is a fair test of it.'));
  assert.ok(here.includes('Runs on this server use its own API keys.'), 'a server that is not the hosted demo');
  const hostedWords = tells(page(`hosted:${PATH}`));
  assert.ok(hostedWords.includes("In the hosted demo, a twin run on the host's keys is 2 turns and counts against the day's free runs for your address. With your own OpenAI or Anthropic key, entered in Settings, it does not."));
  assert.ok(!hostedWords.includes('Runs on this server use its own API keys.'));
  assert.ok(here.includes("Run one in the demo's Digital twin tab, or read more in the FAQ and the HTTP API docs. The source is on GitHub and the package on npm."));
  const html = page(PATH);
  const closing = between(html, '<p class="sp-next" data-text="body">Run one in', '</p>');
  const links = [...closing.matchAll(/<a href="([^"]+)"([^>]*)>([^<]+)<\/a>/g)].map((m) => [m[3], m[1], m[2].trim()]);
  assert.deepEqual(links, [
    ["the demo's Digital twin tab", '/sim?tab=quickstart&amp;make=twin&amp;twin=product-first-week', 'data-lp-demo="twin_page_closing"'],
    ['the FAQ', '/faq', ''],
    ['the HTTP API docs', 'https://github.com/framerslab/paracosm/blob/master/docs/HTTP_API.md#post-apiquickstartsimulate-intervention', ''],
    ['GitHub', 'https://github.com/framerslab/paracosm', ''],
    ['npm', 'https://www.npmjs.com/package/paracosm', ''],
  ]);
  // No accuracy, parity or prediction figure anywhere on the page.
  assert.doesNotMatch(wordsOf(between(html, '<main', '</main>')), /(accura|parity|predict)[^.]*%|%[^.]*(accura|parity|predict)/i);
});

test('the ways in: the header\'s More row, the foot, the home page\'s lead, the FAQ, the README, the HTTP API docs and the llms files link the page', () => {
  const html = page(PATH);
  // The foot, the same on every page, links the page after Docs.
  const foot = between(page('/about'), FOOT_OPEN, '</footer>');
  const footLinks = [...foot.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => `${m[2]} ${m[1]}`);
  assert.deepEqual(footLinks.slice(0, 3), ['Demo /sim', 'Docs /docs', 'Digital twin API /digital-twin']);
  assert.equal(between(html, FOOT_OPEN, '</footer>'), foot);
  // The home page's lead names the digital twin API as a link to the page.
  assert.match(page('/'), /<p class="hero-positioning lp-lead" data-text="body">Paracosm is an open-source <a href="\/digital-twin">digital twin API<\/a>\./);
  // The README's Digital twins section and the HTTP API docs' section for the route.
  const sentence = 'The [digital twin API page](https://paracosm.agentos.sh/digital-twin) shows the request, the response and how to run the control arm.';
  const readme = readFileSync(join(root, 'README.md'), 'utf-8');
  const twins = readme.slice(readme.indexOf('## Digital twins: subjects and interventions'), readme.indexOf('## Forking Paths'));
  assert.ok(twins.includes(sentence), 'the README\'s Digital twins section links the page');
  const http = readFileSync(join(root, 'docs', 'HTTP_API.md'), 'utf-8');
  const route = http.slice(http.indexOf('## `POST /api/quickstart/simulate-intervention`'), http.indexOf('**Request body**', http.indexOf('## `POST /api/quickstart/simulate-intervention`')));
  assert.ok(route.includes(sentence), 'the HTTP API docs\' section links the page');
  // The llms files list the page with its line.
  const line = '- Digital twin API: one subject, one intervention and a control arm with the same seed, with the request and response of POST /api/quickstart/simulate-intervention: https://paracosm.agentos.sh/digital-twin';
  for (const file of ['llms.txt', 'llms-full.txt']) {
    assert.ok(readFileSync(join(root, 'src', 'dashboard', 'public', file), 'utf-8').includes(line), `${file} lists the page`);
  }
});
