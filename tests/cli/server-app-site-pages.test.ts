/**
 * The site's About, FAQ, Contact, Privacy and Terms pages, served by the real
 * server.
 *
 * Each answers 200 at its own address with its own title, description and
 * canonical link, under the one header of every page (assets/site-header.js),
 * with the open page marked once, by its key in the row (About, FAQ) or by
 * More, whose menu holds Contact, and over the one foot.
 * The foot is one source (src/server/site-footer-links.ts) for the landing
 * page and the five pages: one list of links, the same on each, then one
 * line naming Paracosm, its licence, Frame.dev and AgentOS beside Frame.dev's
 * social keys. The FAQ page holds every question and answer of the landing
 * page's "Questions people ask", each question a heading, plus the questions
 * a visitor or an investor asks first. The Contact page gives team@frame.dev
 * as a mailto link, the GitHub issues and the repository, with no form. The
 * Privacy and Terms pages each open with one h1 and the day their text last
 * changed, from the legal record, which the sitemap's entries match; the
 * landing page holds neither text. The sitemap lists the five pages.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createMarsServer } from '../../src/server/server-app.js';
import { LEGAL_UPDATED, OPERATOR, legalDateWords } from '../../src/server/legal-pages.js';
import { FOOT_LINE, FOOT_LINKS } from '../../src/server/site-footer-links.js';
import { savedRunFacts } from '../../src/server/saved-run.js';
import { KEYS_SCRIPT, missingPageHtml, sitePageHtml, unsubscribePageHtml } from '../../src/server/site-pages.js';

const root = resolve(import.meta.dirname, '..', '..');
const ORIGIN = 'https://paracosm.agentos.sh';
/** The opening tag of the one foot, as the server writes it into its own pages. */
const FOOT_OPEN = '<footer class="ft" role="contentinfo">';

const PAGES = [
  {
    path: '/about',
    page: 'about',
    title: 'About Paracosm: what-if simulation, built by Frame.dev',
    h1: 'About Paracosm',
  },
  {
    path: '/faq',
    page: 'faq',
    title: 'Paracosm FAQ: cost, API keys, data, license and how a run works',
    h1: 'Questions people ask',
  },
  {
    path: '/contact',
    page: 'contact',
    title: 'Contact the Paracosm team: team@frame.dev',
    h1: 'Contact',
  },
  {
    path: '/privacy',
    page: 'privacy',
    title: 'Paracosm privacy: analytics, cookies, saved runs and keys',
    h1: 'Privacy',
  },
  {
    path: '/terms',
    page: 'terms',
    title: 'Paracosm terms: the site, the hosted demo and your API keys',
    h1: 'Terms',
  },
] as const;

/** The pages the row has a key for, which carries the page's mark. */
const IN_ROW: readonly string[] = ['about'];
/** The pages More's menu holds at every width, so More is marked as the page there. */
const IN_MORE: readonly string[] = ['faq', 'contact'];
/** Every page the server writes whole with the one foot, beside the API docs. */
const FOOT_PATHS = ['/', '/about', '/faq', '/contact', '/privacy', '/terms'] as const;

/** The questions the FAQ page asks besides the landing page's, in their group "The project". */
const PROJECT_QUESTIONS = [
  'Who builds Paracosm?',
  'What license is Paracosm under?',
  'Can I use my own API keys?',
  'What data does Paracosm keep?',
  'How do I report a bug or contribute?',
  'How do I reach the team?',
];

let site = '';
let closeServer: () => Promise<void> = async () => {};
const served = new Map<string, { status: number; type: string; location: string | null; html: string }>();

