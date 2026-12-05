/**
 * The site's own pages beside the landing page: About at /about, FAQ at /faq
 * and Contact at /contact, and the one foot every page the server writes
 * whole carries (the landing page and these three).
 *
 * Each page is the landing page's look: its stylesheet (assets/landing.css),
 * its sections, type and tokens in both looks, under the one header of every
 * page (assets/site-header.js) and over the landing page's foot. The FAQ
 * page reads its questions and answers from the landing page's "Questions
 * people ask" (src/dashboard/landing.html, section#faq), so the two never
 * drift, and shows each question as a heading with its answer, before and
 * after its own group of the questions a visitor or an investor asks first.
 */
import { readFileSync } from 'node:fs';
import { BLOG_HREF, siteHeaderHtml, siteLookScript, siteSkipHtml } from '../../assets/site-header.js';
import { footerAboutHtml, footerAgentOsHtml, footerSocialsHtml } from './site-footer-links.js';

/** The site's address, which every canonical link names. */
export const SITE_ORIGIN = 'https://paracosm.agentos.sh';

/** A page of the site beside the landing page. */
export type SitePage = 'about' | 'faq' | 'contact';

/** The address of each page, and each address that names one. */
export const SITE_PAGE_PATHS: Readonly<Record<SitePage, string>> = Object.freeze({
  about: '/about',
  faq: '/faq',
  contact: '/contact',
});

/** The site page an address names, or null. */
export function sitePageAt(pathname: string): SitePage | null {
  for (const [page, path] of Object.entries(SITE_PAGE_PATHS) as Array<[SitePage, string]>) {
    if (pathname === path) return page;
  }
  return null;
}

/** What a page is written with. */
export interface SitePageContext {
  /** The package version, for the asset addresses. */
  version: string;
  /** The visitor's state the header shows, or null while it is unknown. */
  /** The landing page's source, whose "Questions people ask" the FAQ page shows; null when the copy has none. */
  landingHtml: string | null;
  /** How long the server holds a visitor's API key after its last use, in minutes. */
  keyIdleMinutes: number;
  /** Whether this server is the hosted demo, whose runs a visitor tries free. */
  hostedDemo: boolean;
}

const REPO = 'https://github.com/framerslab/paracosm';
const NPM = 'https://www.npmjs.com/package/paracosm';
const TEAM = 'team@frame.dev';
const SOCIAL_IMAGE = `${SITE_ORIGIN}/brand/social/paracosm-social-1200x630.png`;

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

/** A link to another site, opened in a new tab. */
function out(href: string, words: string): string {
  return `<a href="${esc(href)}" target="_blank" rel="noopener">${words}</a>`;
}

const mail = `<a href="mailto:${TEAM}">${TEAM}</a>`;

/**
 * The foot of every page the server writes whole: the landing page and the
 * About, FAQ and Contact pages. On the landing page its section links stay
 * in the page; on the others they lead to the landing page's sections.
 *
 * Each group's links flow side by side on shared rows (assets/landing.css,
 * "the foot"). An item of a group's list is a run of two or three links
 * that keep together, each narrower than the foot's column at 320 px, so a
 * row never holds one link alone. Frame.dev's
 * group ends with one row of its social keys.
 */
