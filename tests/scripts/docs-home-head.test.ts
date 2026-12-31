import test from 'node:test';
import assert from 'node:assert/strict';

import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

import {
  DOCS_HOME_DESCRIPTION,
  DOCS_HOME_EXAMPLE,
  DOCS_HOME_HEADING,
  DOCS_HOME_TITLE,
  DOCS_HOME_URL,
  DOCS_PAGES,
  docsTree,
  docsTreeHtml,
  openDocsPage,
  quickstartExample,
  rewriteDocsPage,
} from '../../scripts/docs-home-head.mjs';
import { KEYS_SCRIPT } from '../../src/server/site-pages.js';

// The head and page title TypeDoc 0.28 writes (layouts/default.tsx, partials/header.tsx).
const typedocPage = (title: string, heading: string) =>
  '<!DOCTYPE html><html class="default" lang="en"><head><meta charset="utf-8"/><meta http-equiv="x-ua-compatible" content="IE=edge"/>' +
  `<title>${title}</title><meta name="description" content="Documentation for paracosm"/>` +
  '<meta name="viewport" content="width=device-width, initial-scale=1"/></head><body>' +
  '<div class="container container-main"><div class="col-content"><div class="tsd-page-title">\n' +
  `<ul class="tsd-breadcrumb" aria-label="Breadcrumb"></ul>\n<h1>${heading}</h1></div>\n<details></details></div></div></body></html>`;

test('the docs home names the digital twin API, points at itself and shows its h1 and lead', () => {
  const html = rewriteDocsPage(typedocPage('paracosm - v0.9.1240', 'paracosm - v0.9.1240'), 'modules.html');
  assert.equal(html.match(/<title>([^<]*)<\/title>/)?.[1], DOCS_HOME_TITLE);
  assert.equal(html.match(/<meta name="description" content="([^"]*)"/)?.[1], DOCS_HOME_DESCRIPTION);
  assert.match(DOCS_HOME_DESCRIPTION, /open-source digital twin API/);
  assert.equal(html.match(/<link rel="canonical" href="([^"]*)"/)?.[1], DOCS_HOME_URL);
  assert.equal(html.match(/<meta property="og:url" content="([^"]*)"/)?.[1], DOCS_HOME_URL);
  assert.deepEqual([...html.matchAll(/<h1\b[^>]*>([^<]*)<\/h1>/g)].map(m => m[1]), [DOCS_HOME_HEADING]);
  assert.match(html, /<p class="pdh-home-lead">Paracosm runs a digital twin of a person/);
  assert.doesNotMatch(html, /Documentation for paracosm|paracosm - v/);
});

test('each module page the sitemap lists gets its own title, description and canonical link', () => {
  const modulePages = Object.keys(DOCS_PAGES).filter(page => page.startsWith('modules/'));
  assert.equal(modulePages.length, 7);
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const page of modulePages) {
    const html = rewriteDocsPage(typedocPage('paracosm/core | paracosm - v0.9.1240', 'Module paracosm/core'), page);
    titles.add(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '');
    descriptions.add(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '');
    assert.equal(html.match(/<link rel="canonical" href="([^"]*)"/)?.[1], `https://paracosm.agentos.sh/docs/${page}`);
    // A module page keeps TypeDoc's heading.
    assert.match(html, /<h1>Module paracosm\/core<\/h1>/);
  }
  assert.equal(titles.size, modulePages.length, 'no two module pages share a title');
  assert.equal(descriptions.size, modulePages.length, 'no two module pages share a description');
});

test('rewriting TypeDoc output twice leaves each page with one set of metadata', () => {
  for (const page of ['index.html', 'modules.html', 'modules/paracosm.html']) {
    const output = rewriteDocsPage(typedocPage('paracosm', 'paracosm'), page);
    assert.equal(rewriteDocsPage(output, page), output);
  }
});