before(async () => {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-site-pages-'));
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
  for (const path of [...FOOT_PATHS, '/about/', '/contact/?from=mail', '/privacy/', '/terms/?from=mail']) {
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

/** The words of a piece of markup, its tags removed until none remains, with entities read and spaces folded. */
function wordsOf(markup: string): string {
  let words = markup;
  let previous: string;
  do {
    previous = words;
    words = words.replace(/<[^<>]*>/g, '');
  } while (words !== previous);
  // The ampersand is read last, so a written-out entity (&amp;lt;) reads as its words (&lt;), not as the sign.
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

interface Question { question: string; answer: string }
/** What an answer of the FAQ page shows of the product, beside its words. */
const SHOWS = /<figure class="sp-shows[\s\S]*?<\/figure>/g;
/** The question each group of the FAQ page opens on, moved to its head: the one whose answer shows the product. */
const GROUP_LEADS: Record<string, string> = { 'Cost and access': 'What does a typical run cost?', 'How a run works': 'How does runtime tool forging work, and is it safe?' };
/** A group's questions as the FAQ page orders them: its lead first, then the rest in the landing page's order. */
function ledBy<T extends { question: string }>(label: string, questions: T[]): T[] {
  const lead = questions.find((q) => q.question === GROUP_LEADS[label]);
  return lead ? [lead, ...questions.filter((q) => q !== lead)] : questions;
}
interface Group { label: string; questions: Question[] }

/** The landing page's "Questions people ask": each group's label and each question's words and answer's words, in page order. */
function landingQuestions(): Group[] {
  const html = page('/');
  const start = html.search(/<section\b[^>]*\sid="faq"/);
  assert.notEqual(start, -1, 'the landing page has no #faq section');
  const faq = html.slice(start, html.indexOf('</section>', start));
  const groups: Group[] = [];
  for (const block of faq.split('<div class="lp-qgroup">').slice(1)) {
    const label = wordsOf(block.match(/<h3 class="lp-group-label">([\s\S]*?)<\/h3>/)?.[1] ?? '');
    const questions: Question[] = [];
    for (const fold of block.split(/<details class="lp-fold lp-q"/).slice(1)) {
      const question = wordsOf(fold.match(/<span class="lp-fold-title"[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? '');
      const answer = wordsOf(fold.match(/<div class="lp-fold-body">([\s\S]*?)<\/div>\s*<\/details>/)?.[1] ?? '');
      questions.push({ question, answer });
    }
    groups.push({ label, questions });
  }
  return groups;
}

/** The FAQ page's groups: each h2 and the h3 questions under it, each with the words up to the next heading. */
function faqPageQuestions(): Group[] {
  // The questions end where the lines that fold them begin.
  const main = between(page('/faq'), '<main', '<script>');
  const groups: Group[] = [];
  const parts = main.split(/(?=<h2\b)/).slice(1);
  for (const part of parts) {
    const label = wordsOf(part.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/)?.[1] ?? '');
    const questions: Question[] = [];
    for (const item of part.split(/(?=<h3\b)/).slice(1)) {
      const question = wordsOf(item.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/)?.[1] ?? '');
      // What an answer shows of the product (the saved run's figures, a tool it forged) is not its words.
      const answer = wordsOf(item.replace(/<h3\b[^>]*>[\s\S]*?<\/h3>/, '').replace(SHOWS, ''));
      questions.push({ question, answer });
    }
    groups.push({ label, questions });
  }
  return groups;
}

for (const { path, page: name, title, h1 } of PAGES) {
  test(`${path} answers 200 with its own title, description and canonical link`, () => {
    const answer = served.get(path)!;
    assert.equal(answer.status, 200, `${path} must answer 200`);
    assert.match(answer.type, /^text\/html/);
    const html = answer.html;
    assert.equal(wordsOf(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ''), title);
    assert.match(html, new RegExp(`<link rel="canonical" href="${ORIGIN}${path}">`));
    assert.match(html, new RegExp(`<meta property="og:url" content="${ORIGIN}${path}">`));
    const description = html.match(/<meta name="description" content="([^"]+)">/)?.[1] ?? '';
    assert.ok(description.length >= 70 && description.length <= 170, `${path}'s description is ${description.length} characters`);
    // Each page has its own title and description.
    for (const other of PAGES) {
      if (other.path === path) continue;
      assert.ok(!html.includes(`<title>${other.title}</title>`), `${path} carries ${other.path}'s title`);
    }
    assert.ok(!html.includes('<link rel="canonical" href="https://paracosm.agentos.sh">'), `${path} carries the landing page's canonical link`);
    // No placeholder is left unfilled.
    assert.deepEqual(html.match(/__[A-Z_]+__/g) ?? [], []);
    // One h1, the page's own.
    const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => wordsOf(m[1]));
    assert.deepEqual(h1s, [h1]);
  });

  test(`${path} is under the one header, with the open page marked by its key or by More, and over the one foot`, () => {
    const html = page(path);
    assert.match(html, new RegExp(`<header class="sh-bar" role="banner" data-page="${name}"`));
    const header = between(html, '<header class="sh-bar"', '</header>');
    const row = between(header, '<div class="sh-keys"', '</div>');
    const labels = [...row.matchAll(/<span class="sh-label"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
    // The row's eight keys, then More, which reads More on every page.
    assert.deepEqual(labels, ['Run', 'Watch', 'Studio', 'Visualization', 'Library', 'Docs', 'About', 'Blog', 'More']);
    assert.doesNotMatch(row, /<button type="button" class="sh-key sh-more"[^>]* aria-label=/);
    // The open page is marked once: About by its key in the row, FAQ and
    // Contact, which the row has no key for, by More. Privacy and Terms are
    // reached from the foot of every page: no key of the row is marked.
    if (IN_ROW.includes(name)) {
      assert.equal(row.match(/aria-current="page"/g)?.length, 1, `${path} marks one key`);
      assert.match(row, new RegExp(`<a class="sh-key" data-fold-key="${name}" data-section="${name}" href="${path}" aria-current="page">`));
    } else if (IN_MORE.includes(name)) {
      assert.equal(row.match(/aria-current="page"/g)?.length, 1, `${path} marks one key`);
      assert.match(row, /<button type="button" class="sh-key sh-more"[^>]* aria-current="page"[^>]*><span class="sh-label" data-more-label>More<\/span>/);
    } else {
      assert.match(row, /<button type="button" class="sh-key sh-more"[^>]*><span class="sh-label" data-more-label>More<\/span>/);
      assert.doesNotMatch(row, /aria-current=/);
    }
    assert.doesNotMatch(header, /class="sh-(status|how)"/);
    assert.match(header, /class="sh-github"[\s\S]*?<button type="button" class="sh-look"/);
    assert.match(html, /<a class="sh-skip" href="#[^"]+">Skip to the page<\/a>/);
    const target = html.match(/<a class="sh-skip" href="#([^"]+)">/)![1];
    assert.match(html, new RegExp(`\\sid="${target}"`), 'the skip link lands on an element of the page');
    assert.match(html, /<link rel="stylesheet" href="\/brand\/landing\.css\?v=[^"]+">/);
    assert.match(html, /<link rel="stylesheet" href="\/brand\/site-header\.css\?v=[^"]+">/);
    assert.match(html, /import \{ mountSiteFoot, mountSiteHeader \} from '\/brand\/site-header\.js\?v=[^']+';/);
    // The landing page's foot, mark for mark: it has no link that depends on the page it stands on.
    const landingFoot = between(page('/'), FOOT_OPEN, '</footer>');
    const foot = between(html, FOOT_OPEN, '</footer>');
    assert.equal(foot, landingFoot);
    assert.equal(html.split('<footer').length - 1, 1, `${path} has one foot`);
  });
}

/** The links of a page's foot's list, by their words, with each link's attributes. */
function footList(path: string): Array<{ words: string; attributes: string }> {
  const foot = between(page(path), FOOT_OPEN, '</footer>');
  const list = between(foot, '<nav class="ft-links" aria-label="Footer">', '</nav>');
  return [...list.matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>/g)].map((link) => ({ words: link[3].trim(), attributes: link[2] }));
}

/** Frame.dev's social keys: the accounts frame.dev's own footers link, in the foot's order. */
const SOCIALS = [
  { network: 'x', name: 'Frame.dev on X', href: 'https://x.com/framerslab' },
  { network: 'linkedin', name: 'Frame.dev on LinkedIn', href: 'https://www.linkedin.com/company/framerslab' },
  { network: 'github', name: 'Frame.dev on GitHub', href: 'https://github.com/framerslab' },
  { network: 'discord', name: 'Frame.dev on Discord', href: 'https://wilds.ai/discord' },
];

test('the foot is one short list of links, the same on the landing page and the five pages, with every legal link a page', () => {
  assert.deepEqual(FOOT_LINKS.map((link) => `${link.label} ${link.href}`), [
    'Demo /sim',
    'Docs /docs',
    'Digital twin API /digital-twin',
    'GitHub https://github.com/framerslab/paracosm',
    'npm https://www.npmjs.com/package/paracosm',
    'Blog https://agentos.sh/blog/',
    'About /about',
    'FAQ /faq',
    'Contact /contact',
    'Privacy /privacy',
    'Terms /terms',
  ]);
  for (const path of FOOT_PATHS) {
    const list = footList(path);
    // The links in order, then the Analytics choices control, hidden until the consent script shows it.
    assert.deepEqual(list.map((link) => link.words), [...FOOT_LINKS.map((link) => link.label), 'Analytics choices'], `${path}: the foot's list`);
    for (const [index, { label, href, external }] of FOOT_LINKS.entries()) {
      const { attributes } = list[index];
      assert.ok(attributes.includes(`href="${href}"`), `${path}: ${label} leads to ${href}`);
      assert.equal(/target="_blank" rel="noopener noreferrer"/.test(attributes), external, `${path}: ${label} opens ${external ? 'in a new tab' : 'in this tab'}`);
    }
    assert.match(list[list.length - 1].attributes, /^ type="button" data-consent-open hidden$/, `${path}: the Analytics choices control`);

    const foot = between(page(path), FOOT_OPEN, '</footer>');
    // What left the foot: its group headings, in-page anchors, the team's address, HTTP API, Cookbook and Wilds.ai.
    assert.doesNotMatch(foot, /<h[1-6]\b/, `${path}: the foot has no headings`);
    assert.doesNotMatch(foot, /href="\/?#/, `${path}: the foot has no in-page anchor`);
    assert.doesNotMatch(foot, /mailto:/, `${path}: the foot has no email address`);
    for (const gone of ['HTTP_API.md', 'COOKBOOK.md', 'https://wilds.ai"', 'paracosm.agentos.sh/blog', 'href="/blog"']) {
      assert.ok(!foot.includes(gone), `${path}: the foot no longer links ${gone}`);
    }
    // One line names Paracosm, its licence, Frame.dev and AgentOS, the last two as links.
    const line = between(foot, '<p class="ft-copy">', '</p>');
    assert.equal(wordsOf(line), FOOT_LINE, `${path}: the closing line`);
    assert.equal(FOOT_LINE, 'Paracosm · Apache-2.0 · Frame.dev · Built on AgentOS');
    assert.match(line, /<a href="https:\/\/frame\.dev"[^>]*>Frame\.dev<\/a>/, `${path}: Frame.dev is a link`);
    assert.match(line, /<a href="https:\/\/agentos\.sh"[^>]*>AgentOS<\/a>/, `${path}: AgentOS is a link`);
  }
});

test("the foot ends with one row of Frame.dev's four social keys", () => {
  for (const path of FOOT_PATHS) {
    const foot = between(page(path), FOOT_OPEN, '</footer>');
    assert.doesNotMatch(foot, />Discord<\/a>/, `${path}: Discord is its key alone`);
    const social = between(foot, '<ul class="ft-social" aria-label="Frame.dev on social media">', '</ul>');
    const keys = [...social.matchAll(/<a ([^>]*)>([\s\S]*?)<\/a>/g)];
    assert.equal(keys.length, SOCIALS.length, `${path}: four social keys`);
    for (const [index, { network, name, href }] of SOCIALS.entries()) {
      const [, attributes, inside] = keys[index];
      assert.ok(attributes.includes(`href="${href}"`), `${path}: ${name} opens ${href}`);
      assert.match(attributes, /target="_blank" rel="noopener noreferrer"/, `${path}: ${name} opens in a new tab`);
      assert.match(attributes, new RegExp(`aria-label="${name}"`), `${path}: ${name} is named`);
      assert.match(attributes, new RegExp(`data-lp-social="${network}"`), `${path}: ${name} names its network for the count`);
      assert.match(inside, /^<svg [^>]*aria-hidden="true" focusable="false"[^>]*>[\s\S]*fill="currentColor"[\s\S]*<\/svg>$/, `${path}: ${name}'s mark is drawn in the page in currentColor and hidden from a screen reader`);
    }
  }
});

test("the foot's row holds its links and social keys between Earlier and Later, and Hide foot ends its closing line", () => {
  for (const path of FOOT_PATHS) {
    const foot = between(page(path), FOOT_OPEN, '</footer>');
    // One row that scrolls: the Footer navigation, then the social keys, with an arrow key at each end, hidden until the row is wider than the foot.
    const row = between(foot, '<div class="ft-row" data-row="Foot links">', '<div class="ft-base"');
    assert.match(row, /^<div class="ft-row" data-row="Foot links">\s*<button type="button" class="ft-step" data-step="-1" aria-label="Earlier links" hidden>/, `${path}: Earlier starts the row`);
    assert.match(row, /<\/div>\s*<button type="button" class="ft-step" data-step="1" aria-label="Later links" hidden>[\s\S]*<\/button>\s*<\/div>\s*<div class="ft-base"$/, `${path}: Later ends the row`);
    const scroll = between(row, '<div class="ft-scroll" data-fade-start data-fade-end>', '</div>');
    assert.ok(scroll.indexOf('<nav class="ft-links" aria-label="Footer">') < scroll.indexOf('<ul class="ft-social"'), `${path}: the links, then the social keys, in the one row`);
    // The closing line, then the fold key, whose words show by the fold the page's root carries.
    const base = between(foot, '<div class="ft-base" data-row="Foot line">', '</button>');
    assert.match(base, /<\/p>\s*<button type="button" class="ft-fold"><span class="ft-fold-hide">Hide foot<\/span><span class="ft-fold-show">Show links<\/span><\/button>$/, `${path}: Hide foot ends the closing line's row`);
  }
});

test('every page folds its foot from its head before it paints, and mounts its keys', () => {
  for (const path of FOOT_PATHS) {
    const html = page(path);
    const head = html.slice(0, html.indexOf('</head>'));
    assert.match(head, /f=localStorage\.getItem\('paracosm-foot'\);\}catch\(e\)\{\}/, `${path}: the head reads the kept fold`);
    assert.match(head, /r\.dataset\.foot=f==='folded'\?'folded':'open';/, `${path}: folded only where this browser kept the fold`);
    assert.match(html, /import \{ mountSiteFoot, mountSiteHeader \} from '\/brand\/site-header\.js\?v=[^']+';/, `${path}: the page loads the foot's keys`);
    assert.match(html, /mountSiteFoot\(foot\)/, `${path}: the page mounts the foot's keys`);
  }
});

test('every page asks for the two fonts it is set in before its stylesheets', () => {
  const pages: Array<[string, string]> = [...FOOT_PATHS.map((path): [string, string] => [path, page(path)]), ['a missing page', missingPageHtml('0.9.0')]];
  for (const [name, html] of pages) {
    const head = html.slice(0, html.indexOf('</head>'));
    const preloads = [...head.matchAll(/<link rel="preload" href="([^"]+)" as="font" type="font\/woff2" crossorigin>/g)];
    assert.deepEqual(preloads.map(match => match[1]), [
      '/brand/fonts/inter-latin-wght-normal.woff2', '/brand/fonts/jetbrains-mono-latin-wght-normal.woff2',
    ], name);
    assert.ok(head.indexOf(preloads[1][0]) < head.indexOf('/brand/fonts/fonts.css'), `${name}: the fonts are asked for before the sheet that names them`);
  }
});

test('the keys a script works stand in their places while the page is read, and only then', () => {
  for (const path of FOOT_PATHS) {
    const html = page(path);
    const head = html.slice(0, html.indexOf('</head>'));
    assert.equal(head.split(KEYS_SCRIPT).length - 1, 1, `${path}: the head marks the page while it is read`);
  }
  assert.match(KEYS_SCRIPT, /addEventListener\('DOMContentLoaded',function\(\)\{r\.removeAttribute\('data-keys'\)\}\)/, 'the mark goes once the deferred scripts have run');
  // Every key or field written hidden for a script has a style that lets it stand under the mark.
  const css = readFileSync(join(root, 'assets', 'landing.css'), 'utf-8');
  const marked = css.split('\n').filter(line => line.includes('html[data-keys]')).join('\n');
  for (const part of ['lp-copy', 'lp-field-copy', 'lp-code-copy', 'sp-copy', 'sp-faq-find', 'sp-faq-step', 'sp-clip-play']) {
    assert.ok(marked.includes(`.${part}`), `.${part} stands while the page is read`);
  }
});

test('About asks for what draws its figure with the page, and only where the saved run ships', () => {
  const context = { version: '0.9.0', landingHtml: null, keyIdleMinutes: 30, hostedDemo: false, twinTurns: 2, twinRecording: null };
  const without = sitePageHtml('about', { ...context, savedRun: null });
  assert.doesNotMatch(without, /landing-replay\.json|landing-run\.js/);
  const field = { people: [['a', 'b', 1]], tools: [] };
  const run = savedRunFacts({ scenario: 'Mars Genesis', leaders: [{ name: 'A' }, { name: 'B' }], turns: 1, cost: { usd: 1, llmCalls: 1 }, start: { year: 2035, people: field.people }, frames: [{ turn: 1, year: 2043, sides: [field, field] }] });
  assert.ok(run, 'the digest is one the page can show');
  const drawn = sitePageHtml('about', { ...context, savedRun: run });
  assert.match(drawn, /<link rel="modulepreload" href="\/assets\/landing-run\.js">/);
  assert.match(drawn, /<link rel="preload" href="\/landing-replay\.json" as="fetch" crossorigin>/);
});

test('the email unsubscribe page works its foot from its own markup, with no script to load', () => {
  const html = unsubscribePageHtml('You are unsubscribed', '<p data-text="body">Done.</p>');
  assert.doesNotMatch(html, /<script[^>]*\ssrc=/, 'no script is loaded');
  assert.match(html, /export function mountSiteFoot\(foot\)/, "the inlined module holds the foot's keys");
  assert.match(html, /if \(foot\) mountSiteFoot\(foot\);<\/script>/, 'the inlined module mounts them');
  assert.match(html, /r\.dataset\.foot=f==='folded'\?'folded':'open';/, 'the head folds the foot where this browser kept the fold');
});

test('/about/ answers a permanent redirect to /about', () => {
  const answer = served.get('/about/')!;
  assert.equal(answer.status, 301);
  assert.equal(answer.location, '/about');
});

test('a page\'s address with a trailing slash and a query answers a redirect to the page\'s own address, with nothing of the request in it', () => {
  const answer = served.get('/contact/?from=mail')!;
  assert.equal(answer.status, 301);
  assert.equal(answer.location, '/contact');
});

test('/privacy/ and /terms/ answer a permanent redirect to the pages', () => {
  assert.equal(served.get('/privacy/')!.status, 301);
  assert.equal(served.get('/privacy/')!.location, '/privacy');
  assert.equal(served.get('/terms/?from=mail')!.status, 301);
  assert.equal(served.get('/terms/?from=mail')!.location, '/terms');
});

test('the Privacy and Terms pages may be indexed, carry Open Graph tags and print the day of the legal record', () => {
  for (const name of ['privacy', 'terms'] as const) {
    const html = page(`/${name}`);
    assert.match(html, /<meta name="robots" content="index, follow[^"]*">/, `/${name} may be indexed`);
    assert.doesNotMatch(html, /noindex/i, `/${name} carries no noindex`);
    for (const tag of ['og:title', 'og:description', 'og:image', 'og:url', 'og:type']) {
      assert.match(html, new RegExp(`<meta property="${tag}" content="[^"]+">`), `/${name} carries ${tag}`);
    }
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
    const main = between(html, '<main', '</main>');
    const dates = [...main.matchAll(/<time datetime="(\d{4}-\d{2}-\d{2})">([^<]+)<\/time>/g)];
    assert.equal(dates.length, 1, `/${name} prints one date`);
    assert.equal(dates[0][1], LEGAL_UPDATED[name], `/${name}'s date is the legal record's`);
    assert.equal(dates[0][2], legalDateWords(LEGAL_UPDATED[name]));
    assert.match(main, /<p class="sp-updated" data-text="other">Updated <time /, `/${name} says when its text last changed`);
    assert.ok(LEGAL_UPDATED[name] <= new Date().toISOString().slice(0, 10), `/${name}'s date is not in the future`);
    // Its clauses stand under section headings a link can name, and none is folded away.
    const headings = [...main.matchAll(/<h2 class="lp-h2" id="([a-z]+)" data-text="heading">([^<]+)<\/h2>/g)];
    assert.ok(headings.length >= 8, `/${name} has its clauses under section headings`);
    assert.equal(new Set(headings.map((h) => h[1])).size, headings.length, `/${name}'s heading ids are its own`);
    assert.ok(!main.includes('<details'), `/${name} folds nothing away`);
  }
});

test('the Terms page states who runs the site, the code\'s license, the demo\'s limits, a visitor\'s own key, age, fair use, no warranty, liability, the law and how terms change', () => {
  const main = between(page('/terms'), '<main', '</main>');
  const words = wordsOf(main);
  assert.equal(OPERATOR.name, 'Framers Lab, Inc.');
  assert.ok(words.includes(`${OPERATOR.name}, ${OPERATOR.address}.`), 'who runs the site, with its address');
  assert.ok(words.includes('1301 N Broadway STE 78768, Los Angeles, CA 90012'), 'the address');
  assert.match(words, /agreement between you and Framers Lab, Inc\./);
  assert.match(words, /Apache License 2\.0.*That license governs the code/);
  assert.match(words, /capped in turns, population, departments and leaders, and each IP address has a daily run limit/);
  assert.ok(words.includes("If you add your own API key, you confirm it is yours and that your provider's terms let you use it here."), 'the own-key sentence');
  assert.match(words, /Our server holds it in memory while in use and for up to \d+ minutes afterward, then drops it/);
  assert.ok(words.includes("Under 18? You need a parent's or guardian's permission to use this. Not for children under 13."), 'the age rule');
  assert.match(words, /Do not use the site or the demo to break the law/);
  assert.match(words, /Do not try to get around the demo's limits/);
  assert.match(words, /Do not scrape the site or call the demo in a way that burdens it/);
  assert.match(words, /Generated text can be wrong, incomplete or out of date/);
  assert.match(words, /Nothing a run produces is legal, medical, financial or other professional advice/);
  assert.match(words, /without warranties of any kind/);
  assert.match(words, /is not liable for indirect, incidental or consequential losses/);
  assert.match(words, /governed by the laws of the State of Delaware/);
  assert.match(words, /When these terms change, this page shows the new text and the date under its title changes/);
  assert.ok(main.includes('<a href="/contact">Contact</a>'), 'contact is by the address on the Contact page');
  assert.ok(main.includes('href="https://github.com/framerslab/paracosm/blob/master/LICENSE"'), 'the license file');
  // The terms name nothing Paracosm does not have: no account, plan, price or payment of its own.
  assert.match(words, /in a browser without an account/);
  for (const absent of [/\bsubscription/i, /\brefund/i, /\bpassword/i, /\bsign in\b/i, /\$\d/]) {
    assert.doesNotMatch(words, absent, `the terms state no ${absent}`);
  }
  // The license the terms name is the repository's, and the company its copyright line's.
  const license = readFileSync(join(root, 'LICENSE'), 'utf-8');
  assert.match(license, /Apache License\s+Version 2\.0/);
  assert.match(license, /Copyright \d{4} Framers Lab, Inc\./);
  // The key's idle minutes are the server's own figure, the one the Privacy page prints.
  const idle = words.match(/for up to (\d+) minutes afterward, then drops it/)?.[1];
  assert.ok(wordsOf(between(page('/privacy'), '<main', '</main>')).includes(`for up to ${idle} minutes afterward, then drops them`), 'the minutes match the Privacy page\'s');
});

test('the About page says what Paracosm is, who builds it, its license and how to try it, from the README and the landing page', () => {
  const main = between(page('/about'), '<main', '</main>');
  const words = wordsOf(main);
  assert.ok(words.includes('Paracosm simulates any what-if as divergent timelines from one shared start.'), 'what Paracosm is, in the landing page\'s words');
  assert.ok(words.includes('Frame.dev'), 'who builds it');
  assert.ok(words.includes('AgentOS'), 'the runtime it runs on');
  assert.ok(words.includes('Apache-2.0'), 'its license');
  assert.ok(words.includes('npm install paracosm'), 'the install line');
  assert.ok(words.includes('2 to 300'), 'a dashboard run\'s actors, as the README gives them');
  for (const href of [
    'https://github.com/framerslab/paracosm',
    'https://www.npmjs.com/package/paracosm',
    'https://github.com/framerslab/paracosm/blob/master/LICENSE',
    'https://frame.dev',
    'https://agentos.sh',
    '/sim',
    '/faq',
    '/contact',
  ]) {
    assert.ok(main.includes(`href="${href}"`), `the About page must link ${href}`);
  }
  // The README's own figures, read where they are written.
  const readme = readFileSync(join(root, 'README.md'), 'utf-8');
  assert.ok(readme.includes('a dashboard run takes 2 to 300 actors'), 'the README gives the actors a dashboard run takes');
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8')) as { license: string; author: string };
  assert.equal(pkg.license, 'Apache-2.0');
  assert.match(pkg.author, /^Frame </);
});

test('the FAQ page holds every question and answer of the landing page, each question a heading, and the questions a visitor asks first', () => {
  const landing = landingQuestions();
  assert.ok(landing.length >= 4, 'the landing page groups its questions');
  assert.ok(landing.every((group) => group.questions.length > 0 && group.questions.every((q) => q.question && q.answer)), 'every landing question has words and an answer');
  const faq = faqPageQuestions();
  // The landing page's groups in their order, with "The project" after the first.
  assert.deepEqual(faq.map((group) => group.label), [landing[0].label, 'The project', ...landing.slice(1).map((group) => group.label)]);
  const fromLanding = faq.filter((group) => group.label !== 'The project');
  for (const [index, group] of landing.entries()) {
    const ordered = ledBy(group.label, group.questions);
    assert.deepEqual(fromLanding[index].questions.map((q) => q.question), ordered.map((q) => q.question), `the questions of ${group.label}`);
    for (const [at, question] of ordered.entries()) {
      assert.equal(fromLanding[index].questions[at].answer, question.answer, `the answer to "${question.question}"`);
    }
  }
  const project = faq.find((group) => group.label === 'The project')!;
  assert.deepEqual(project.questions.map((q) => q.question), PROJECT_QUESTIONS);
  for (const q of project.questions) assert.ok(q.answer.length > 40, `"${q.question}" has an answer`);
  // The questions keep the landing page's ids, so a link to one lands on it.
  const html = page('/faq');
  for (const id of [...page('/').matchAll(/<details class="lp-fold lp-q" id="([^"]+)"/g)].map((m) => m[1])) {
    assert.match(html, new RegExp(`<h3\\b[^>]*\\sid="${id}"`), `the question #${id} is a heading with its id`);
  }
  // No answer is folded in a <details>: the first of each group stands open, the others fold as the page is read, and with scripts off every one is open.
  const main = between(html, '<main', '</main>');
  assert.ok(!main.includes('<details'), 'no answer is folded on the FAQ page');
  for (const group of main.split(/(?=<section class="sp-group")/).slice(1)) {
    const states = [...group.matchAll(/<div class="sp-answer" id="[^"]+"( data-fold)?>/g)].map((m) => m[1] ? 'folds' : 'open');
    assert.ok(states.length > 0, 'the group holds answers');
    assert.deepEqual(states, states.map((_, at) => (at === 0 ? 'open' : 'folds')), 'each group opens on its first answer');
  }
  // The answers are written open, and the page's own lines after them fold all but the first of each group.
  assert.ok(!/class="sp-answer"[^>]*\shidden/.test(main), 'no answer is written hidden');
  assert.match(main, /<script>\(function \(\) \{[^<]*data-fold[^<]*until-found[^<]*<\/script>|<script>\(function \(\) \{[^<]*until-found[^<]*data-fold[^<]*<\/script>/, 'the page folds its answers itself');
  assert.match(html, /<noscript><style>\.sp-q-key \{ pointer-events: none; \} \.sp-q-sign \{ display: none; \}<\/style><\/noscript>/, 'with scripts off a question is a plain heading over its open answer');
});

test('the FAQ page opens its cost answer on the saved run\'s own figures and its forging answer on a tool the run forged', () => {
  const digestPath = join(root, 'src', 'dashboard', 'dist', 'landing-replay.json');
  if (!existsSync(digestPath)) return;
  const run = savedRunFacts(JSON.parse(readFileSync(digestPath, 'utf-8')));
  assert.ok(run, 'the build holds the saved run');
  const html = page('/faq');
  const cost = html.slice(html.indexOf('id="q-cost-answer"'), html.indexOf('id="q-free"'));
  const figures = wordsOf(cost.match(/<figure class="sp-shows sp-facts">[\s\S]*?<\/figure>/)?.[0] ?? '');
  for (const words of [run.scenario, run.leaders[0], run.leaders[1], `${run.turns} turns`, `$${run.usd.toFixed(2)}`, `${run.llmCalls} model calls`]) {
    assert.ok(figures.includes(words), `the cost answer's figures say "${words}"`);
  }
  const forge = html.slice(html.indexOf('id="q-forge-answer"'), html.indexOf('id="q-turn"'));
  const card = forge.match(/<figure class="sp-shows sp-tool[\s\S]*?<\/figure>/)?.[0] ?? '';
  assert.ok(run.tool, 'the saved run forged a tool');
  assert.equal(wordsOf(card.match(/<p class="[^"]*sp-tool-name[^"]*"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ''), run.tool.name);
  assert.ok(wordsOf(card).includes(`${run.tool.passed ? 'Judge approved' : 'Rejected'} ${run.tool.score.toFixed(2)}`), 'the card gives the judge\'s verdict and confidence');
  for (const field of [...run.tool.inputs, ...run.tool.outputs]) assert.ok(wordsOf(card).includes(field), `the card names ${field}`);
});

test('the FAQ page\'s answers about keys, data, license and the team say what the code and the README say', () => {
  const project = faqPageQuestions().find((group) => group.label === 'The project')!;
  const answer = (question: string) => project.questions.find((q) => q.question === question)!.answer;
  assert.match(answer('Who builds Paracosm?'), /Frame\.dev/);
  assert.match(answer('Who builds Paracosm?'), /AgentOS/);
  assert.match(answer('What license is Paracosm under?'), /Apache License 2\.0/);
  assert.match(answer('Can I use my own API keys?'), /OPENAI_API_KEY/);
  assert.match(answer('Can I use my own API keys?'), /ANTHROPIC_API_KEY/);
  assert.match(answer('Can I use my own API keys?'), /Settings/);
  assert.match(answer('What data does Paracosm keep?'), /ten newer runs/);
  assert.match(answer('What data does Paracosm keep?'), /50 unpinned replays/);
  assert.match(answer('What data does Paracosm keep?'), /UTC midnight/);
  assert.match(answer('How do I report a bug or contribute?'), /git commit -s/);
  assert.match(answer('How do I reach the team?'), /team@frame\.dev/);
  // The figures the answers repeat are the ones the Privacy page and CONTRIBUTING.md hold.
  const privacy = page('/privacy');
  assert.ok(privacy.includes('We keep your saved replay until ten newer runs are saved for your browser. The demo has room for 50 unpinned replays in total'));
  assert.ok(readFileSync(join(root, 'CONTRIBUTING.md'), 'utf-8').includes('git commit -s'));
  // The key's idle minutes are the server's own figure, filled in.
  const idle = answer('What data does Paracosm keep?').match(/for up to (\d+) minutes/)?.[1];
  assert.ok(idle, 'the answer gives the minutes the server holds a key');
  assert.ok(privacy.includes(`for up to ${idle} minutes afterward`), 'the minutes match the Privacy page\'s');
  assert.ok(between(page('/faq'), '<main', '</main>').includes('<a href="/privacy">Privacy</a>'), 'the answer links the Privacy page');
});

test('the Contact page gives team@frame.dev once, as a mailto link, the GitHub issues and the repository, and no form', () => {
  const main = between(page('/contact'), '<main', '</main>');
  assert.match(main, /<a class="sp-mail-address" href="mailto:team@frame\.dev"[^>]*>team@frame\.dev<\/a>/);
  assert.equal(wordsOf(main).split('team@frame.dev').length - 1, 1, 'the address shows once');
  for (const words of ['investment', 'partnerships', 'private deployment', 'custom scenarios', 'government work']) {
    assert.ok(wordsOf(main).includes(words), `the Contact page names ${words}`);
  }
  assert.ok(main.includes('href="https://github.com/framerslab/paracosm/issues/new/choose"'), 'the issue forms');
  assert.ok(main.includes('href="https://github.com/framerslab/agentos/issues/new/choose"'), "AgentOS's issues");
  assert.ok(main.includes('href="https://github.com/framerslab/paracosm/issues"'), 'the GitHub issues');
  assert.ok(main.includes('href="https://github.com/framerslab/paracosm"'), 'the repository');
  assert.ok(main.includes('href="https://github.com/framerslab/paracosm/blob/master/CONTRIBUTING.md"'), 'the contributing guide');
  assert.ok(main.includes('href="https://github.com/framerslab/paracosm/blob/master/.github/SECURITY.md"'), 'the security policy');
  assert.ok(!/<form\b/.test(main), 'the Contact page has no form');
  assert.ok(!/<input\b|<textarea\b/.test(main), 'the Contact page has no field');
});

test('the landing page keeps its own sections, and its header\'s About in MORE is the About page', () => {
  const html = page('/');
  assert.match(html, /<section class="lp-sec" id="faq"/);
  assert.match(html, /<div class="lp-closing-who" id="about">/);
  assert.equal(served.get('/')!.status, 200);
});

test('the landing page holds no Privacy or Terms section, and sends its old fragments to the pages', () => {
  const html = page('/');
  assert.doesNotMatch(html, /\sid="(privacy|terms)"/, 'no element of the landing page has the id privacy or terms');
  assert.doesNotMatch(html, /href="\/?#(privacy|terms)"/, 'no link names the old fragments');
  assert.ok(!html.includes('Count visits: Plausible Analytics'), 'the Privacy text is on its own page');
  assert.ok(!html.includes("Under 18? You need a parent's or guardian's permission"), 'the Terms text is on its own page');
  // The redirect runs in the head, before the page draws, and leaves no history entry for the fragment.
  const head = html.slice(0, html.indexOf('</head>'));
  assert.match(head, /'#privacy': '\/privacy', '#terms': '\/terms'/);
  assert.match(head, /window\.location\.replace\(page\)/);
  assert.match(head, /addEventListener\('hashchange'/);
});

test('the sitemap lists the About, FAQ, Contact, Privacy and Terms pages, each with a date, and the legal pages with the legal record\'s', () => {
  const xml = readFileSync(join(root, 'src', 'dashboard', 'public', 'sitemap.xml'), 'utf-8');
  for (const path of ['/about', '/faq', '/contact', '/privacy', '/terms']) {
    const entry = xml.match(new RegExp(`<url>\\s*<loc>${ORIGIN}${path}</loc>[\\s\\S]*?</url>`))?.[0];
    assert.ok(entry, `the sitemap lists ${ORIGIN}${path}`);
    assert.match(entry, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
  }
  for (const name of ['privacy', 'terms'] as const) {
    const entry = xml.match(new RegExp(`<url>\\s*<loc>${ORIGIN}/${name}</loc>[\\s\\S]*?</url>`))![0];
    assert.equal(entry.match(/<lastmod>([^<]+)<\/lastmod>/)![1], LEGAL_UPDATED[name], `/${name}'s <lastmod> is the day its text last changed`);
  }
});

test('the Terms and FAQ pages say a Digital Twin run on your own key is not held to the daily run limit', () => {
  // The Digital Twin card sends the tab's own keys with its run, and the route
  // holds only a run on the host's keys to the day's limit (src/server/routes/quickstart.ts).
  for (const path of ['/terms', '/faq'] as const) {
    const words = wordsOf(page(path));
    assert.doesNotMatch(words, /Digital Twin run takes no key/, `${path}: a Digital Twin run can use your own key`);
    assert.doesNotMatch(words, /always counts/, `${path}: a Digital Twin run on your own key does not count toward the daily limit`);
  }
  assert.match(wordsOf(page('/terms')), /A Digital Twin run on the host.s keys counts toward the daily limit, and one on your own key does not\./);
});
