/**
 * The site says what a visitor can use now. The landing page served at
 * GET / carries no waitlist, early-access or coming-soon promise, tells
 * the visitor where to start, links only to sections and repository
 * files that exist, and its structured data parses. Wherever it offers
 * the API reference it also offers the HTTP API reference and the
 * Cookbook. The promise-free rule holds for every page source under
 * src/dashboard and assets as well.
 *
 * Visitor analytics run on the hosted demo only, behind its consent bar.
 * There every page the server sends carries the bar's configuration and
 * script and no vendor tag, so no tool loads before the visitor's yes to
 * its purpose (tests-e2e/specs/consent-bar.spec.ts drives the bar in a
 * browser); a copy run from the package or a clone carries none of it.
 * The Privacy page at /privacy names each purpose and its tool, and
 * /docs answers a permanent redirect to the API reference.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { createMarsServer } from '../../src/server/server-app.js';
import { ROW_LINKS } from '../../assets/site-header.js';
import * as builtInScenarioModule from '../../src/engine/scenarios/index.js';
import { DEMO_EXECUTION, minutesForTurns, scenarioKeyPersonnel } from '../../src/cli/sim-config.js';
import { generateInitialPopulation } from '../../src/engine/core/agent-generator.js';
import { buildLandingReplay, type SavedRun } from '../../src/dashboard/src/landing/replayDigest.js';
import { minutesForTurns as dashboardMinutesForTurns } from '../../src/dashboard/src/components/quickstart/first-screen/effectiveLaunch.js';

const root = resolve(import.meta.dirname, '..', '..');

/** Wording that promises something a visitor cannot use yet. */
const PROMISES: ReadonlyArray<readonly [string, RegExp]> = [
  ['waitlist', /wait[\s-]?list/i],
  ['early access', /early[\s-]access/i],
  ['coming soon', /coming[\s-]soon/i],
  ['notify me', /notify[\s-]me/i],
  ['Q3 2026', /Q3[\s-]2026/i],
  ['coming in a later release', /coming in (a|an|the) [\w-]+ release/i],
];

function promisesIn(text: string): string[] {
  return PROMISES.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}

const LANDING_DESCRIPTION = "Paracosm runs digital twins of people, teams and worlds with AI agents. Change one thing and run each future from the same start. Fork and replay runs. Open source.";

let html = '';
/** The Privacy page at /privacy, which holds the disclosures the landing page's Privacy section held. */
let privacyPage = '';
let localSite = '';
let closeServer: () => Promise<void> = async () => {};

