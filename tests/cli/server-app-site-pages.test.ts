/**
 * The site's About, FAQ and Contact pages, served by the real server.
 *
 * Each answers 200 at its own address with its own title, description and
 * canonical link, under the one header of every page (assets/site-header.js)
 * with the open page marked once, by its key in the row (About, FAQ) or by
 * More, whose menu holds Contact, and over the landing page's foot. The foot
 * is one source for the landing page and the three pages, and links all
 * three. The FAQ page holds every question and answer of the landing page's
 * "Questions people ask", each question a heading, plus the questions a
 * visitor or an investor asks first. The Contact page gives team@frame.dev as
 * a mailto link, the GitHub issues and the repository, with no form. The
 * sitemap lists the three pages. The landing page keeps its own sections.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createMarsServer } from '../../src/server/server-app.js';

const root = resolve(import.meta.dirname, '..', '..');
const ORIGIN = 'https://paracosm.agentos.sh';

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
] as const;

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
  for (const path of ['/', '/about', '/faq', '/contact', '/about/', '/contact/?from=mail']) {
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
  const main = between(page('/faq'), '<main', '</main>');
  const groups: Group[] = [];
  const parts = main.split(/(?=<h2\b)/).slice(1);
  for (const part of parts) {
    const label = wordsOf(part.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/)?.[1] ?? '');
    const questions: Question[] = [];
    for (const item of part.split(/(?=<h3\b)/).slice(1)) {
      const question = wordsOf(item.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/)?.[1] ?? '');
      const answer = wordsOf(item.replace(/<h3\b[^>]*>[\s\S]*?<\/h3>/, ''));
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

  test(`${path} is under the one header, with the open page marked once, and over the landing page's foot`, () => {
    const html = page(path);
    assert.match(html, new RegExp(`<header class="sh-bar" role="banner" data-page="${name}"`));
    const header = between(html, '<header class="sh-bar"', '</header>');
    const row = between(header, '<div class="sh-keys"', '</div>');
    const labels = [...row.matchAll(/<span class="sh-label"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
    // The row's ten keys, then More, which reads More on every page.
    assert.deepEqual(labels, ['Run', 'Watch', 'Reports', 'Studio', 'Visualization', 'Chat', 'Library', 'Docs', 'FAQ', 'About', 'More']);
    assert.doesNotMatch(row, /<button type="button" class="sh-key sh-more"[^>]* aria-label=/);
    // The open page is marked once: About and FAQ by their keys in the row,
    // Contact, which the row has no key for, by More.
    assert.equal(row.match(/aria-current="page"/g)?.length, 1, `${path} marks one key`);
    if (name === 'contact') {
      assert.match(row, /<button type="button" class="sh-key sh-more"[^>]* aria-current="page"[^>]*><span class="sh-label" data-more-label>More<\/span>/);
    } else {
      assert.match(row, new RegExp(`<a class="sh-key" data-fold-key="${name}" data-section="${name}" href="${path}" aria-current="page">`));
    }
    assert.doesNotMatch(header, /class="sh-(status|how)"/);
    assert.match(header, /class="sh-github"[\s\S]*?<button type="button" class="sh-look"/);
    assert.match(html, /<a class="sh-skip" href="#[^"]+">Skip to the page<\/a>/);
    const target = html.match(/<a class="sh-skip" href="#([^"]+)">/)![1];
    assert.match(html, new RegExp(`\\sid="${target}"`), 'the skip link lands on an element of the page');
    assert.match(html, /<link rel="stylesheet" href="\/brand\/landing\.css\?v=[^"]+">/);
    assert.match(html, /<link rel="stylesheet" href="\/brand\/site-header\.css\?v=[^"]+">/);
    assert.match(html, /import \{ mountSiteHeader \} from '\/brand\/site-header\.js\?v=[^']+';/);
    // The landing page's foot, word for word, with its in-page links led to the landing page.
    const landingFoot = between(page('/'), '<footer role="contentinfo">', '</footer>');
    const foot = between(html, '<footer role="contentinfo">', '</footer>');
    assert.equal(foot, landingFoot.replace(/href="#/g, 'href="/#'));
  });
}

test('the foot of the landing page and of the three pages links About, FAQ and Contact, and the team address', () => {
  for (const path of ['/', '/about', '/faq', '/contact']) {
    const foot = between(page(path), '<footer role="contentinfo">', '</footer>');
    for (const href of ['/about', '/faq', '/contact', 'mailto:team@frame.dev']) {
      assert.ok(foot.includes(`href="${href}"`), `${path}'s foot must link ${href}`);
    }
    const groups = [...foot.matchAll(/<h2 class="ft-name"[^>]*>([^<]+)<\/h2>/g)].map((m) => m[1]);
    assert.deepEqual(groups, ['Product', 'Developers', 'About', 'Frame.dev', 'Legal']);
  }
});

/** The links of each group of a page's foot, by their words or, for a key with no words, its name. */
function footLinks(path: string): Record<string, string[]> {
  const foot = between(page(path), '<footer role="contentinfo">', '</footer>');
  const groups: Record<string, string[]> = {};
  for (const group of foot.split('<div class="ft-group">').slice(1)) {
    const groupEnd = group.indexOf('</nav>');
    const markup = groupEnd === -1 ? group : group.slice(0, groupEnd);
    const name = markup.match(/<h2 class="ft-name"[^>]*>([^<]+)<\/h2>/)?.[1] ?? '';
    groups[name] = [...markup.matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>/g)]
      .map((link) => link[2].match(/aria-label="([^"]+)"/)?.[1] ?? link[3].trim());
  }
  return groups;
}

