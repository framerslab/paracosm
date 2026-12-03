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
 * The pages load no analytics.
 */
import { siteHeaderHtml, siteLookScript, siteSkipHtml, type SiteHeaderState } from '../../assets/site-header.js';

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
  status: SiteHeaderState | null;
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
 * Frame.dev's accounts, which frame.dev's own footers link, each with the
 * network's mark (Simple Icons, CC0) and the value its press counts as.
 */
const FRAME_SOCIALS: ReadonlyArray<{ network: string; name: string; href: string; mark: string }> = [
  { network: 'x', name: 'Frame.dev on X', href: 'https://x.com/framerslab', mark: 'M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z' },
  { network: 'linkedin', name: 'Frame.dev on LinkedIn', href: 'https://www.linkedin.com/company/framerslab', mark: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z' },
  { network: 'github', name: 'Frame.dev on GitHub', href: 'https://github.com/framerslab', mark: 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12' },
  { network: 'discord', name: 'Frame.dev on Discord', href: 'https://wilds.ai/discord', mark: 'M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z' },
];

/**
 * Frame.dev's social keys: one row of the network marks, drawn in the page
 * in the text's colour and hidden from a screen reader, each key named and
 * opening its account in a new tab. A press counts on the landing page as
 * lp_social_open with its network (assets/landing-replay.js).
 */
const socialKeys = `<ul class="ft-social" aria-label="Frame.dev on social media">${FRAME_SOCIALS.map(({ network, name, href, mark }) =>
  `<li><a href="${href}" target="_blank" rel="noopener noreferrer" aria-label="${name}" data-lp-social="${network}">` +
  `<svg class="ft-mark" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">` +
  `<path fill="currentColor" d="${mark}"/></svg></a></li>`).join('')}</ul>`;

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
export function siteFooterHtml(page: 'landing' | SitePage): string {
  const markup = `<footer role="contentinfo">
  <div class="ft-inner">
    <nav class="ft-links" aria-label="Footer">
      <div class="ft-group">
        <h2 class="ft-name" data-text="heading">Product</h2>
        <ul class="ft-list" role="list">
          <li><a href="/sim">Demo</a><a href="#how-it-works">How it works</a></li>
          <li><a href="#world-models">World models</a><a href="/about">About</a></li>
          <li><a href="/faq">FAQ</a><a href="#compare">Compared with agent frameworks</a></li>
        </ul>
      </div>
      <div class="ft-group">
        <h2 class="ft-name" data-text="heading">Developers</h2>
        <ul class="ft-list" role="list">
          <li><a href="/docs">API reference</a><a href="https://github.com/framerslab/paracosm/blob/master/docs/HTTP_API.md">HTTP API</a></li>
          <li><a href="https://github.com/framerslab/paracosm/blob/master/docs/COOKBOOK.md">Cookbook</a><a href="https://github.com/framerslab/paracosm">GitHub</a><a href="https://www.npmjs.com/package/paracosm">npm</a></li>
        </ul>
      </div>
      <div class="ft-group">
        <h2 class="ft-name" data-text="heading">Frame.dev</h2>
        <ul class="ft-list" role="list">
          <li><a href="https://frame.dev">Frame.dev</a><a href="https://agentos.sh">AgentOS</a><a href="https://wilds.ai">Wilds.ai</a></li>
          <li><a href="https://agentos.sh/blog">Blog</a><a href="/contact">Contact</a><a href="mailto:team@frame.dev">team@frame.dev</a></li>
        </ul>
        ${socialKeys}
      </div>
      <div class="ft-group">
        <h2 class="ft-name" data-text="heading">Legal</h2>
        <ul class="ft-list" role="list">
          <li><a href="#privacy">Privacy</a><a href="#terms">Terms</a><button type="button" data-consent-open hidden>Analytics choices</button></li>
        </ul>
      </div>
    </nav>
    <p class="ft-tagline" data-text="body">Every actor carries its own goals, instructions and HEXACO trait profile, not just a personality. Same start, same seed, divergent timelines.</p>
    <p class="ft-copy"><span class="ft-word" translate="no">PARA<span class="ft-cosm">COSM</span></span> · Apache-2.0 · Frame.dev</p>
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
  const v = esc(ctx.version);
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
<link rel="preload" href="/brand/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link href="/brand/fonts/fonts.css" rel="stylesheet">
<script type="application/ld+json">${schema}</script>
<link rel="stylesheet" href="/brand/landing.css?v=${v}">
<link rel="stylesheet" href="/brand/site-header.css?v=${v}">
<script type="module">
  // The one header of every page (assets/site-header.js): the fold, MORE, the look switch and the mark.
  import { mountSiteHeader } from '/brand/site-header.js?v=${v}';
  const bar = document.querySelector('.sh-bar');
  if (bar) mountSiteHeader(bar);
</script>
</head>
<body class="sp-body">
${siteSkipHtml('sp-title')}
${siteHeaderHtml({ page, status: ctx.status })}
<main id="main-content" class="sp-main">
${main}
</main>
${siteFooterHtml(page)}
</body>
</html>
`;
}