before(async () => {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-landing-'));
  // A copy run from the npm package or a clone, which is not the hosted demo.
  const env = { ...process.env, APP_DIR: appDir, PARACOSM_HOSTED_DEMO: undefined };
  const server = createMarsServer({ env, runPairSimulations: async () => {} });
  server.listen(0);
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  closeServer = async () => {
    server.close();
    await once(server, 'close');
    rmSync(appDir, { recursive: true, force: true });
  };
  localSite = `http://127.0.0.1:${port}`;
  const res = await fetch(`${localSite}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /^text\/html/);
  html = await res.text();
  const privacyRes = await fetch(`${localSite}/privacy`);
  assert.equal(privacyRes.status, 200);
  privacyPage = await privacyRes.text();
});

after(() => closeServer());

/** The Privacy page's main content: its heading, its date and every disclosure. */
function privacyText(): string {
  const start = privacyPage.indexOf('<main');
  assert.notEqual(start, -1, 'the Privacy page has no <main>');
  return privacyPage.slice(start, privacyPage.indexOf('</main>', start));
}

/** The markup of the landing page section with the given id, up to its closing tag. */
function section(id: string): string {
  const start = html.search(new RegExp(`<section\\b[^>]*\\sid="${id}"`));
  assert.notEqual(start, -1, `the landing page has no #${id} section`);
  return html.slice(start, html.indexOf('</section>', start));
}

test('the landing page promises nothing a visitor cannot use yet', () => {
  assert.deepEqual(promisesIn(html), []);
});

test('the landing page tells a visitor what to use today', () => {
  const getStarted = section('get-started');

  assert.match(getStarted, /npm install paracosm/, 'the section must carry the install line');
  assert.match(getStarted, /href="\/sim"/, 'the section must link the hosted dashboard');
  assert.match(getStarted, /href="\/docs"/, 'the section must link the API reference');
  const first = html.slice(html.indexOf('<section class="lp-first"'), html.indexOf('</section>', html.indexOf('<section class="lp-first"')));
  assert.match(first, /npm install paracosm/, 'the first screen must carry the install line');
  // One press starts a run: the key opens Watch, where the demo starts it (start=1).
  assert.match(first, /<a class="lp-key" href="\/sim\?start=1"/, 'the first screen must start a run in the hosted dashboard');
});

/** The markup from `open` up to the first `close` after it. */
function between(open: string, close: string): string {
  const start = html.indexOf(open);
  assert.notEqual(start, -1, `the landing page has no ${open}`);
  return html.slice(start, html.indexOf(close, start));
}

/** The words of a piece of markup, its tags removed until none remains, so a tag split by another reads as no words. */
function wordsOf(markup: string): string {
  let words = markup;
  let previous: string;
  do {
    previous = words;
    words = words.replace(/<[^<>]*>/g, '');
  } while (words !== previous);
  return words;
}

test('the get-started section links the API reference, the HTTP API reference and the Cookbook; the footer and the header’s Docs key open the API reference', () => {
  const httpApi = 'href="https://github.com/framerslab/paracosm/blob/master/docs/HTTP_API.md"';
  const cookbook = 'href="https://github.com/framerslab/paracosm/blob/master/docs/COOKBOOK.md"';
  // The header is the one header of every page: Run opens the demo and the
  // row's Docs key, which More's menu holds where the row has folded it,
  // names the API reference alone.
  const header = between('<header class="sh-bar"', '</header>');
  assert.match(header, /<a class="sh-key" data-tab="quickstart" data-fold-key="quickstart" href="\/sim" data-lp-demo="header">/);
  assert.match(header, /<a class="sh-key" data-fold-key="docs" href="\/docs"><span class="sh-label">Docs<\/span><\/a>/);
  assert.match(header, /<button type="button" class="sh-key sh-more" aria-haspopup="menu"/);
  assert.deepEqual(ROW_LINKS.find((link) => link.id === 'docs'), { id: 'docs', label: 'Docs', href: '/docs', description: 'The API reference and guides.' });
  const getStarted = section('get-started');
  assert.ok(getStarted.includes('href="/docs"'), 'the get-started section must link the API reference');
  assert.ok(getStarted.includes(httpApi), 'the get-started section must link docs/HTTP_API.md');
  assert.ok(getStarted.includes(cookbook), 'the get-started section must link docs/COOKBOOK.md');
  // The short foot links the API reference alone, as Docs.
  const footer = between('<nav class="ft-links"', '</nav>');
  assert.ok(footer.includes('<a href="/docs">Docs</a>'), 'the footer must link the API reference');
  assert.ok(!footer.includes(httpApi) && !footer.includes(cookbook), 'the footer leaves the HTTP API reference and the Cookbook to the get-started section');
});

test('every in-page link on the landing page lands on an element that exists', () => {
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]));
  const targets = [...new Set([...html.matchAll(/\shref="#([^"]+)"/g)].map((match) => match[1]))];

  // The served markup may hold none: the foot's links are pages, and the header's menu, which the browser builds, links the sections.
  assert.deepEqual(targets.filter((target) => !ids.has(target)), []);
  // The sections the header's menu opens are on the page.
  for (const id of ['features', 'how-it-works']) assert.ok(ids.has(id), `the landing page has #${id}`);
});

test('links from the landing page into this repository point at files that exist', () => {
  const linked = /https:\/\/github\.com\/framerslab\/paracosm\/(?:blob|tree)\/master\/([^"#?\s<]+)/g;
  const files = [...new Set([...html.matchAll(linked)].map((match) => match[1]))];

  assert.ok(files.length > 0, 'expected links into the repository on the landing page');
  assert.deepEqual(files.filter((file) => !existsSync(resolve(root, file))), []);
});

/** Number words the landing page uses for small counts, indexed by value. */
const COUNT_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

function countWord(count: number): string {
  const word = COUNT_WORDS[count];
  assert.ok(word, `no word for ${count}: extend COUNT_WORDS`);
  return word;
}

test('the scenarios section lists exactly the scenario files in scenarios/, and every scenario count on the page matches them', () => {
  const rows = [...section('scenarios').matchAll(/<li class="lp-scn" data-scenario="([^"]+)" data-people="(\d+)" data-turns="(\d+)">[\s\S]*?<span class="lp-scn-name"[^>]*>([^<]+)<\/span>[\s\S]*?<span class="lp-scn-summary"[^>]*>([^<]+)<\/span>/g)]
    .map((match) => ({ id: match[1], people: Number(match[2]), turns: Number(match[3]), name: match[4].replaceAll('&amp;', '&'), summary: match[5].replaceAll('&#39;', "'").replaceAll('&rsquo;', '\u2019') }));
  const listed = rows.map((row) => row.name).sort();
  const drafts = readdirSync(resolve(root, 'scenarios'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(resolve(root, 'scenarios', name), 'utf8')) as { id?: unknown; labels?: { name?: string; summary?: string }; setup?: { defaultPopulation?: number; defaultTurns?: number } })
    .filter((draft) => typeof draft.id === 'string');
  const inRepository = drafts.map((draft) => draft.labels?.name).sort();

  assert.deepEqual(
    listed,
    inRepository,
    'a scenario was added to or removed from scenarios/: update the cards, the count in the heading and the FAQ answer',
  );

  // The package root re-exports every built-in scenario from this module.
  const builtIns = Object.values(builtInScenarioModule).filter(
    (value) => typeof value === 'object' && value !== null && 'id' in value && 'labels' in value,
  ).length;
  const exported = countWord(builtIns);
  const more = countWord(inRepository.length - builtIns);

  // Each row's people, turns and summary are its file's.
  for (const draft of drafts) {
    const row = rows.find((candidate) => candidate.id === draft.id);
    assert.ok(row, `the scenarios section must carry a row for ${String(draft.id)}`);
    assert.equal(row.people, draft.setup?.defaultPopulation, `${row.name}'s people must be its file's`);
    assert.equal(row.turns, draft.setup?.defaultTurns, `${row.name}'s turns must be its file's`);
    assert.equal(row.summary, draft.labels?.summary, `${row.name}'s summary must be its file's`);
    const size = section('scenarios').slice(section('scenarios').indexOf(`data-scenario="${String(draft.id)}"`)).match(/<span class="lp-scn-size">([^<]+)<\/span>/)?.[1];
    assert.match(size ?? '', new RegExp(`^${row.people} [^<]+ \u00b7 ${row.turns} turns$`), `${row.name}'s size line must read its people and turns`);
  }
  assert.ok(section('scenarios').includes('>Start from a scenario</h2>'), 'the section heading must read "Start from a scenario"');
  assert.ok(section('scenarios').includes(`The engine ships with ${inRepository.length} scenarios`), `the lead must count ${inRepository.length} scenarios`);
  assert.ok(section('scenarios').includes(`All ${inRepository.length} scenario files on GitHub`), `the link must count ${inRepository.length} files`);
  assert.ok(section('scenarios').includes(`>Or start from one of the ${inRepository.length} scenarios</h3>`), `the list's heading must count ${inRepository.length} scenarios`);
  const faqCount = new RegExp(`exports ${exported} scenarios[^.]*?holds ${more} more`, 'g');
  assert.equal(
    [...html.matchAll(faqCount)].length,
    2,
    `the visible FAQ answer and its structured data must both say the package exports ${exported} and the repository holds ${more} more`,
  );
  const llmsFull = readFileSync(resolve(root, 'src', 'dashboard', 'public', 'llms-full.txt'), 'utf8');
  assert.match(llmsFull, new RegExp(`exports ${exported} scenarios[^.]*?holds ${more} more`), 'llms-full.txt must give the same counts');
});

test('Bring your own what-if is a form that opens Quickstart with its text, before the scenarios, with no written what-ifs', () => {
  const scenarios = section('scenarios');
  const form = scenarios.match(/<form\b[\s\S]*?<\/form>/)?.[0];
  assert.ok(form, 'the scenarios section must hold the what-if form');
  // A plain GET to /sim, so it works with scripts off: tab=quickstart, then the prompt, as the address Quickstart reads.
  assert.match(form, /^<form\b[^>]*\saction="\/sim"/, 'the form must send to /sim');
  assert.match(form, /^<form\b[^>]*\smethod="get"/, 'the form must send a GET');
  assert.match(form, /<input type="hidden" name="tab" value="quickstart">/, 'the form must carry tab=quickstart');
  assert.match(form, /<input type="hidden" name="start" value="1">/, 'the form must carry start=1: the demo compiles the what-if and starts its run');
  const field = form.match(/<textarea\b[^>]*>/)?.[0] ?? '';
  assert.match(field, /\sname="prompt"/, 'the field must send the prompt');
  assert.match(field, /\sid="lp-own-field"/);
  // With scripts off nothing else holds the text: 880 characters at up to 9 bytes each fit in 8,000 bytes of the address.
  assert.match(field, /\smaxlength="880"/, 'with scripts off the field must hold 880 characters at most, so the address fits the server');
  assert.match(field, /\srequired/, 'with scripts off an empty field must not send');
  assert.match(field, /\sminlength="200"/, 'with scripts off a what-if under the 200 characters the demo compiles must not send');
  assert.ok(form.indexOf('name="tab"') < form.indexOf('name="prompt"'), 'the address must read tab=quickstart before the prompt');
  // One visible heading names the form; the field's label stays for screen readers only.
  assert.equal((form.match(/<h3\b/g) ?? []).length, 1, 'the form must have one heading');
  assert.match(form, /<label class="lp-sr" for="lp-own-field">Your what-if<\/label>/, 'the field must carry its label, read by screen readers and not shown under the heading');
  assert.match(form, /<button\b[^>]*\stype="submit"[^>]*>[\s\S]*?Run this what-if[\s\S]*?<\/button>/, 'the form must carry its key');
  assert.ok(scenarios.indexOf('<form') < scenarios.indexOf('class="lp-scn-list"'), 'the form must come before the scenario list');
  assert.doesNotMatch(scenarios, /lp-whatif|prompt=/, 'no written what-if may be left');
});

/**
 * The scenarios whose rows open the Run tab's Digital twin side with their
 * example filled (POST /api/quickstart/simulate-intervention): the Digital
 * Twin's world, compiled from its file, is not a scenario a visitor picks,
 * and First Week With a Tool is one person, the world of the docs' worked
 * example.
 */
const TWIN_ROW_SCENARIOS = new Set(['t2d-glp1-protocol', 'product-first-week']);

test('each scenario row carries a Run this scenario key that starts that scenario on /sim, outside its summary, with no SCENARIO tag', async () => {
  const scenarios = section('scenarios');
  const ids = readdirSync(resolve(root, 'scenarios'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => (JSON.parse(readFileSync(resolve(root, 'scenarios', name), 'utf8')) as { id?: unknown }).id)
    .filter((id): id is string => typeof id === 'string');
  const rows = [...scenarios.matchAll(/<li class="lp-scn" data-scenario="([^"]+)"[^>]*>([\s\S]*?)<\/li>/g)];
  assert.deepEqual(rows.map((row) => row[1]).sort(), [...ids].sort(), 'every scenario file must have one row');
  for (const [, id, body] of rows) {
    const name = body.match(/<span class="lp-scn-name"[^>]*>([^<]+)<\/span>/)?.[1];
    const summary = body.match(/<summary\b[\s\S]*?<\/summary>/)?.[0] ?? '';
    assert.doesNotMatch(summary, /<a\b/, `${id}: a link inside the summary would open the row instead of the demo`);
    const key = body.match(/<a class="lp-scn-run" href="([^"]+)" data-lp-demo="scenario">Run<span class="lp-scn-run-more"> this scenario<\/span><span class="lp-sr">: ([^<]+)<\/span><\/a>/);
    assert.ok(key, `${id}: the row must carry its Run this scenario key`);
    if (TWIN_ROW_SCENARIOS.has(id)) {
      assert.equal(key[1], `/sim?tab=quickstart&amp;make=twin&amp;twin=${id}`, `${id}: the key must open the Run tab's Digital twin side on this scenario`);
    } else {
      assert.equal(key[1], `/sim/scenario/${id}?start=1`, `${id}: the key must start this scenario's run (start=1)`);
      // Followed on the server, the key makes this scenario the visitor's pick, and the dashboard starts its run.
      const picked = await fetch(`${localSite}${key[1]}`, { redirect: 'manual' });
      assert.equal(picked.status, 302, `${id}: the key's address must redirect to the dashboard`);
      assert.equal(picked.headers.get('location'), `/sim?start=1&tab=quickstart&pick=${encodeURIComponent(id)}`, `${id}: the redirect must keep start=1 and name the scenario it picked`);
      assert.match(picked.headers.getSetCookie().join('\n'), new RegExp(`paracosm_scenario=${encodeURIComponent(id)};`), `${id}: the key must pick this scenario`);
    }
    assert.equal(key[2], name, `${id}: the key's hidden words must name the scenario`);
    assert.ok(body.indexOf('</details>') < body.indexOf('class="lp-scn-run"'), `${id}: the key must sit outside the row's details`);
  }
  assert.doesNotMatch(scenarios, /<span class="lp-label">SCENARIO<\/span>/, 'no scenario row carries a SCENARIO tag');
});

test("the landing page's structured data parses and every FAQ entry has an answer", () => {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (match) => JSON.parse(match[1]) as {
      '@type'?: string;
      description?: string;
      mainEntity?: Array<{ name?: string; acceptedAnswer?: { text?: string } }>;
    },
  );
  for (const type of ['SoftwareApplication', 'TechArticle', 'WebSite']) {
    const entry = blocks.find((block) => block['@type'] === type);
    assert.equal(entry?.description, LANDING_DESCRIPTION, `${type} describes the digital twin API`);
  }

  const faq = blocks.find((block) => block['@type'] === 'FAQPage');

  assert.ok(faq?.mainEntity && faq.mainEntity.length > 0, 'expected a FAQPage block with questions');
  for (const entry of faq.mainEntity) {
    assert.ok(entry.name, 'a FAQ entry has no question');
    assert.ok(entry.acceptedAnswer?.text, `"${entry.name}" has no answer`);
  }
});

const SITE_SOURCES = ['src/dashboard', 'assets'];
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'dist']);
const PAGE_SOURCE = /\.(html|css|scss|ts|tsx|txt|xml|svg|md)$/;
const TEST_FILE = /\.test\.tsx?$/;