test('a guide gets its own head, the text sizes of a guide and a box for each table, however often it is rewritten', () => {
  const page = 'documents/Conversation_twins.html';
  // What TypeDoc 0.28 writes for a Markdown document (templates/document.tsx): no page title, the text in one panel.
  const guide = typedocPage('Conversation twins | paracosm - v0.9.1240', 'x').replace(/<h1>x<\/h1>/, '').replace(
    '<details></details>',
    '<div class="tsd-panel tsd-typography"><h1 id="conversation-twins">Conversation twins</h1>\n<table>\n<tbody><tr><td>a</td></tr></tbody>\n</table>\n<p>b</p><table><tbody></tbody></table></div>',
  );
  const html = rewriteDocsPage(guide, page);
  assert.equal(html.match(/<link rel="canonical" href="([^"]*)"/)?.[1], `https://paracosm.agentos.sh/docs/${page}`);
  assert.match(html, /<title>Conversation twins: [^<]+<\/title>/);
  assert.match(html, /<div class="tsd-panel tsd-typography pdh-guide"><h1 id="conversation-twins">/);
  assert.equal(html.match(/<div class="pdh-table" tabindex="0"><table>/g)?.length, 2);
  assert.equal(html.match(/<\/table><\/div>/g)?.length, 2, "each table's box closes right after it");
  assert.equal(rewriteDocsPage(html, page), html);
  assert.throws(() => rewriteDocsPage(typedocPage('x', 'y'), page), /Conversation_twins\.html: no document panel/);
});

test('a page without the markup TypeDoc writes stops the docs build', () => {
  assert.throws(() => rewriteDocsPage('<html><head></head></html>', 'modules.html'), /modules\.html: no <title>/);
  assert.throws(() => rewriteDocsPage('<title>x</title>', 'index.html'), /index\.html: no description/);
  const noHeading = typedocPage('paracosm - v0.9.1240', 'paracosm - v0.9.1240').replace(/<h1>[^<]*<\/h1>/, '');
  assert.throws(() => rewriteDocsPage(noHeading, 'modules.html'), /modules\.html: no page title h1/);
  assert.throws(() => rewriteDocsPage(typedocPage('x', 'y'), 'classes/Nope.html'), /classes\/Nope\.html: no words/);
});

test("the docs home sets the README's Quickstart example and the install line beside its heading, with a search field", () => {
  const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf-8');
  assert.equal(DOCS_HOME_EXAMPLE, quickstartExample(readme));
  assert.match(DOCS_HOME_EXAMPLE, /^import \{ WorldModel \} from 'paracosm';/);
  const html = rewriteDocsPage(typedocPage('paracosm - v0.9.1240', 'paracosm - v0.9.1240'), 'modules.html');
  const example = html.match(/<pre class="pdh-code-body" tabindex="0"><code id="pdh-example" translate="no">([\s\S]*?)<\/code><\/pre>/)?.[1] ?? '';
  const read = example.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  assert.equal(read, DOCS_HOME_EXAMPLE, 'the panel holds the README example, word for word');
  assert.match(html, /<code id="pdh-install" translate="no">npm install paracosm<\/code>/);
  assert.match(html, /<form class="pdh-home-search" role="search" hidden>[\s\S]*?aria-label="Search the API"[\s\S]*?aria-label="Search the docs"[\s\S]*?<\/form>/);
  for (const name of ['Copy the install command', 'Copy the example']) assert.match(html, new RegExp(`aria-label="${name}" hidden>Copy</button>`));
  assert.throws(() => quickstartExample('# Paracosm\n\n## Install\n'), /no TypeScript example under "## Quickstart"/);
});