export function siteFooterHtml(
  page: 'landing' | SitePage | 'docs' | 'not-found' | 'unsubscribe',
  options: { choices?: boolean; docsCredit?: string } = {},
): string {
  if (page === 'unsubscribe') {
    return `<footer role="contentinfo">
  <div class="ft-inner">
    <nav class="ft-short" aria-label="Footer">
      <a href="/#privacy">Privacy</a>
      <a href="/#terms">Terms</a>
      ${mail}
    </nav>
  </div>
</footer>`;
  }
  const markup = `<footer${page === 'docs' ? ' class="paracosm-docs-footer"' : ''} role="contentinfo">
  <div class="ft-inner">
    <nav class="ft-links" aria-label="Footer">
      <div class="ft-group">
        <h2 class="ft-name" data-text="heading">Product</h2>
        <ul class="ft-list" role="list">
          <li><a href="/sim">Demo</a><a href="#how-it-works">How it works</a><a href="#world-models">World models</a></li>
          <li><a href="#features">Features</a><a href="#compare">Compare agent frameworks</a></li>
        </ul>
      </div>
      <div class="ft-group">
        <h2 class="ft-name" data-text="heading">Developers</h2>
        <ul class="ft-list" role="list">
          <li><a href="/docs">API reference</a><a href="https://github.com/framerslab/paracosm/blob/master/docs/HTTP_API.md">HTTP API</a></li>
          <li><a href="https://github.com/framerslab/paracosm/blob/master/docs/COOKBOOK.md">Cookbook</a><a href="https://github.com/framerslab/paracosm">GitHub</a><a href="https://www.npmjs.com/package/paracosm">npm</a></li>
        </ul>
      </div>
      ${footerAboutHtml}
      <div class="ft-group">
        <h2 class="ft-name" data-text="heading">Frame.dev</h2>
        <ul class="ft-list" role="list">
          <li><a href="https://frame.dev">Frame.dev</a><a href="https://wilds.ai">Wilds.ai</a><a href="${BLOG_HREF}">Blog</a></li>
        </ul>
        ${footerSocialsHtml}
      </div>
      <div class="ft-group">
        <h2 class="ft-name" data-text="heading">Legal</h2>
        <ul class="ft-list" role="list">
          <li class="ft-legal-row"><a href="#privacy">Privacy</a><a href="#terms">Terms</a>${options.choices === false ? '' : '<button type="button" data-consent-open hidden>Analytics choices</button>'}</li>
        </ul>
      </div>
    </nav>
    ${footerAgentOsHtml}
    <p class="ft-copy"><span class="ft-word" translate="no">PARA<span class="ft-cosm">COSM</span></span> · Apache-2.0 · Frame.dev</p>
    ${options.docsCredit ? `<div class="ft-credit">${options.docsCredit}</div>` : ''}
  </div>
</footer>`;
  return page === 'landing' ? markup : markup.replace(/href="#/g, 'href="/#');
}

/** One question of the landing page's FAQ: its id, and its question and answer as the page writes them. */
interface LandingQuestion { id: string; question: string; answer: string }
interface QuestionGroup { label: string; questions: LandingQuestion[] }

/**
 * The landing page's "Questions people ask": each group's label and each
 * question's id, question and answer markup, in page order. An in-page link
 * in an answer leads to the landing page.
 */
export function landingFaq(landingHtml: string | null): QuestionGroup[] {
  if (!landingHtml) return [];
  const start = landingHtml.search(/<section\b[^>]*\sid="faq"/);
  if (start === -1) return [];
  const faq = landingHtml.slice(start, landingHtml.indexOf('</section>', start));
  const groups: QuestionGroup[] = [];
  for (const block of faq.split('<div class="lp-qgroup">').slice(1)) {
    const label = block.match(/<h3 class="lp-group-label">([\s\S]*?)<\/h3>/)?.[1].trim() ?? '';
    const questions: LandingQuestion[] = [];
    for (const fold of block.split(/<details class="lp-fold lp-q"/).slice(1)) {
      const id = fold.match(/^\s*id="([^"]+)"/)?.[1] ?? '';
      const question = fold.match(/<span class="lp-fold-title"[^>]*>([\s\S]*?)<\/span>/)?.[1].trim() ?? '';
      const answer = fold.match(/<div class="lp-fold-body">([\s\S]*?)<\/div>\s*<\/details>/)?.[1].trim() ?? '';
      if (question && answer) questions.push({ id, question, answer: answer.replace(/href="#/g, 'href="/#') });
    }
    if (label && questions.length > 0) groups.push({ label, questions });
  }
  return groups;
}

/** The questions a visitor or an investor asks first, which the landing page does not ask, as the FAQ page's group "The project". */
function projectQuestions(ctx: SitePageContext): QuestionGroup {
  const p = (words: string) => `<p data-text="body">${words}</p>`;
  return {
    label: 'The project',
    questions: [
      {
        id: 'q-who',
        question: 'Who builds Paracosm?',
        answer: p(`${out('https://frame.dev', 'Frame.dev')}, the team behind ${out('https://agentos.sh', 'AgentOS')}, the agent runtime Paracosm runs on. AgentOS carries its agent orchestration, model calls, tool forging and memory. The source is on ${out(REPO, 'GitHub')} and the package on ${out(NPM, 'npm')}.`),
      },
      {
        id: 'q-license',
        question: 'What license is Paracosm under?',
        answer: p(`The Apache License 2.0, in ${out(`${REPO}/blob/master/LICENSE`, 'LICENSE')}. It lets you use, change and distribute Paracosm, in commercial products too, on its conditions, such as giving others a copy of the license and keeping its notices.`),
      },
      {
        id: 'q-keys',
        question: 'Can I use my own API keys?',
        answer: p(`Yes. Your own install reads <code>OPENAI_API_KEY</code> or <code>ANTHROPIC_API_KEY</code> from the environment or a <code>.env</code> file, and you pay your model provider for the runs you make.`)
          + p(`In the hosted demo, enter your own OpenAI or Anthropic key in <a href="/sim?tab=settings#key-openai">Settings</a>. It lifts the demo's run caps and its daily run limit for a run you start; a Digital Twin run takes no key and always counts. The tab keeps your key until it closes or you select Forget my keys, and each key goes only to the provider it belongs to.`),
      },
      {
        id: 'q-data',
        question: 'What data does Paracosm keep?',
        answer: p(`A copy you install from npm or run from the repository loads none of this site's analytics tools. The hosted demo keeps what the <a href="/#privacy">Privacy</a> section lists.`)
          + p(`It saves finished runs for replay, and keeps your saved replay until ten newer runs are saved for your browser, with room for 50 unpinned replays in total. To apply its usage limits it keeps your IP address with a count of your requests until the next UTC midnight, or the next UTC hour for chat. It holds an API key you add in memory while in use and for up to ${ctx.keyIdleMinutes} minutes afterward, then drops it. To run a simulation it sends the run's prompts to OpenAI or Anthropic.`),
      },
      {
        id: 'q-contribute',
        question: 'How do I report a bug or contribute?',
        answer: p(`Search the ${out(`${REPO}/issues`, 'existing issues')}, then use the ${out(`${REPO}/issues/new/choose`, 'issue forms')} to report a bug or propose a feature. Open an issue before a large change, so the approach is agreed before you write it. Report a security issue privately, as the ${out(`${REPO}/blob/master/.github/SECURITY.md`, 'security policy')} says, never in a public issue.`)
          + p(`A contribution comes in under Apache-2.0, the license Paracosm goes out under; sign your commits with <code>git commit -s</code> where you can. ${out(`${REPO}/blob/master/CONTRIBUTING.md`, 'CONTRIBUTING.md')} has the setup and the rules.`),
      },
      {
        id: 'q-team',
        question: 'How do I reach the team?',
        answer: p(`Write to ${mail} about investment, partnerships, private deployment, custom scenarios and government work. Questions about using Paracosm go to ${out('https://wilds.ai/discord', 'Discord')}. The <a href="/contact">Contact</a> page lists every way to reach us.`),
      },
    ],
  };
}

interface PageWords { title: string; description: string; h1: string; schemaType: string }

const WORDS: Readonly<Record<SitePage, PageWords>> = Object.freeze({
  about: {
    title: 'About Paracosm: what-if simulation, built by Frame.dev',
    description: 'Paracosm simulates any what-if as divergent timelines from one shared start. Built by Frame.dev on AgentOS, open source under Apache-2.0, on npm and GitHub.',
    h1: 'About Paracosm',
    schemaType: 'AboutPage',
  },
  faq: {
    title: 'Paracosm FAQ: cost, API keys, data, license and how a run works',
    description: 'What a Paracosm run costs, using your own API keys, what the hosted demo keeps, the Apache-2.0 license, who builds it and how a run works.',
    h1: 'Questions people ask',
    schemaType: 'WebPage',
  },
  contact: {
    title: 'Contact the Paracosm team: team@frame.dev',
    description: 'Write to the Paracosm team at team@frame.dev about investment, partnerships and private deployment. Report bugs in GitHub issues; contribute on GitHub.',
    h1: 'Contact',
    schemaType: 'ContactPage',
  },
});

/** A band of the page: the landing page's section, with its heading. */
function band(id: string, heading: string, body: string): string {
  return `<section class="lp-sec" aria-labelledby="${id}">
  <div class="lp-sec-col">
    <h2 class="lp-h2" id="${id}" data-text="heading">${heading}</h2>
    ${body}
  </div>
</section>`;
}

function aboutMain(ctx: SitePageContext): string {
  const tryIt = ctx.hostedDemo
    ? `Run a what-if in the browser in the <a href="/sim">demo</a>, without an account. Replaying a saved run is free, and a free run uses the host's API keys; your own OpenAI or Anthropic key, entered in Settings, runs more.`
    : `Run a what-if in the browser in this server's <a href="/sim">dashboard</a>, on its own API keys.`;
  return `<section class="lp-sec sp-head" aria-labelledby="sp-title">
  <div class="lp-sec-col">
    <h1 class="sp-title" id="sp-title" data-text="heading">${WORDS.about.h1}</h1>
    <p class="lp-sec-lead" data-text="body">Paracosm simulates any what-if as divergent timelines from one shared start. Change who leads or an event at a past turn, and an AI event director writes each timeline's crises. It is open-source TypeScript, on npm.</p>
  </div>
</section>
${band('sp-what', 'What it does', `<div class="sp-text">
      <p data-text="body">Paracosm compiles a scenario draft, a prompt or a document into a runnable multi-agent world: departments, metrics, crisis templates and progression hooks in one typed <code>ScenarioPackage</code>. It runs that world as timelines from the same seed, roster and dice. The kernel is deterministic; a language model writes the events the scenario does not fix, the department reports and each leader's choices.</p>
      <p data-text="body">Change one thing between timelines, such as who leads, a leader's HEXACO personality or an event at a past turn, and compare where each one ends up. Snapshot any turn and fork it with a different actor, seed or event. A dashboard run takes 2 to 300 actors.</p>
      <p data-text="body">The npm package exports two scenarios, Mars Genesis and Lunar Outpost, and the repository's <code>scenarios/</code> folder holds five more.</p>
    </div>`)}
${band('sp-who', 'Who builds it', `<div class="sp-text">
      <p data-text="body">Paracosm is built by <a href="https://frame.dev">Frame.dev</a>, the team behind <a href="https://agentos.sh">AgentOS</a>, the agent runtime it runs on. AgentOS carries its agent orchestration, model calls, tool forging and memory.</p>
      <p data-text="body">To reach the team about investment, partnerships or private deployment, write to ${mail}.</p>
    </div>`)}
${band('sp-open', 'Open source', `<div class="sp-text">
      <p data-text="body">Paracosm is open source under the <a href="${REPO}/blob/master/LICENSE">Apache-2.0</a> license. The source is on <a href="${REPO}">GitHub</a> and the package on <a href="${NPM}">npm</a>. A contribution comes in under the same license; <a href="${REPO}/blob/master/CONTRIBUTING.md">CONTRIBUTING.md</a> says how.</p>
    </div>`)}
${band('sp-try', 'Try it', `<ul class="sp-list">
      <li data-text="body">${tryIt}</li>
      <li data-text="body">Install the package with <code>npm install paracosm</code>. It needs Node.js 22 or newer and an OpenAI or Anthropic API key.</li>
      <li data-text="body">Serve the same dashboard on your machine with <code>npx paracosm dashboard</code>, at <code>http://localhost:3456</code>.</li>
    </ul>
    <p class="sp-next" data-text="body">More answers are in the <a href="/faq">FAQ</a>, and every way to reach the team is on the <a href="/contact">Contact</a> page.</p>`)}`;
}

/** A slug of a group's label, for its heading's id. */
function slug(label: string): string {
  return 'faq-' + label.toLowerCase().replace(/&amp;/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function faqMain(ctx: SitePageContext): string {
  const landing = landingFaq(ctx.landingHtml);
  const project = projectQuestions(ctx);
  const groups = landing.length > 0 ? [landing[0], project, ...landing.slice(1)] : [project];
  const bands = groups.map((group) => {
    const id = slug(group.label);
    const items = group.questions.map((q) => `<article class="sp-qa">
      <h3 class="lp-h3 sp-q" id="${esc(q.id)}" data-text="heading">${q.question}</h3>
      <div class="lp-fold-body sp-answer">${q.answer}</div>
    </article>`).join('\n    ');
    return band(id, group.label, items);
  }).join('\n');
  return `<section class="lp-sec sp-head" aria-labelledby="sp-title">
  <div class="lp-sec-col">
    <h1 class="sp-title" id="sp-title" data-text="heading">${WORDS.faq.h1}</h1>
    <p class="lp-sec-lead" data-text="body">What a run costs, your own API keys, what the hosted demo keeps, the license, who builds Paracosm and how a run works. For anything this page does not answer, write to ${mail}.</p>
  </div>
</section>
${bands}`;
}

function contactMain(): string {
  const card = (id: string, heading: string, body: string) => `<section class="lp-card sp-card" aria-labelledby="${id}">
      <h2 class="lp-h3" id="${id}" data-text="heading">${heading}</h2>
      ${body}
    </section>`;
  return `<section class="lp-sec sp-head" aria-labelledby="sp-title">
  <div class="lp-sec-col">
    <h1 class="sp-title" id="sp-title" data-text="heading">${WORDS.contact.h1}</h1>
    <p class="lp-sec-lead" data-text="body">Write to the team behind Paracosm, report a bug or contribute.</p>
    <p class="sp-mail" data-text="body"><a href="mailto:${TEAM}">${TEAM}</a></p>
  </div>
</section>
<section class="lp-sec" aria-label="Ways to reach the team">
  <div class="lp-sec-col">
    <div class="lp-cards sp-cards">
    ${card('sp-email', 'Email the team', `<p data-text="body">Write to ${mail} about investment, partnerships, private deployment, custom scenarios and government work. Questions about this site's data go there too.</p>`)}
    ${card('sp-bug', 'Report a bug', `<p data-text="body">Search the <a href="${REPO}/issues">GitHub issues</a> first, then use the <a href="${REPO}/issues/new/choose">issue forms</a>. A bug in the AgentOS runtime belongs in <a href="https://github.com/framerslab/agentos/issues/new/choose">AgentOS's issues</a>.</p>`)}
    ${card('sp-security', 'Report a security issue', `<p data-text="body">Report it privately, as the <a href="${REPO}/blob/master/.github/SECURITY.md">security policy</a> says, never in a public issue.</p>`)}
    ${card('sp-contribute', 'Contribute', `<p data-text="body">The source is at <a href="${REPO}">github.com/framerslab/paracosm</a>. <a href="${REPO}/blob/master/CONTRIBUTING.md">CONTRIBUTING.md</a> has the setup, the rules and how a contribution is licensed.</p>`)}
    ${card('sp-ask', 'Ask a question', `<p data-text="body">Questions about using Paracosm and general discussion go to <a href="https://wilds.ai/discord">Discord</a>.</p>`)}
    </div>
  </div>
</section>`;
}

/** The whole page at a site page's address. */
export function sitePageHtml(page: SitePage, ctx: SitePageContext): string {
  const words = WORDS[page];
  const url = `${SITE_ORIGIN}${SITE_PAGE_PATHS[page]}`;
  const title = esc(words.title);
  const description = esc(words.description);
  const schema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': words.schemaType,
    name: words.title,
    description: words.description,
    url,
    isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
    about: { '@id': `${SITE_ORIGIN}/#software` },
    publisher: { '@id': `${SITE_ORIGIN}/#publisher` },
  }).replace(/</g, '\\u003c');
  const main = page === 'about' ? aboutMain(ctx) : page === 'faq' ? faqMain(ctx) : contactMain();

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="author" content="Frame">
<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">
<link rel="canonical" href="${url}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<meta property="og:site_name" content="Paracosm by AgentOS">
<meta property="og:image" content="${SOCIAL_IMAGE}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${SOCIAL_IMAGE}">
<meta name="theme-color" content="#0a0806">
${siteLookScript(page)}
<link rel="icon" href="/favicon.png" sizes="32x32">
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<script type="application/ld+json">${schema}</script>
${linkedFrameAssets(ctx.version)}
</head>
<body class="sp-body">
${siteSkipHtml('sp-title')}
${siteHeaderHtml({ page })}
<main id="main-content" class="sp-main">
${main}
</main>
${siteFooterHtml(page)}
</body>
</html>
`;
}

const mount = "const bar = document.querySelector('.sh-bar'); if (bar) mountSiteHeader(bar);";

function linkedFrameAssets(version: string): string {
  const v = encodeURIComponent(version);
  return `<link rel="preload" href="/brand/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link href="/brand/fonts/fonts.css" rel="stylesheet">
<link rel="stylesheet" href="/brand/landing.css?v=${v}">
<link rel="stylesheet" href="/brand/site-header.css?v=${v}">
<script type="module">
  import { mountSiteHeader } from '/brand/site-header.js?v=${v}';
  ${mount}
</script>`;
}

/** The token page makes no asset requests. All inputs here are shipped files. */
function inlineMailFrame(): string {
  const asset = (name: string) => readFileSync(new URL(`../../assets/${name}`, import.meta.url));
  const fonts = asset('fonts/fonts.css').toString().replace(
    /url\('\/brand\/fonts\/([a-z0-9-]+\.woff2)'\) format\('woff2-variations'\), url\('\/brand\/fonts\/\1'\) format\('woff2'\)/g,
    (_whole, name: string) => `url('data:font/woff2;base64,${asset(`fonts/${name}`).toString('base64')}') format('woff2')`,
  );
  const headerModule = asset('site-header.js').toString().replace(/<\/script/gi, '<\\/script');
  return `<link rel="icon" href="data:,">
<style>${fonts}
${asset('landing.css')}
${asset('site-header.css')}</style>
<script type="module">${headerModule}
${mount}</script>`;
}

let mailFrame: string | undefined;

function standalonePage(page: 'not-found' | 'unsubscribe', title: string, body: string, version: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#0a0806">
<title>${esc(title)} · Paracosm</title>
${siteLookScript(page)}
${page === 'unsubscribe' ? (mailFrame ??= inlineMailFrame()) : linkedFrameAssets(version)}
</head>
<body class="sp-body">
${siteSkipHtml('main-content')}
${siteHeaderHtml({ page })}
<main class="sp-main" id="main-content" tabindex="-1">
<section class="lp-sec sp-head">
<div class="lp-sec-col">
<h1 class="sp-title" data-text="heading">${esc(title)}</h1>
<div class="sp-text">${body}</div>
</div>
</section>
</main>
${siteFooterHtml(page)}
</body>
</html>`;
}

/** The shared frame and home action for a missing HTML document. */
export function missingPageHtml(version: string): string {
  return standalonePage('not-found', 'This page is not here', `<div class="sp-actions">
<p data-text="body">Check the address or start again from the home page.</p>
<a class="sp-action" data-read-exception="primary" href="/">Go to the home page</a>
</div>`, version);
}

/** The self-contained frame around a state of the native unsubscribe form. */
export function unsubscribePageHtml(title: string, body: string): string {
  return standalonePage('unsubscribe', title, body, '');
}