/** Every page source under `directory`: markup, styles, components and text files, build output and tests left out. */
function* pageSources(directory: string): Generator<string> {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name)) yield* pageSources(full);
    } else if (PAGE_SOURCE.test(entry.name) && !TEST_FILE.test(entry.name)) {
      yield full;
    }
  }
}

test('no page source under src/dashboard or assets promises a waitlist, early access or a feature that is coming soon', () => {
  const offenders: string[] = [];
  for (const base of SITE_SOURCES) {
    for (const file of pageSources(resolve(root, base))) {
      const found = promisesIn(readFileSync(file, 'utf8'));
      if (found.length > 0) offenders.push(`${relative(root, file)}: ${found.join(', ')}`);
    }
  }

  assert.deepEqual(offenders, []);
});

/** The script each analytics tool loads, as it appears in a page's markup. */
const ANALYTICS_SCRIPTS: ReadonlyArray<readonly [string, string]> = [
  ['Plausible', 'https://analytics.manic.agency/js/script.js'],
  ['Google Analytics', 'https://www.googletagmanager.com/gtag/js'],
  ['Microsoft Clarity', 'https://www.clarity.ms/tag/'],
];

/** The consent bar's script, which the server adds to the hosted demo's pages. */
const CONSENT_SCRIPT = /<script defer src="\/brand\/consent\/consent\.js\?v=[^"]+"><\/script>/;
const SEASON = '<script async src="/season.js"></script>';

function analyticsIn(page: string): string[] {
  return ANALYTICS_SCRIPTS.filter(([, script]) => page.includes(script)).map(([tool]) => tool);
}

/** The markup of a page up to its closing head tag. */
function headOf(page: string): string {
  const end = page.indexOf('</head>');
  assert.notEqual(end, -1, 'the page has no </head>');
  return page.slice(0, end);
}

/** The consent bar's configuration in a page's head, parsed. */
function consentConfigOf(page: string): { domain: string; ga: string; clarity: string; signal: boolean; path: string } {
  const match = headOf(page).match(/<script type="application\/json" id="paracosm-consent-config">([^<]*)<\/script>/);
  assert.ok(match, 'the head must carry the consent bar configuration');
  return JSON.parse(match[1]) as ReturnType<typeof consentConfigOf>;
}

let hostedDemo: Promise<{ site: string; close: () => Promise<void> }> | undefined;

/** The origin of a server started the way the hosted demo at paracosm.agentos.sh runs (PARACOSM_HOSTED_DEMO=true). */
async function hostedSite(): Promise<string> {
  hostedDemo ??= (async () => {
    const appDir = mkdtempSync(join(tmpdir(), 'paracosm-hosted-'));
    const env = { ...process.env, APP_DIR: appDir, PARACOSM_HOSTED_DEMO: 'true', PARACOSM_PLATFORM_API: undefined };
    const server = createMarsServer({
      env,
      runPairSimulations: async () => {},
      siteAnalyticsIds: { ga: 'G-UNIT0TEST0', clarity: 'unitconsent' },
    });
    server.listen(0);
    await once(server, 'listening');
    const { port } = server.address() as { port: number };
    return {
      site: `http://127.0.0.1:${port}`,
      close: async () => {
        server.close();
        await once(server, 'close');
        rmSync(appDir, { recursive: true, force: true });
      },
    };
  })();
  return (await hostedDemo).site;
}

after(async () => {
  if (hostedDemo) await (await hostedDemo).close();
});

/**
 * Serves a minimal page from docs/api, where the server reads the API
 * reference that TypeDoc writes, for the duration of `use`.
 */
async function withDocsPage<T>(use: (path: string) => Promise<T>): Promise<T> {
  const docsDir = resolve(root, 'docs', 'api');
  const name = `analytics-check-${process.pid}.html`;
  mkdirSync(docsDir, { recursive: true });
  writeFileSync(join(docsDir, name), '<!DOCTYPE html><html><head><title>check</title></head><body><p>check</p></body></html>');
  try {
    return await use(`/docs/${name}`);
  } finally {
    rmSync(join(docsDir, name), { force: true });
  }
}

test('a copy of Paracosm run from the package or a clone loads no analytics and no consent bar on its landing page or its API docs', async () => {
  assert.deepEqual(analyticsIn(html), [], 'the landing page');
  assert.doesNotMatch(html, CONSENT_SCRIPT, 'the landing page');
  assert.ok(!html.includes(SEASON), 'the landing page asks for no look of the hosted demo');
  const docsPage = await withDocsPage(async (path) => (await fetch(`${localSite}${path}`)).text());
  assert.deepEqual(analyticsIn(docsPage), [], 'an API docs page');
  assert.doesNotMatch(docsPage, CONSENT_SCRIPT, 'an API docs page');
  assert.ok(!docsPage.includes('data-consent-open'), 'an API docs page offers no analytics choices');
});

test("the hosted demo's landing page, API docs and dashboard carry the consent bar and no vendor tag", async (t) => {
  const site = await hostedSite();
  const pages: Array<[string, string, string]> = [
    ['the landing page', await (await fetch(`${site}/`)).text(), '/'],
    await withDocsPage<[string, string, string]>(async path => ['an API docs page', await (await fetch(`${site}${path}`)).text(), path]),
  ];
  const sim = await fetch(`${site}/sim`);
  if (sim.status === 503) {
    t.diagnostic('the dashboard is not built in this checkout (CI builds it before the tests)');
  } else {
    assert.equal(sim.status, 200);
    pages.push(['the dashboard page', await sim.text(), '/sim']);
  }

  for (const [name, page, path] of pages) {
    assert.deepEqual(analyticsIn(page), [], `${name} must load no tool before the visitor's answer`);
    assert.match(headOf(page), CONSENT_SCRIPT, `${name} must load the consent bar's script`);
    assert.equal(headOf(page).split(SEASON).length, 2, `${name} asks for the days' look once, and holds nothing back for it`);
    assert.ok(headOf(page).includes('<link rel="stylesheet" href="/brand/consent/consent.css?v='), `${name} must load the consent bar's stylesheet`);
    assert.deepEqual(consentConfigOf(page), { domain: 'paracosm.agentos.sh', ga: 'G-UNIT0TEST0', clarity: 'unitconsent', signal: false, path }, name);
    assert.match(page, /<body[^>]*\sdata-clarity-mask="True"/, `${name}: Clarity must mask the text and images of the whole page`);
    assert.equal(page.split('id="paracosm-consent-config"').length - 1, 1, `${name} must carry the bar once`);
  }
  assert.ok(pages[1][1].includes('data-consent-open'), 'the API docs footer must offer Analytics choices');
});

test('on the hosted demo a request that sends Sec-GPC: 1 gets a bar told to run nothing', async () => {
  const res = await fetch(`${await hostedSite()}/`, { headers: { 'Sec-GPC': '1' } });
  assert.equal(res.status, 200);
  assert.equal(consentConfigOf(await res.text()).signal, true);
});

test('a hosted demo with no edge before it answers the look of a day empty, and a local copy has none', async () => {
  const hosted = await fetch(`${await hostedSite()}/season.js`);
  assert.equal(hosted.status, 200);
  assert.match(hosted.headers.get('content-type') ?? '', /^text\/javascript/);
  assert.equal(await hosted.text(), '');
  assert.equal((await fetch(`${localSite}/season.js`)).status, 404);
});

test('the consent bar script and stylesheet are served from /brand/consent/', async () => {
  for (const [path, type] of [['/brand/consent/consent.js', 'application/javascript'], ['/brand/consent/consent.css', 'text/css']] as const) {
    const res = await fetch(`${localSite}${path}?v=test`);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get('content-type'), type, path);
  }
});