test('the docs home exposes reciprocal AgentOS Docs links and the #digital-twin-api section across TypeDoc 0.28 layouts', () => {
  // Realistic TypeDoc 0.28.20 layout with .col-sidebar, footer, and overlay before </body>.
  const typedocWithSidebar =
    '<!DOCTYPE html><html class="default" lang="en"><head><meta charset="utf-8"/>' +
    '<title>paracosm - v0.9.1240</title><meta name="description" content="Documentation for paracosm"/></head><body>' +
    '<div class="container container-main"><div class="col-content"><div class="tsd-page-title">\n' +
    '<ul class="tsd-breadcrumb" aria-label="Breadcrumb"></ul>\n<h1>paracosm - v0.9.1240</h1></div>\n' +
    '<section class="tsd-panel-group tsd-member-group"><h2>Modules</h2></section></div>\n' +
    '<div class="col-sidebar"><div class="page-menu"></div><div class="site-menu"></div></div></div>' +
    '<footer><p class="tsd-generator">Generated using TypeDoc</p></footer><div class="overlay"></div></body></html>';

  const html = rewriteDocsPage(typedocWithSidebar, 'modules.html');
  assert.match(html, /<nav class="pdh-agentos-nav" aria-label="AgentOS documentation">/);
  for (const href of [
    'https://docs.agentos.sh/features/paracosm',
    'https://docs.agentos.sh/features/paracosm-digital-twin',
    'https://docs.agentos.sh/paracosm/paracosm',
    'https://docs.agentos.sh/',
  ]) {
    assert.ok(html.includes(`href="${href}"`), `docs home links ${href}`);
  }
  assert.match(
    html,
    /<section class="pdh-twin" id="digital-twin-api" aria-labelledby="pdh-twin-heading">[\s\S]*?<\/section><!-- \/paracosm:docs-twin --><\/div>\s*<div class="col-sidebar">/,
    '#digital-twin-api sits inside .col-content immediately before .col-sidebar',
  );
  assert.equal(rewriteDocsPage(html, 'modules.html'), html, 'idempotent across rewrites on TypeDoc 0.28 layout');
  assert.match(html, /<code id="pdh-twin-install-cmd" translate="no">npm i paracosm @framers\/agentos<\/code>/);
  assert.ok(html.includes('YOUR_API_KEY'), 'digital twin samples use YOUR_API_KEY placeholder for provider credentials');
  assert.ok(html.includes('YOUR_ADMIN_TOKEN'), 'platform API sample uses distinct YOUR_ADMIN_TOKEN placeholder');
  assert.doesNotMatch(html, /sk-[A-Za-z0-9]{10,}/);
});

// The side tree as TypeDoc 0.28 packs it into assets/navigation.js (plugins/NavigationPlugin.tsx).
const TREE = [
  { text: 'Conversation twins', path: 'documents/Conversation_twins.html', kind: 8388608 },
  { text: 'paracosm', path: 'modules/paracosm.html', kind: 2, children: [
    { text: 'WorldModel', path: 'classes/paracosm.WorldModel.html', kind: 128 },
    { text: 'core', path: 'modules/paracosm_core.html', kind: 2, children: [
      { text: 'SeededRng', path: 'classes/paracosm_core.SeededRng.html', kind: 128 },
    ] },
  ] },
];
const PACKED_TREE = `window.navigationData = "${deflateSync(Buffer.from(JSON.stringify(TREE))).toString('base64')}"`;

// What TypeDoc 0.28 writes around every page: its scripts, the line that hides the body, and the list its script fills.
const wholePage = (base: string) =>
  `<!DOCTYPE html><html class="default" lang="en" data-base="${base}"><head><meta charset="utf-8"/><title>x</title>` +
  `<link rel="stylesheet" href="${base}assets/style.css"/><script defer src="${base}assets/main.js"></script>` +
  `<script async src="${base}assets/search.js" id="tsd-search-script"></script><script async src="${base}assets/navigation.js" id="tsd-nav-script"></script></head><body>` +
  '<script>document.documentElement.dataset.theme = localStorage.getItem("tsd-theme") || "os";document.body.style.display="none";' +
  'setTimeout(() => window.app?app.showPage():document.body.style.removeProperty("display"),500)</script>' +
  '<div class="col-sidebar"><div class="site-menu"><nav class="tsd-navigation"><a href="../modules.html">paracosm</a>\n' +
  '<ul class="tsd-small-nested-navigation" id="tsd-nav-container">\n<li>Loading...</li></ul></nav></div></div></body></html>';