/** Frame.dev's social keys: the accounts frame.dev's own footers link, in the foot's order. */
const SOCIALS = [
  { network: 'x', name: 'Frame.dev on X', href: 'https://x.com/framerslab' },
  { network: 'linkedin', name: 'Frame.dev on LinkedIn', href: 'https://www.linkedin.com/company/framerslab' },
  { network: 'github', name: 'Frame.dev on GitHub', href: 'https://github.com/framerslab' },
  { network: 'discord', name: 'Frame.dev on Discord', href: 'https://wilds.ai/discord' },
];

test('the foot keeps every link it carries, and Frame.dev\'s group ends with one row of its social keys in place of the Discord link', () => {
  for (const path of ['/', '/about', '/faq', '/contact']) {
    const links = footLinks(path);
    assert.deepEqual(links, {
      Product: ['Demo', 'How it works', 'World models', 'Features', 'Compare agent frameworks'],
      Developers: ['API reference', 'HTTP API', 'Cookbook', 'GitHub', 'npm'],
      About: ['About', 'FAQ', 'Contact', 'team@frame.dev'],
      'Frame.dev': ['Frame.dev', 'Wilds.ai', 'Blog', ...SOCIALS.map(s => s.name)],
      Legal: ['Privacy', 'Terms', 'Analytics choices'],
    }, `${path}: the links of each group of the foot`);
    const foot = between(page(path), '<footer role="contentinfo">', '</footer>');
    assert.doesNotMatch(foot, />Discord<\/a>/, `${path}: the Discord text link gives way to its key`);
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
    assert.deepEqual(fromLanding[index].questions.map((q) => q.question), group.questions.map((q) => q.question), `the questions of ${group.label}`);
    for (const [at, question] of group.questions.entries()) {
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
  // The page shows each answer, never folded away.
  assert.ok(!between(html, '<main', '</main>').includes('<details'), 'no answer is folded on the FAQ page');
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
  // The figures the answers repeat are the ones the landing page's Privacy section and CONTRIBUTING.md hold.
  const landing = page('/');
  assert.ok(landing.includes('We keep your saved replay until ten newer runs are saved for your browser. The demo has room for 50 unpinned replays in total'));
  assert.ok(readFileSync(join(root, 'CONTRIBUTING.md'), 'utf-8').includes('git commit -s'));
  // The key's idle minutes are the server's own figure, filled in.
  const idle = answer('What data does Paracosm keep?').match(/for up to (\d+) minutes/)?.[1];
  assert.ok(idle, 'the answer gives the minutes the server holds a key');
  assert.ok(landing.includes(`for up to ${idle} minutes afterward`), 'the minutes match the Privacy section\'s');
});

test('the Contact page gives team@frame.dev as a mailto link and as text, the GitHub issues and the repository, and no form', () => {
  const main = between(page('/contact'), '<main', '</main>');
  assert.match(main, /<a href="mailto:team@frame\.dev"[^>]*>team@frame\.dev<\/a>/);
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

test('the sitemap lists the About, FAQ and Contact pages, each with a date', () => {
  const xml = readFileSync(join(root, 'src', 'dashboard', 'public', 'sitemap.xml'), 'utf-8');
  for (const path of ['/about', '/faq', '/contact']) {
    const entry = xml.match(new RegExp(`<url>\\s*<loc>${ORIGIN}${path}</loc>[\\s\\S]*?</url>`))?.[0];
    assert.ok(entry, `the sitemap lists ${ORIGIN}${path}`);
    assert.match(entry, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
  }
});