test('the Privacy page names each purpose, its tool and its role, the signal and the footer control', () => {
  const privacy = privacyText();

  for (const words of ['Count visits: Plausible Analytics', 'Measure use: Google Analytics 4', 'Record sessions: Microsoft Clarity']) {
    assert.ok(privacy.includes(words), `the Privacy page must name ${words}`);
  }
  assert.match(privacy, /Reject all, Choose and Accept all/, 'the Privacy page must name the bar\'s three keys');
  assert.match(privacy, /Google is our processor/, 'the Privacy page must name Google as a processor');
  assert.match(privacy, /independent controller/, 'the Privacy page must name Microsoft as an independent controller');
  assert.match(privacy, /uses no cookies/, 'the Privacy page must say Plausible is cookieless');
  assert.match(privacy, /Global Privacy Control or Do Not Track/, 'the Privacy page must name the privacy signal');
  assert.match(privacy, /Analytics choices/, 'the Privacy page must name the footer control');
  // The landing page's footer, and the Privacy page's own, link the page and hold the control.
  for (const [name, page] of [['the landing page', html], ['the Privacy page', privacyPage]] as const) {
    const start = page.indexOf('<nav class="ft-links"');
    assert.notEqual(start, -1, `${name} has a footer`);
    const footer = page.slice(start, page.indexOf('</nav>', start));
    assert.ok(footer.includes('<a href="/privacy">Privacy</a>'), `${name}'s footer must link the Privacy page`);
    assert.ok(footer.includes('<a href="/terms">Terms</a>'), `${name}'s footer must link the Terms page`);
    assert.ok(footer.includes('<button type="button" data-consent-open hidden>Analytics choices</button>'), `${name}'s footer must hold the Analytics choices control`);
  }
  assert.doesNotMatch(html, /\sid="privacy"/, 'the landing page holds no privacy section');
});

test('the served Privacy page explains who receives the first-screen events', () => {
  const privacy = privacyText();
  const paragraphs = [...privacy.matchAll(/<p\b[^>]*>(.*?)<\/p>/gs)].map(match => wordsOf(match[1]));
  const launches = paragraphs.find(text => text.includes('Viewing the Run screen')) ?? '';
  for (const action of ['pressing Start', 'opening a leader’s full prompt', 'a run opening or failing to start', 'seeing the daily limit', 'choosing a replay or Settings']) {
    assert.ok(launches.includes(action), action);
  }
  assert.match(launches, /Plausible counts.*Google Analytics 4 measures.*with your permission.*Microsoft Clarity marks.*by name.*recording/s);

  const navigation = paragraphs.find(text => text.includes('Opening How it works')) ?? '';
  assert.match(navigation, /switching between the two leaders.*choosing a section.*Plausible.*Google Analytics 4.*permission/s);
  assert.doesNotMatch(navigation, /Clarity/);
  assert.match(privacy, /counts full prompt reads separately by IP address in memory for one minute/);
  assert.match(privacy, /only fixed choices and ranges for the number of leaders/);
  assert.match(privacy, /count runs before you answer/);
  assert.match(privacy, /Reject all or its switch stops it/);
  assert.match(privacy, /Global Privacy Control or Do Not Track.*count included/);
});