test('a page of the reference is never hidden, asks for its fonts first and carries its side tree', () => {
  const tree = docsTree(PACKED_TREE);
  assert.deepEqual(tree, TREE);
  const html = openDocsPage(wholePage('../'), 'classes/paracosm_core.SeededRng.html', tree);
  assert.doesNotMatch(html, /style\.display\s*=/, 'the body is never hidden');
  assert.match(html, /dataset\.theme = localStorage\.getItem\("tsd-theme"\) \|\| "os";/, 'the look TypeDoc sets stays');
  const fonts = [...html.matchAll(/<link rel="preload" href="([^"]+)" as="font" type="font\/woff2" crossorigin>/g)];
  assert.deepEqual(fonts.map(match => match[1]), ['/brand/fonts/inter-latin-wght-normal.woff2', '/brand/fonts/jetbrains-mono-latin-wght-normal.woff2']);
  assert.ok(html.indexOf('as="font"') < html.indexOf('rel="stylesheet"'), 'before the first stylesheet');
  assert.ok(html.includes(KEYS_SCRIPT), 'the line every page marks its keys with (src/server/site-pages.ts)');
  // The tree is written once, for good: TypeDoc's script finds no list to fill and the page asks for no navigation script.
  assert.doesNotMatch(html, /Loading\.\.\.|tsd-nav-container|navigation\.js/);
  assert.match(html, /<a href="\.\.\/classes\/paracosm_core\.SeededRng\.html" class="current" aria-current="page">/);
  assert.equal(html.match(/<details [^>]*open>/g)?.length, 2, 'both branches that lead to the page are open');
  assert.equal(openDocsPage(html, 'classes/paracosm_core.SeededRng.html', tree), html, 'opened once however often it is written');
});

test("the side tree holds the elements TypeDoc's script builds, each branch's link beside its toggle", () => {
  const html = docsTreeHtml(TREE, 'documents/Conversation_twins.html', './');
  assert.match(html, /^<li><a href="documents\/Conversation_twins\.html" class="current" aria-current="page"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" class="tsd-kind-icon" aria-label="Document"><use href="assets\/icons\.svg#icon-8388608"><\/use><\/svg><span>Conversation twins<\/span><\/a><\/li>/);
  assert.doesNotMatch(html, / open>/, 'no branch leads to this page, so none is open');
  assert.match(html, /<li class="tsd-fixed-accordion-row"><details class="tsd-accordion"><summary class="tsd-accordion-summary" data-key="paracosm\$core" aria-label="Toggle core">/);
  assert.match(html, /<\/details><a href="modules\/paracosm_core\.html" class="tsd-extracted-summary-link">/);
  assert.doesNotMatch(html, /<summary[^>]*>(?:(?!<\/summary>).)*<a /, 'no link stands inside a toggle');
  assert.match(html, /<span>World<wbr\/>Model<\/span>/, 'a name breaks where TypeDoc breaks it');
  assert.equal(html.match(/<a href=/g)?.length, 5, 'every page of the reference has its link');
});

test('the docs home, which shows no side tree, carries none, and a page without the markup TypeDoc writes stops the docs build', () => {
  const home = openDocsPage(wholePage('./'), 'modules.html', TREE);
  assert.match(home, /<ul class="tsd-small-nested-navigation"><\/ul>/);
  assert.doesNotMatch(home, /style\.display\s*=/);
  const page = 'modules/paracosm.html';
  assert.throws(() => openDocsPage(wholePage('../').replace('document.body.style.display="none";', ''), page, TREE), /no script that hides the body/);
  assert.throws(() => openDocsPage(wholePage('../').replace('id="tsd-nav-container"', ''), page, TREE), /no side tree list/);
  assert.throws(() => openDocsPage(wholePage('../').replace('id="tsd-nav-script"', ''), page, TREE), /no navigation script/);
  assert.throws(() => docsTree('window.navigationData = {}'), /no navigation data/);
});