test('the served Privacy page explains which saved run data can be seen and when it expires', () => {
  const privacy = privacyText();
  assert.match(privacy, /send its prompts to OpenAI or Anthropic.*includes any orders you write for a leader/);
  assert.match(privacy, /in a Digital Twin run, the subject and the change/);
  assert.match(privacy, /Digital Twin run that finishes is saved for replay.*one that fails or is stopped is not/);
  assert.doesNotMatch(privacy, /Digital Twin run is not saved/);
  assert.match(privacy, /saved Digital Twin run includes the subject and the change you described, with its result/);
  assert.match(privacy, /for a Digital Twin run, the subject and the change you described/);
  assert.match(privacy, /run's key can read them/);
  assert.match(privacy, /saves finished runs for replay.*scenario, its leaders, the sequence of turns, decisions and results.*brief you started from/);
  assert.match(privacy, /visitor cookie lets this browser list your saved runs.*Everyone can also see runs our team has pinned/);
  assert.match(privacy, /Anyone with a replay link can watch.*including any orders you wrote that appear in the replay/);
  assert.match(privacy, /own unpinned run, the original brief is visible only to your browser/);
  assert.match(privacy, /ten newer runs are saved for your browser/);
  assert.match(privacy, /50 unpinned replays in total, so a replay can be removed sooner/);
  assert.match(privacy, /Team runs that we pin stay outside these limits/);
  assert.match(privacy, /separate history of runs on this device.*Clearing this site's data.*removes that local history.*Saved replays on our server follow the limits above/);
  assert.doesNotMatch(privacy, /shows on no one else's/);
});

test('the served Privacy page carries one release date and keeps the standing disclosures', () => {
  const privacy = privacyText();
  const dates = [...privacy.matchAll(/<time\b[^>]*datetime="(\d{4}-\d{2}-\d{2})"[^>]*>([^<]+)<\/time>/g)];
  assert.equal(dates.length, 1);
  const [, iso, words] = dates[0];
  const date = new Date(iso + 'T00:00:00Z');
  assert.equal(date.toISOString().slice(0, 10), iso);
  assert.equal(words, new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(date));
  assert.match(privacy, /Updated\s+<time\b/);
  assert.match(privacy, /<code>paracosm_scenario<\/code>.*lasts 30 days.*<code>paracosm_visitor<\/code>.*lasts 30 days/);
  for (const cookie of ['_ga', '_ga_*', '_clck', '_clsk']) assert.ok(privacy.includes(`<code>${cookie}</code>`), cookie);
  assert.match(privacy, /server keeps your IP address with a count of your requests/);
  assert.match(privacy, /If you add API keys, we use them for the runs and chats you start/);
  assert.match(privacy, /This tab keeps them until it closes or you remove them in Settings\./);
  assert.match(privacy, /Our server holds them in memory while in use and for up to \d+ minutes afterward, then drops them/);
  assert.match(privacy, /Each key is sent only to the provider it belongs to/);
  assert.match(privacy, /Paracosm is for a general audience.*children under 13.*delete what we hold/);
  assert.match(privacy, /href="mailto:team@frame.dev"/);
  assert.match(privacy, /install from npm or run from the repository loads none of these tools/);
});

test('/docs and /docs/ answer a permanent redirect to the API reference', async () => {
  for (const path of ['/docs', '/docs/']) {
    const res = await fetch(`${localSite}${path}`, { redirect: 'manual' });
    assert.equal(res.status, 301, `${path} must answer 301`);
    assert.equal(res.headers.get('location'), '/docs/modules.html', `${path} must point at the module index`);
  }
});

test('the landing page title fits in 60 characters and leads with the digital twin API, as do the social titles', () => {
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
  assert.ok(title.length > 0 && title.length <= 60, `the title has ${title.length} characters: ${title}`);
  assert.equal(title, 'Paracosm: Open-Source Digital Twin API to Simulate What-Ifs');
  // Social cards cut near 60 characters, so the card title is the short form.
  const social = 'Paracosm: the open-source digital twin API';
  assert.equal(html.match(/<meta property="og:title" content="([^"]*)">/)?.[1], social);
  assert.equal(html.match(/<meta name="twitter:title" content="([^"]*)">/)?.[1], social);
});

test('the served landing page leads with the digital twin API and keeps what differs between timelines', () => {
  const lead = "Paracosm is an open-source digital twin API. AI agents run each future from the same start, so you can see where they part and why.";
  assert.equal(html.match(/<meta name="description" content="([^"]*)">/)?.[1], LANDING_DESCRIPTION);
  assert.equal(html.match(/<meta property="og:description" content="([^"]*)">/)?.[1], LANDING_DESCRIPTION);
  assert.equal(html.match(/<meta name="twitter:description" content="([^"]*)">/)?.[1], LANDING_DESCRIPTION);
  const leadMarkup = html.match(/<p class="hero-positioning[^"]*"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '';
  let leadWords = leadMarkup;
  for (let previous = ''; previous !== leadWords;) {
    previous = leadWords;
    leadWords = leadWords.replace(/<[^<>]*>/g, '');
  }
  assert.equal(leadWords.trim(), lead);
  // The lead's words "digital twin API" lead to the digital twin API page.
  assert.match(leadMarkup, /open-source <a href="\/digital-twin">digital twin API<\/a>\./);
  // The hosted twin runs only the changed arm and fork and replay need snapshots, so no copy promises both futures from one run or every run's fork and replay.
  assert.doesNotMatch(html, /run both futures|fork any turn|replay any run/);
  const banner = between('<section class="banner">', '</section>');
  assert.equal(banner.match(/<h2 class="rv">([^<]*)<\/h2>/)?.[1], 'Same start, same seed, divergent timelines.');
  assert.equal(banner.match(/<p class="rv">([^<]*)<\/p>/)?.[1], 'Compile a brief, change one thing between the timelines, such as who leads or an event at any turn, and watch where each one ends up.');
  // The lead offers two things to change between timelines, a leader's personality and an event at a past turn; an intervention on one subject is the Digital Twin's own surface.
  assert.doesNotMatch(html, /change one thing between them:[^.<]*intervention/);
  assert.doesNotMatch(html, /LLM leaders with HEXACO personalities play it out|Generate three actors/);
});

test("the dashboard page's one static h1 sits inside #root, which React clears when the dashboard mounts", async (t) => {
  const res = await fetch(`${localSite}/sim`);
  if (res.status === 503) {
    t.skip('the dashboard is not built in this checkout (CI builds it before the tests)');
    return;
  }
  const page = await res.text();
  const h1s = [...page.matchAll(/<h1[\s>]/g)].map((match) => match.index ?? -1);

  // Mounted, the dashboard renders its own h1 for the active tab (App.tsx).
  assert.equal(h1s.length, 1, 'the page must carry one static h1');
  assert.ok(h1s[0] > page.indexOf('<div id="root">'), 'the static h1 must sit inside #root');
});


test('the Privacy page names the address record and when it ends', () => {
  const privacy = privacyText();
  assert.match(privacy, /[Tt]o apply (?:its|the) usage limits/);
  assert.match(privacy, /server keeps your IP address with a count of your requests/);
  for (const kind of ['runs', 'Digital Twin runs', 'compiles', 'chat messages', 'run imports', 'Quickstart requests', 'generating leaders', 'grounding a scenario', 'reading a page']) {
    assert.ok(privacy.includes(kind), `names ${kind}`);
  }
  assert.match(privacy, /compile on your own model key.*site.s web search.*reads a page through it/);
  assert.match(privacy, /next UTC midnight/);
  assert.match(privacy, /next UTC hour for chat/);
  assert.match(privacy, /deletes ended counts from memory at its hourly cleanup.*updates its saved copy/);
  assert.match(privacy, /clears ended counts from the saved copy when it starts/);
  assert.match(privacy, /holds your address.*simultaneous runs on your own model key and open live views/);
  assert.match(privacy, /until the run is dropped or the view closes/);
  assert.doesNotMatch(privacy, /milliseconds/);
});

test("no page asks Google's font service for anything: the landing page, the API docs and the dashboard load their fonts from this site", async (t) => {
  const site = await hostedSite();
  const pages: Array<[string, string]> = [
    ['the landing page source', html],
    ['the hosted landing page', await (await fetch(`${site}/`)).text()],
    ['the local landing page', await (await fetch(`${localSite}/`)).text()],
    ['an API docs page', await withDocsPage(async (path) => (await fetch(`${site}${path}`)).text())],
    ['the dashboard source', readFileSync(resolve(root, 'src', 'dashboard', 'index.html'), 'utf-8')],
  ];
  const sim = await fetch(`${site}/sim`);
  if (sim.status === 503) t.diagnostic('the dashboard is not built in this checkout (CI builds it before the tests)');
  else pages.push(['the dashboard page', await sim.text()]);
  for (const [name, page] of pages) {
    assert.doesNotMatch(page, /fonts\.googleapis\.com|fonts\.gstatic\.com/, `${name} must not name Google's font hosts`);
    assert.ok(page.includes('/brand/fonts/fonts.css'), `${name} must load the site's own fonts`);
  }

  const css = await fetch(`${localSite}/brand/fonts/fonts.css`);
  assert.equal(css.status, 200);
  assert.equal(css.headers.get('content-type'), 'text/css');
  const sheet = await css.text();
  for (const family of ['Inter', 'JetBrains Mono']) assert.ok(sheet.includes(`font-family: '${family}'`), `the sheet must define ${family}`);
  const files = [...sheet.matchAll(/url\('(\/brand\/fonts\/[^']+\.woff2)'\)/g)].map(match => match[1]);
  assert.ok(files.length >= 2, 'the sheet must name its font files');
  for (const file of new Set(files)) {
    const res = await fetch(`${localSite}${file}`);
    assert.equal(res.status, 200, file);
    assert.equal(res.headers.get('content-type'), 'font/woff2', file);
  }
});

test('a font file is kept for 30 days and used while a browser asks again, and nothing else under /brand/ is', async () => {
  const sheet = readFileSync(resolve(root, 'assets', 'fonts', 'fonts.css'), 'utf-8');
  const files = new Set([...sheet.matchAll(/url\('(\/brand\/fonts\/[^']+\.woff2)'\)/g)].map(match => match[1]));
  assert.equal(files.size, 4, 'two families, each in Latin and Latin Extended');
  for (const file of files) {
    const kept = (await fetch(`${localSite}${file}`)).headers.get('cache-control') ?? '';
    assert.ok(Number(kept.match(/(?:^|[ ,])max-age=(\d+)/)?.[1]) >= 30 * 24 * 3600, `${file}: ${kept}`);
    assert.match(kept, /stale-while-revalidate=\d+/, file);
    // The name holds no hash of the file, so no browser is told it can never change.
    assert.doesNotMatch(kept, /immutable/, file);
  }
  for (const other of ['/brand/fonts/fonts.css', '/brand/site-header.css', '/brand/fonts/LICENSE-Inter.txt']) {
    assert.equal((await fetch(`${localSite}${other}`)).headers.get('cache-control'), 'public, max-age=300, s-maxage=60', other);
  }
});

test('a face of the same width stands in for each font, and every stack this site writes names it after the real one', () => {
  const read = (...path: string[]) => readFileSync(resolve(root, ...path), 'utf-8');
  const faces = [...read('assets', 'fonts', 'fonts.css').matchAll(/@font-face \{([^}]*)\}/g)].map(match => match[1]);
  const standIns = faces.filter(face => /font-family: '[^']+ Fallback'/.test(face));
  assert.deepEqual(standIns.map(face => face.match(/font-family: '([^']+)'/)?.[1]), ['Inter Fallback', 'Inter Fallback', 'JetBrains Mono Fallback']);
  for (const face of standIns) {
    assert.match(face, /src: local\('/, 'a stand-in is a face of the visitor\'s own computer');
    assert.doesNotMatch(face, /url\(/);
    for (const measure of ['size-adjust', 'ascent-override', 'descent-override', 'line-gap-override']) {
      assert.match(face, new RegExp(`${measure}: [\\d.]+%;`), measure);
    }
    assert.match(face, /unicode-range: U\+0000-/, 'a sign the real face lacks keeps the visitor\'s own font');
  }
  for (const sheet of ['assets/landing.css', 'assets/docs-theme/paracosm-override.css', 'assets/consent/consent.css']) {
    const css = read(...sheet.split('/'));
    for (const family of ['Inter', 'JetBrains Mono']) {
      for (const [stack] of css.matchAll(new RegExp(`'${family}',[^;{}]*`, 'g'))) {
        assert.ok(stack.startsWith(`'${family}', '${family} Fallback',`), `${sheet}: ${stack}`);
      }
    }
  }
});

test('the Privacy page says what the server keeps of a page view and for how long', () => {
  const privacy = privacyText();
  assert.match(privacy, /one of this site.s pages/, 'names what the page address is cut to');
  assert.match(privacy, /no referrer/, 'says no referrer is sent');
  assert.doesNotMatch(privacy, /referring site.s domain/, 'sends nothing of the referrer');
  assert.match(privacy, /full User-Agent/, 'names the whole User-Agent header as what Plausible receives');
  assert.match(privacy, /daily visitor identifier/, 'names what Plausible uses the address and User-Agent for');
  assert.match(privacy, /stores neither/, 'says Plausible keeps neither');
  assert.doesNotMatch(privacy, /browser.s name/, 'the User-Agent is more than the browser\'s name');
  assert.match(privacy, /holds your IP address in memory for one minute/, 'names the count limit and its length');
  assert.match(privacy, /never writes it to disk/, 'says the count limit is not saved');
});

/** The pinned pair run the landing page replays, as the repository keeps it. */
const pinnedRun = JSON.parse(readFileSync(resolve(root, 'src/dashboard/src/landing/pinned-run.json'), 'utf-8')) as SavedRun;
/** An earlier saved pair run, kept so that tests can quote its people, tools and turns while the page's run changes. */
const keptRun = JSON.parse(readFileSync(resolve(root, 'tests/fixtures/example-run/pinned-run.json'), 'utf-8')) as SavedRun;
/** The scenario files in scenarios/, as the dashboard's build reads them beside the pinned run. */
const scenarioFiles = readdirSync(resolve(root, 'scenarios'))
  .filter(name => name.endsWith('.json'))
  .map(name => JSON.parse(readFileSync(resolve(root, 'scenarios', name), 'utf-8')) as unknown);
/** Mars Genesis's own words about itself, as its scenario file states them. */
const marsSummary = (JSON.parse(readFileSync(resolve(root, 'scenarios/mars.json'), 'utf-8')) as { labels: { summary: string } }).labels.summary;

test('GET /landing-replay.json sends the digest the dashboard build wrote from the pinned pair run', async (t) => {
  if ((await fetch(`${localSite}/sim`)).status === 503) {
    t.skip('the dashboard is not built in this checkout (CI builds it before the tests)');
    return;
  }
  const res = await fetch(`${localSite}/landing-replay.json`);
  assert.equal(res.status, 200, 'CI builds the dashboard, which writes the digest, before the tests');
  assert.match(res.headers.get('content-type') ?? '', /^application\/json/);
  const digest = await res.json() as ReturnType<typeof buildLandingReplay>;
  assert.deepEqual(digest, buildLandingReplay(pinnedRun, scenarioFiles));

  assert.equal(digest.session, pinnedRun.session);
  assert.equal(digest.leaders.length, 2);
  assert.equal(digest.frames.length, digest.turns);
  for (const frame of digest.frames) {
    for (const side of frame.sides) {
      assert.ok(side.event && side.event !== 'Director generating...', `turn ${frame.turn} names its event`);
      assert.ok(side.decision, `turn ${frame.turn} names each decision`);
      assert.match(side.outcome, /^(risky|conservative)_(success|failure)$/);
      assert.equal(side.people.filter(person => person[2] === 1).length, side.population, `turn ${frame.turn}: the living people are the population`);
    }
  }
  const recorded = pinnedRun.events.find(event => event.event === 'verdict')!.data as { winner: string; winnerName: string };
  assert.deepEqual([digest.verdict.winnerCode, digest.verdict.winner], [recorded.winner, recorded.winnerName]);
  assert.ok(digest.leaders.some(leader => leader.name === recorded.winnerName), 'the winner is one of the two leaders');
  assert.deepEqual(digest.verdict.population, digest.frames.at(-1)!.sides.map(side => side.population));
  assert.ok(digest.cost.llmCalls > 0 && digest.cost.usd > 0, 'the run says what it cost');
  assert.deepEqual(buildLandingReplay(keptRun, scenarioFiles).verdict, {
    winner: 'Dietrich Voss', winnerCode: 'B', headline: 'Engineer wins on survival and prosperity despite slight morale edge A',
    population: [37, 43], splitTurn: 1, eventSplitTurn: 2,
  });
  assert.deepEqual(digest.input, { kind: 'premise', text: marsSummary }, 'the build reads what the run started from out of its scenario file');
});

test('the digest says what the pinned run started from: the team’s own preset run holds no brief, so its scenario file’s summary', () => {
  // The pinned run is the team's own Mars Genesis run from the scenario's
  // preset, not a visitor's: none of its frames carries a brief, so nothing
  // a visitor typed reaches the digest the landing page shows.
  const briefs = pinnedRun.events.filter(event => event.event === 'active_scenario' &&
    typeof (event.data as { seedText?: unknown }).seedText === 'string');
  assert.deepEqual(briefs, [], 'the pinned run holds no brief');
  const scenario = pinnedRun.events.find(event => event.event === 'active_scenario')?.data as { id?: unknown } | undefined;
  assert.equal(scenario?.id, 'mars-genesis');
  assert.deepEqual(buildLandingReplay(pinnedRun, scenarioFiles).input, { kind: 'premise', text: marsSummary });
});

test('a run compiled from a brief carries the brief, and a run with neither a brief nor its scenario’s summary fails the build, naming the run', () => {
  const brief = 'A colony of 30 on Mars has one year of supplies. Two commanders decide how hard to push the first greenhouse.';
  const withBrief = (seedText: unknown): SavedRun => ({
    ...pinnedRun,
    events: pinnedRun.events.map(event => event.event === 'active_scenario'
      ? { ...event, data: { ...event.data as Record<string, unknown>, seedText } }
      : event),
  });
  assert.deepEqual(buildLandingReplay(withBrief(`\n  ${brief}  \n`), scenarioFiles).input, { kind: 'brief', text: brief });
  // A replay that withholds the brief sends it as null: the scenario's own words stand.
  assert.deepEqual(buildLandingReplay(withBrief(null), scenarioFiles).input, { kind: 'premise', text: marsSummary });
  assert.deepEqual(buildLandingReplay(withBrief('   '), scenarioFiles).input, { kind: 'premise', text: marsSummary });
  assert.throws(() => buildLandingReplay(pinnedRun, []), new RegExp(`${pinnedRun.session} has no brief, and its scenario file states no summary`));
});

test('the digest keeps a tied verdict from the pinned run', () => {
  const tied: SavedRun = {
    ...pinnedRun,
    events: pinnedRun.events.map(event => event.event === 'verdict'
      ? { ...event, data: { ...event.data as Record<string, unknown>, winner: 'tie', winnerName: 'Tie' } }
      : event),
  };

  const { verdict } = buildLandingReplay(tied, scenarioFiles);
  assert.deepEqual({ ...verdict }, { ...verdict, winner: 'Tie', winnerCode: 'tie' });
});

test('turn 0 uses the Mars Genesis roster before either commander assigns department heads', () => {
  const replay = buildLandingReplay(pinnedRun, scenarioFiles);
  const mars = builtInScenarioModule.marsScenario;
  const generated = generateInitialPopulation(replay.seed, replay.start.year, scenarioKeyPersonnel(mars), 30);
  assert.deepEqual(
    replay.start.people.map(([name, department, alive, named]) => ({
      name: replay.names[name], department: replay.departments[department], alive: !!alive, featured: !!named,
    })),
    generated.map(agent => ({
      name: agent.core.name, department: agent.core.department, alive: agent.health.alive, featured: agent.narrative.featured,
    })),
  );
  const { start: _start, ...withoutStart } = pinnedRun as SavedRun & { start?: unknown };
  assert.throws(() => buildLandingReplay(withoutStart, scenarioFiles), /has no starting colony/);
});

test('the digest carries what each turn rested on: its tools with their fields, its reports with their sources, and the decisions, in the recorded order', () => {
  const replay = buildLandingReplay(keptRun, scenarioFiles);
  type Recorded = { type: string; leader: string; data: { turn: number; name?: string; department?: string; inputFields?: string[]; outputFields?: string[]; citationList?: Array<{ text: string; url: string }> } };
  const recorded = keptRun.events.filter(event => event.event === 'sim').map(event => event.data as Recorded);
  for (const frame of replay.frames) {
    const want = recorded.filter(event => event.data.turn === frame.turn && ['forge_attempt', 'specialist_done', 'decision_made'].includes(event.type));
    assert.deepEqual(
      frame.trace.map(item => [item.kind, replay.leaders[item.side].name]),
      want.map(event => [event.type === 'forge_attempt' ? 'tool' : event.type === 'specialist_done' ? 'report' : 'decision', event.leader]),
      `turn ${frame.turn}: the order the run recorded`,
    );
    frame.trace.forEach((item, order) => {
      const { data } = want[order];
      if (item.kind === 'tool') {
        const tool = frame.sides[item.side].tools[item.tool];
        assert.equal(tool.name, data.name);
        assert.deepEqual([tool.inputs, tool.outputs], [data.inputFields, data.outputFields]);
        assert.ok(tool.about, `${tool.name} says what it does`);
        assert.equal(tool.reason, '', 'a tool that passed has no reason against it');
      }
      if (item.kind === 'report') {
        assert.equal(replay.departments[item.department], data.department);
        const cited = item.sources.map(index => replay.sources[index]);
        assert.deepEqual(new Set(cited.map(source => `${source.text}|${source.url}`)), new Set(data.citationList!.map(source => `${source.text}|${source.url}`)));
        assert.ok(cited.every(source => /^https?:/.test(source.url)), 'every source has an address to open');
      }
    });
  }
  // Turn 2 of the first leader: the medical department's tool, as the run recorded it.
  const tool = replay.frames[1].sides[0].tools.find(candidate => candidate.name === 'perchlorate_water_risk_score');
  assert.equal(tool?.score, 0.98);
  assert.equal(tool?.department, 'medical');
});

test('the digest says each person’s mood at each turn, and what the people it names said of the turn’s event', () => {
  const replay = buildLandingReplay(keptRun, scenarioFiles);
  assert.ok(replay.start.people.every(person => person[4] === -1), 'the starting roster records no mood');
  for (const frame of replay.frames) {
    for (const side of frame.sides) {
      assert.ok(side.people.every(person => replay.moods[person[4]]), `turn ${frame.turn}: everyone has a mood`);
      assert.ok(side.words.length >= 8, `turn ${frame.turn}: the people who spoke are quoted`);
      assert.ok(side.words.every(([, words]) => words && !words.startsWith('Event "')), 'their words alone');
    }
  }
  const yuki = replay.names.indexOf('Dr. Yuki Tanaka');
  const turn2 = replay.frames[1].sides[0];
  assert.equal(replay.moods[turn2.people.find(person => person[0] === yuki)![4]], 'anxious');
  assert.match(turn2.words.find(([who]) => who === yuki)![1], /^Perchlorate in the water loop/);
});

test('a tool the judge rejected keeps the judge’s reason, and an address a page cannot open is left out', () => {
  const changed: SavedRun = {
    ...pinnedRun,
    events: pinnedRun.events.map(event => {
      if (event.event !== 'sim') return event;
      const sim = event.data as { type: string; data: Record<string, unknown> };
      if (sim.type === 'forge_attempt') return { ...event, data: { ...sim, data: { ...sim.data, approved: false, confidence: 0.41, errorReason: 'It returns a field its schema does not declare.' } } };
      if (sim.type === 'specialist_done') return { ...event, data: { ...sim, data: { ...sim.data, citationList: [{ text: 'A note', url: 'javascript:alert(1)' }, { text: 'A paper', url: 'https://example.org/paper' }] } } };
      return event;
    }),
  };
  const replay = buildLandingReplay(changed, scenarioFiles);
  const tools = replay.frames.flatMap(frame => frame.sides.flatMap(side => side.tools));
  assert.ok(tools.length > 0 && tools.every(tool => !tool.passed && tool.reason === 'It returns a field its schema does not declare.'));
  assert.deepEqual(replay.sources, [{ text: 'A note', url: '' }, { text: 'A paper', url: 'https://example.org/paper' }]);
});

test('each timeline keeps the birth name recorded for a shared agent id', () => {
  const replay = buildLandingReplay(keptRun, scenarioFiles);
  const snapshots = keptRun.events
    .filter(event => event.event === 'sim')
    .map(event => event.data as { type: string; leader: string; data: { turn: number; agents?: { agentId: string; name: string }[] } });
  const frame = replay.frames.find(frame => frame.turn === 5)!;
  const names = frame.sides.map((side, index) => {
    const snapshot = snapshots.find(event => event.type === 'systems_snapshot' && event.leader === replay.leaders[index].name && event.data.turn === frame.turn);
    const personIndex = snapshot?.data.agents?.findIndex(agent => agent.agentId === 'col-born-2066-8807') ?? -1;
    assert.notEqual(personIndex, -1);
    return replay.names[side.people[personIndex][0]];
  });
  assert.deepEqual(names, ['Sol Tanaka', 'Sol Yamamoto']);
  assert.equal(frame.sides[0].people[0][0], frame.sides[1].people[0][0], 'the same starting person shares a name index');
});

test('the replay reports only divergences recorded in the saved frames', () => {
  type TurnEvent = { type: string; leader: string; data: { turn: number; title?: string; outcome?: string } };
  const withoutDifferences = (types: string[]): SavedRun => ({
    ...pinnedRun,
    events: pinnedRun.events.map(event => {
      if (event.event !== 'sim') return event;
      const sim = event.data as TurnEvent;
      if (sim.leader !== 'Dietrich Voss' || !types.includes(sim.type)) return event;
      const peer = pinnedRun.events.filter(candidate => candidate.event === 'sim')
        .map(candidate => candidate.data as TurnEvent)
        .findLast(candidate => candidate.type === sim.type && candidate.leader === 'Aria Chen' && candidate.data.turn === sim.data.turn);
      assert.ok(peer);
      return { ...event, data: { ...sim, data: { ...sim.data, title: peer.data.title, outcome: peer.data.outcome } } };
    }),
  });

  const outcomeOnly = buildLandingReplay(withoutDifferences(['turn_start']), scenarioFiles);
  assert.ok(outcomeOnly.verdict.splitTurn);
  assert.equal(outcomeOnly.verdict.eventSplitTurn, null);
  assert.throws(() => buildLandingReplay(withoutDifferences(['turn_start', 'outcome']), scenarioFiles), /has no event or outcome split/);
});

test('the build refuses a pinned run that is not a pair of 6 to 8 turns, naming the run', () => {
  const status = pinnedRun.events.find(event => event.event === 'status') as { data: { actors: unknown[] } };
  const three: SavedRun = {
    ...pinnedRun,
    events: pinnedRun.events.map(event => event === status
      ? { event: 'status', data: { ...status.data, actors: [...status.data.actors, status.data.actors[0]] } }
      : event),
  };
  assert.throws(() => buildLandingReplay(three, scenarioFiles), new RegExp(`${pinnedRun.session} has 3 leaders`));
  const short: SavedRun = {
    ...pinnedRun,
    events: pinnedRun.events.filter(event => !(event.event === 'sim' && (event.data as { data: { turn?: number } }).data.turn! > 5)),
  };
  assert.throws(() => buildLandingReplay(short, scenarioFiles), new RegExp(`${pinnedRun.session} has 5 turns`));
});

/** Each turn's `turn_done.metrics` for a leader, as the pinned run recorded them. */
function turnMeasures(run: SavedRun, leader: string, turn: number): Record<string, number> {
  type Done = { type: string; leader: string; data: { turn: number; metrics?: Record<string, number> } };
  const done = run.events
    .filter(event => event.event === 'sim')
    .map(event => event.data as Done)
    .findLast(event => event.type === 'turn_done' && event.leader === leader && event.data.turn === turn);
  assert.ok(done?.data.metrics, `${leader} ends turn ${turn}`);
  return done.data.metrics;
}

/** Mars Genesis as its scenario file states it. */
const marsFile = JSON.parse(readFileSync(resolve(root, 'scenarios/mars.json'), 'utf-8')) as {
  metrics: Array<{ id: string; label: string; source: string; format: string; better?: string }>;
  world: { metrics: Record<string, { label: string; unit: string; initial: number; max?: number }> };
};

test('the digest carries every measure the pinned run tracks, in its scenario’s words, for both colonies at every turn and at turn 0', () => {
  const replay = buildLandingReplay(pinnedRun, scenarioFiles);
  const [a, b] = replay.leaders.map(leader => leader.name);
  const tracked = Object.keys(turnMeasures(pinnedRun, a, 1));
  assert.ok(tracked.length >= 6, 'the run tracks people, morale, food, power, modules and science');

  // Every key a turn's end holds, in the scenario's order, each with its file's label, unit, format and direction.
  assert.deepEqual(replay.measures.map(measure => measure.id).sort(), [...tracked].sort());
  assert.deepEqual(
    replay.measures.map(measure => measure.id),
    marsFile.metrics.map(entry => entry.source.replace(/^metrics\./, '')).filter(id => tracked.includes(id)),
    'the scenario’s own order',
  );
  for (const measure of replay.measures) {
    const entry = marsFile.metrics.find(item => item.id === measure.id)!;
    const field = marsFile.world.metrics[measure.id];
    assert.equal(measure.label, entry.label, `${measure.id}: the scenario’s label`);
    assert.equal(measure.format, entry.format === 'percent' ? 'percent' : 'number', `${measure.id}: its format`);
    assert.equal(measure.unit, ['', '%'].includes(field.unit) ? '' : field.unit, `${measure.id}: the unit its label does not say`);
    assert.equal(measure.better, 'higher');
  }
  assert.deepEqual(
    Object.fromEntries(replay.measures.map(measure => [measure.id, measure.unit]).filter(([, unit]) => unit)),
    { foodMonthsReserve: 'months', powerKw: 'kW' },
  );

  // Turn 0: the roster as the population, the scenario file's declared starts for the rest.
  assert.deepEqual(
    replay.start.metrics,
    replay.measures.map(measure => measure.id === 'population' ? replay.start.people.length : marsFile.world.metrics[measure.id].initial),
  );

  // Each turn: both colonies' values as their turns ended, kept to four decimals.
  for (const frame of replay.frames) {
    frame.sides.forEach((side, index) => {
      const recorded = turnMeasures(pinnedRun, index === 0 ? a : b, frame.turn);
      assert.deepEqual(
        side.metrics,
        replay.measures.map(measure => Math.round(recorded[measure.id] * 10_000) / 10_000),
        `turn ${frame.turn}, ${index === 0 ? a : b}`,
      );
    });
  }
  // The colonies part on what they hold: by the end at least one measure differs by a fifth or more.
  const end = replay.frames[replay.frames.length - 1].sides;
  assert.ok(end[0].metrics.some((value, index) => {
    const other = end[1].metrics[index];
    return value !== null && other !== null && Math.abs(value - other) >= 0.2 * Math.max(Math.abs(value), Math.abs(other));
  }));
});

test('another run’s measures read its own scenario: labels, units, direction, a 0 to 100 percent, a recorded start, and a measure with no start fails the build', () => {
  type Done = { type: string; leader: string; data: { turn: number; metrics?: Record<string, number> } };
  // A run whose turns also track water and a 0 to 100 index, from a scenario that says fewer litres is better.
  const extended: SavedRun = {
    ...pinnedRun,
    start: { ...pinnedRun.start!, metrics: { powerKw: 450 } },
    events: pinnedRun.events.map(event => {
      if (event.event !== 'sim' || (event.data as Done).type !== 'turn_done') return event;
      const done = event.data as Done;
      const extra = { waterLitersPerDay: 800 - done.data.turn * 10, stabilityIndex: 40 + done.data.turn };
      return { ...event, data: { ...done, data: { ...done.data, metrics: { ...done.data.metrics, ...extra } } } };
    }),
  };
  const mars = JSON.parse(JSON.stringify(scenarioFiles.find(file => (file as { id?: string }).id === 'mars-genesis'))) as {
    metrics: Array<Record<string, unknown>>;
    world: { metrics: Record<string, Record<string, unknown>> };
  };
  mars.metrics.push({ id: 'water', label: 'Water drawn', source: 'metrics.waterLitersPerDay', format: 'number', better: 'lower' });
  mars.world.metrics.stabilityIndex = { id: 'stabilityIndex', label: 'Stability', unit: '%', type: 'number', initial: 50, min: 0, max: 100, category: 'metric' };
  const files = scenarioFiles.map(file => (file as { id?: string }).id === 'mars-genesis' ? mars : file);

  const replay = buildLandingReplay(extended, files);
  const water = replay.measures.findIndex(measure => measure.id === 'waterLitersPerDay');
  const stability = replay.measures.findIndex(measure => measure.id === 'stabilityIndex');
  const power = replay.measures.findIndex(measure => measure.id === 'powerKw');
  assert.deepEqual(replay.measures[water], { id: 'waterLitersPerDay', label: 'Water drawn', unit: 'L/day', format: 'number', better: 'lower' });
  assert.deepEqual(replay.measures[stability], { id: 'stabilityIndex', label: 'Stability', unit: '', format: 'percent', better: 'higher' });
  assert.ok(water < stability, 'declared measures come before the world’s others');
  assert.equal(replay.start.metrics[water], 800, 'the declared start');
  assert.equal(replay.start.metrics[stability], 0.5, 'a 0 to 100 percent is kept as a fraction');
  assert.equal(replay.start.metrics[power], 450, 'the start the run recorded wins');
  assert.equal(replay.frames[2].sides[1].metrics[stability], 0.43);
  assert.equal(replay.frames[2].sides[0].metrics[water], 770);

  // A measure with no start anywhere fails the build and names the run.
  const unstarted: SavedRun = {
    ...extended,
    events: extended.events.map(event => {
      if (event.event !== 'sim' || (event.data as Done).type !== 'turn_done') return event;
      const done = event.data as Done;
      return { ...event, data: { ...done, data: { ...done.data, metrics: { ...done.data.metrics, harvestTons: 3 } } } };
    }),
  };
  assert.throws(() => buildLandingReplay(unstarted, files), new RegExp(`${pinnedRun.session} has no starting value for harvestTons`));
});

test('a percent field with no ceiling takes its scale from its start and its values, and a label that names its unit keeps it once', () => {
  type Done = { type: string; leader: string; data: { turn: number; metrics?: Record<string, number> } };
  // A stress index held in points (0 to 100) whose field declares no ceiling and a start of 0.5 points.
  const run: SavedRun = {
    ...pinnedRun,
    events: pinnedRun.events.map(event => {
      if (event.event !== 'sim' || (event.data as Done).type !== 'turn_done') return event;
      const done = event.data as Done;
      return { ...event, data: { ...done, data: { ...done.data, metrics: { ...done.data.metrics, stressIndex: 40 + done.data.turn } } } };
    }),
  };
  const mars = JSON.parse(JSON.stringify(scenarioFiles.find(file => (file as { id?: string }).id === 'mars-genesis'))) as {
    metrics: Array<Record<string, unknown>>;
    world: { metrics: Record<string, Record<string, unknown>> };
  };
  mars.world.metrics.stressIndex = { id: 'stressIndex', label: 'Stress', unit: '%', type: 'number', initial: 0.5, category: 'metric' };
  mars.metrics = mars.metrics.map(entry => entry.id === 'powerKw' ? { ...entry, label: 'Power (kW)' } : entry);
  const files = scenarioFiles.map(file => (file as { id?: string }).id === 'mars-genesis' ? mars : file);

  const replay = buildLandingReplay(run, files);
  const stress = replay.measures.findIndex(measure => measure.id === 'stressIndex');
  assert.equal(replay.measures[stress].format, 'percent');
  assert.equal(replay.frames[2].sides[0].metrics[stress], 0.43, 'a value of 43 points reads 43%, never 4,300%');
  assert.equal(replay.start.metrics[stress], 0.005, 'the start is read in the same points');
  const power = replay.measures.find(measure => measure.id === 'powerKw');
  assert.deepEqual([power?.label, power?.unit], ['Power (kW)', ''], 'the label names kW, so the unit is not repeated');
  assert.equal(replay.measures.find(measure => measure.id === 'foodMonthsReserve')?.unit, 'months', 'a label that does not name its unit keeps it');
});

test('turn 0 reads the starts a run’s opening event records when the run holds no start of its own: a launch with its own resources', () => {
  // The server opens a pair run with its active_scenario event carrying the
  // common starting colony as the kernel built it, after the launch's own
  // starting resources (src/runtime/orchestrator/snapshot-agents.ts).
  const overridden: SavedRun = {
    ...pinnedRun,
    start: { agents: pinnedRun.start!.agents },
    events: pinnedRun.events.map(event => event.event === 'active_scenario'
      ? { ...event, data: { ...event.data as Record<string, unknown>, startingColony: { metrics: { powerKw: 520, foodMonthsReserve: 24, morale: 0.7 } } } }
      : event),
  };
  const replay = buildLandingReplay(overridden, scenarioFiles);
  const startOf = (id: string) => replay.start.metrics[replay.measures.findIndex(measure => measure.id === id)];
  assert.equal(startOf('powerKw'), 520, 'the launch’s own power, not the scenario’s 400');
  assert.equal(startOf('foodMonthsReserve'), 24, 'the launch’s own food, not the scenario’s 18');
  assert.equal(startOf('morale'), 0.7);
  assert.equal(startOf('population'), replay.start.people.length, 'a start the event does not record keeps the roster');
  assert.equal(startOf('infrastructureModules'), marsFile.world.metrics.infrastructureModules.initial, 'and the scenario’s declared start');

  // A start the run records itself still wins over the event's.
  const recorded = buildLandingReplay({ ...overridden, start: { ...overridden.start!, metrics: { powerKw: 610 } } }, scenarioFiles);
  assert.equal(recorded.start.metrics[recorded.measures.findIndex(measure => measure.id === 'powerKw')], 610);
});

test('the served landing page falls back to the demo when the pinned run is absent and says what a run costs', async () => {
  assert.equal((await fetch(`${localSite}/sessions/${pinnedRun.session}`)).status, 404);
  assert.match(html, /class="lp-open" href="\/sim" data-lp-demo="replay">Open the demo<\/a>/, 'with no saved run to open, the link says it opens the demo');
  assert.doesNotMatch(html, /Open this run in the demo/, 'nothing promises a run this server does not hold');
  assert.doesNotMatch(html, /__LANDING_[A-Z_]+__/, 'every landing fill is filled');
  assert.doesNotMatch(html, /registry\.npmjs\.org|api\.github\.com/, 'the page asks npm and GitHub nothing');
  assert.match(html, /<span class="lp-key-line">Runs on this server’s API keys\.<\/span>/, 'a copy from the package or a clone runs on its own keys');
  const trust = html.slice(html.indexOf('<ul class="lp-trust"'), html.indexOf('</ul>', html.indexOf('<ul class="lp-trust"')));
  const version = (JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf-8')) as { version: string }).version;
  for (const fact of ['Open-source simulation engine in TypeScript', 'Apache-2.0', 'Built on <a href="https://agentos.sh">AgentOS</a>', `v${version} on npm`]) {
    assert.ok(trust.includes(fact), fact);
  }

  for (let turns = 1; turns <= 20; turns++) {
    assert.equal(minutesForTurns(turns), dashboardMinutesForTurns(turns), `the server and the dashboard time ${turns} turns alike`);
  }
  const hosted = await (await fetch(`${await hostedSite()}/`)).text();
  assert.match(hosted, /class="lp-open" href="\/sim" data-lp-demo="replay">Open the demo<\/a>/);
  const minutes = minutesForTurns(DEMO_EXECUTION.maxTurns);
  const figure = `${Math.floor(minutes) || ''}${minutes % 1 ? '½' : ''}`;
  assert.ok(hosted.includes(`<span class="lp-key-line">A free run, about ${figure} minutes</span>`), `the hosted demo's key says a free run takes about ${figure} minutes`);
  assert.ok(hosted.includes(`aria-label="Run a what-if in the demo: a free run, about ${Math.floor(minutes)}${minutes % 1 ? ' and a half' : ''} minutes"`));
});
