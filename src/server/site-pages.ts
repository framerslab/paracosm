/**
 * The site's own pages beside the landing page: About at /about, FAQ at
 * /faq, Contact at /contact, Privacy at /privacy, Terms at /terms and the
 * digital twin API page at /digital-twin, and the foot of every page the
 * server writes (the landing page, these six, the API docs, a missing page
 * and the email unsubscribe page).
 *
 * Each page is the landing page's look: its stylesheet (assets/landing.css),
 * its sections, type and tokens in both looks, under the one header of every
 * page (assets/site-header.js) and over the one foot
 * (src/server/site-footer-links.ts). The FAQ page reads its questions and
 * answers from the landing page's "Questions people ask"
 * (src/dashboard/landing.html, section#faq), so the two never drift, before
 * and after its own group of the questions a visitor or an investor asks
 * first. The FAQ, Contact and About pages and the missing and unsubscribe
 * pages follow the design round of docs/design/small-pages-2026-12-14
 * (DECISIONS.md): the FAQ's questions open in place and its cost and forging
 * answers show the saved run the home page plays (src/server/saved-run.ts),
 * Contact gives the address once with a Copy key, About draws the saved run's
 * shared start and both timelines, and a glider crosses the missing and
 * unsubscribe pages. assets/site-pages.js runs their keys. The Privacy
 * and Terms pages' text and dates are src/server/legal-pages.ts. The digital
 * twin API page's words are FEATURES.md of its design round
 * (docs/design/digital-twin-page-2026-12-08/).
 */
import { readFileSync } from 'node:fs';
import { siteHeaderHtml, siteLookScript, siteSkipHtml } from '../../assets/site-header.js';
import { LEGAL_UPDATED, privacyMain, termsMain } from './legal-pages.js';
import { TWIN_REQUEST, TWIN_RESPONSE, TWIN_RUN_TURNS, TWIN_TAB_HREF, TWIN_TYPESCRIPT, highlightCode } from './digital-twin-example.js';
import type { TwinRecording } from './digital-twin-recording.js';
import type { TwinClip } from './digital-twin-clip.js';
import { siteFootHtml } from './site-footer-links.js';
import { durationWords, type SavedRunFacts } from './saved-run.js';

/** The site's address, which every canonical link names. */
export const SITE_ORIGIN = 'https://paracosm.agentos.sh';

/** A page of the site beside the landing page. */
export type SitePage = 'about' | 'faq' | 'contact' | 'privacy' | 'terms' | 'digital-twin';

/** The address of each page, and each address that names one. */
export const SITE_PAGE_PATHS: Readonly<Record<SitePage, string>> = Object.freeze({
  about: '/about',
  faq: '/faq',
  contact: '/contact',
  privacy: '/privacy',
  terms: '/terms',
  'digital-twin': '/digital-twin',
});

/**
 * The day the digital twin API page's text last changed: its structured
 * data's dateModified, which its sitemap entry's lastmod matches
 * (tests/cli/server-app-digital-twin-page.test.ts holds the two together).
 * Moved in the same change as the page's words.
 */
export const DIGITAL_TWIN_UPDATED = '2026-12-11';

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
  /** The turns the Digital twin tab's run takes on this server, which the digital twin API page says. */
  twinTurns: number;
  /** The recording of the worked example the digital twin API page draws, or null when the build holds none. */
  twinRecording: TwinRecording | null;
  /** The clip of the worked example the digital twin API page shows under its keys; absent or null when the build holds none. */
  twinClip?: TwinClip | null;
  /** The saved run the home page plays, whose figures the FAQ and About pages show; absent or null when the build holds none. */
  savedRun?: SavedRunFacts | null;
}

const REPO = 'https://github.com/framerslab/paracosm';
/** The HTTP API docs' section for the route a twin run goes through. */
const TWIN_ROUTE_DOCS = `${REPO}/blob/master/docs/HTTP_API.md#post-apiquickstartsimulate-intervention`;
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
 * The foot of a page the server writes: the one short foot of every page
 * (src/server/site-footer-links.ts), with the same links in the same order.
 * The API docs' foot carries TypeDoc's credit under its closing line, and
 * offers Analytics choices only where the server adds the consent bar. The
 * email unsubscribe page runs no analytics, so its foot offers no choices.
 */
export function siteFooterHtml(
  page: 'landing' | SitePage | 'docs' | 'not-found' | 'unsubscribe',
  options: { choices?: boolean; docsCredit?: string } = {},
): string {
  return siteFootHtml({
    className: page === 'docs' ? 'paracosm-docs-footer' : undefined,
    choices: page === 'unsubscribe' || options.choices === false ? 'none' : 'control',
    credit: options.docsCredit,
  });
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
          + p(`In the hosted demo, enter your own OpenAI or Anthropic key in <a href="/sim?tab=settings#key-openai">Settings</a>. It lifts the demo's run caps and its daily run limit for a run you start, a Digital Twin run included. The tab keeps your key until it closes or you remove it there, and each key goes only to the provider it belongs to.`),
      },
      {
        id: 'q-data',
        question: 'What data does Paracosm keep?',
        answer: p(`A copy you install from npm or run from the repository loads none of this site's analytics tools. The hosted demo keeps what the <a href="/privacy">Privacy</a> page lists.`)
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

/** The digital twin API page's words, as FEATURES.md of its design round gives them (features 1 and 8). */
export const DIGITAL_TWIN_WORDS = Object.freeze({
  title: 'Digital twin API in TypeScript, for people and teams | Paracosm',
  description: 'Digital twin API in TypeScript. Describe one person, team or market and one change, then run it with the change and without it from the same seed. Open source.',
  h1: 'Digital twin API: run one person with your change and without it',
  lead: 'Paracosm is an open-source digital twin API. Describe one person, team or market and the change you are weighing. AI agents play it forward turn by turn, once with the change and once without it, from the same seed.',
  kind: 'A twin here is a person, a team or a market, and it models decisions. The machine kind of digital twin, fed by sensors, is a different tool.',
});

/** The words of the page's clip (feature 3). */
export const TWIN_CLIP_WORDS = Object.freeze({
  name: "A twin run in the demo's Digital twin tab",
  caption: "A twin run in the demo's Digital twin tab: the subject and the change go in, the turns arrive, the result opens.",
  play: 'Play the clip',
  pause: 'Pause the clip',
  fold: 'What the clip shows',
  error: "The clip did not load. The picture shows the same run's result.",
});

/**
 * The clip of the worked example under the keys (feature 3, direction d1):
 * the column's width at 16 to 9, its poster shown with nothing drawn over it
 * until Play the clip is pressed, its caption, then Play the clip and What
 * the clip shows on one row. Only the clip's metadata is fetched before a
 * press. The player's own controls show once it plays, and the burned-in
 * captions are also a track. A build with the poster alone shows it as a
 * plain picture with its caption. The page's script shows Play the clip, so
 * with scripts off the poster and the fold stand. An error says so under
 * the poster.
 */
function twinClipFigure(clip: TwinClip | null): string {
  if (!clip) return '';
  const caption = `<figcaption class="sp-clip-caption" data-text="other">${esc(TWIN_CLIP_WORDS.caption)}</figcaption>`;
  if (!clip.video) {
    return `
    <figure class="sp-clip">
      <div class="sp-clip-frame"><img class="sp-clip-poster" src="${esc(clip.poster)}" width="1280" height="720" alt="${esc(TWIN_CLIP_WORDS.caption)}"></div>
      ${caption}
    </figure>`;
  }
  const lines = clip.lines.map((line) => `<li>${esc(line)}</li>`).join('');
  return `
    <figure class="sp-clip">
      <div class="sp-clip-frame">
        <video class="sp-clip-video" preload="none" muted playsinline poster="${esc(clip.poster)}" width="1280" height="720" aria-label="${esc(TWIN_CLIP_WORDS.name)}">
          ${clip.video.webm ? `<source src="${esc(clip.video.webm)}" type="video/webm">` : ''}
          ${clip.video.src ? `<source src="${esc(clip.video.src)}" type="video/mp4">` : ''}
          <track kind="captions" src="${esc(clip.video.captions)}" srclang="en" label="English">
        </video>
      </div>
      ${caption}
      <p class="sp-clip-error" data-text="other" role="status" hidden>${esc(TWIN_CLIP_WORDS.error)}</p>
      <div class="sp-clip-row">
        <button type="button" class="lp-star sp-clip-play" aria-pressed="false" hidden>${esc(TWIN_CLIP_WORDS.play)}</button>
        <details class="sp-clip-lines"><summary data-text="other">${esc(TWIN_CLIP_WORDS.fold)}</summary><ol class="sp-clip-list" data-text="other">${lines}</ol></details>
      </div>
    </figure>`;
}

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
  privacy: {
    title: 'Paracosm privacy: analytics, cookies, saved runs and keys',
    description: 'What the Paracosm site and its hosted demo count and keep, and for how long: analytics tools and your choices, cookies, saved runs, usage limits and API keys.',
    h1: 'Privacy',
    schemaType: 'WebPage',
  },
  terms: {
    title: 'Paracosm terms: the site, the hosted demo and your API keys',
    description: 'The terms for paracosm.agentos.sh and its hosted demo, run by Framers Lab, Inc.: the Apache-2.0 code, demo limits, your own API keys, fair use and liability.',
    h1: 'Terms',
    schemaType: 'WebPage',
  },
  'digital-twin': {
    title: DIGITAL_TWIN_WORDS.title,
    description: DIGITAL_TWIN_WORDS.description,
    h1: DIGITAL_TWIN_WORDS.h1,
    schemaType: 'TechArticle',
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

/**
 * About's drawing of the saved run the home page plays: the colony both
 * leaders start with, in neutral tiles with every person in it, and each
 * leader's colony at the last turn in that leader's colour, every person
 * alive drawn as a ring. The words are written here, so they read with
 * scripts off; the page's script draws the tiles and the rings with the home
 * page's module (assets/site-pages.js).
 */
function splitFigure(run: SavedRunFacts | null): string {
  if (!run) return '';
  const field = (which: 'start' | '0' | '1', name: string, when: string) => `<div class="sp-field sp-field-${which === 'start' ? 'start' : which === '0' ? 'a' : 'b'}" data-field="${which}">
        <p class="sp-field-name" data-text="other">${name}</p>
        <p class="sp-field-when" data-text="other">${when}</p>
        <div class="sp-field-ground"><canvas class="lp-tiles"></canvas><div class="sp-people"></div></div>
      </div>`;
  const leader = (side: 0 | 1) => `<span class="lp-swatch lp-swatch-${side === 0 ? 'a' : 'b'}" aria-hidden="true"></span>${esc(run.leaders[side])}, <span class="sp-alive">${run.end.alive[side]} alive</span>`;
  return `<figure class="sp-split" aria-labelledby="sp-split-words">
      ${field('start', 'Same start', `Year ${run.start.year}, ${run.start.people} people`)}
      <div class="sp-split-lines" aria-hidden="true"></div>
      <div class="sp-split-ends">
      ${field('0', leader(0), `Turn ${run.end.turn}, year ${run.end.year}`)}
      ${field('1', leader(1), `Turn ${run.end.turn}, year ${run.end.year}`)}
      </div>
      <figcaption class="sp-field-key" id="sp-split-words" data-text="other">The run the <a href="/">home page</a> plays, ${esc(run.scenario)}: both leaders start from the same colony, and each timeline ends as drawn. A tile grew from a person's mood, brightest where it was born in the turn shown, and a ring is a person alive.</figcaption>
    </figure>`;
}

/**
 * The About page (DECISIONS.md of docs/design/small-pages-2026-12-14): the
 * heading and lead beside the saved run drawn as one shared start and the two
 * timelines it split into, then What it does, Who builds it, Open source and
 * Try it, side by side from 1,100 px, every sentence and link of the page
 * before it kept under its heading.
 */
function aboutMain(ctx: SitePageContext): string {
  const tryIt = ctx.hostedDemo
    ? `Run a what-if in the browser in the <a href="/sim">demo</a>, without an account. Replaying a saved run is free, and a free run uses the host's API keys; your own OpenAI or Anthropic key, entered in Settings, runs more.`
    : `Run a what-if in the browser in this server's <a href="/sim">dashboard</a>, on its own API keys.`;
  const figure = splitFigure(ctx.savedRun ?? null);
  const part = (id: string, heading: string, body: string) => `<div class="sp-about-part">
      <h2 class="lp-h2" id="${id}" data-text="heading">${heading}</h2>
      ${body}
    </div>`;
  return `<section class="lp-sec sp-head" aria-labelledby="sp-title">
  <div class="lp-sec-col${figure ? ' sp-about-first' : ''}">
    <div class="sp-about-words">
      <h1 class="sp-title" id="sp-title" data-text="heading">${WORDS.about.h1}</h1>
      <p class="lp-sec-lead" data-text="body">Paracosm simulates any what-if as divergent timelines from one shared start. Change who leads or an event at a past turn, and an AI event director writes each timeline's crises. It is open-source TypeScript, on npm.</p>
    </div>
    ${figure}
  </div>
</section>
<section class="lp-sec sp-about-parts" aria-label="About the project">
  <div class="lp-sec-col sp-about-grid">
    ${part('sp-what', 'What it does', `<div class="sp-text">
      <p data-text="body">Model one person, team or market under a proposed change and compare it against a control arm with the <a href="/digital-twin">digital twin API</a> (<code>paracosm/digital-twin</code>), or compile a scenario draft, a prompt or a document into a runnable multi-agent scenario across organizations, policies, clinical workflows or worlds: Departments, metrics, crisis templates and progression hooks in one typed <code>ScenarioPackage</code>. Paracosm runs each scenario as timelines from the same seed, roster and dice. The kernel is deterministic; a language model writes the events the scenario does not fix, the department reports and each leader's choices.</p>
      <p data-text="body">Change one thing between timelines, such as who leads, a leader's HEXACO personality or an event at a past turn, and compare where each one ends up. Snapshot any turn and fork it with a different actor, seed or event. A dashboard run takes 2 to 300 actors.</p>
      <p data-text="body">The npm package exports two scenarios, Mars Genesis and Lunar Outpost, and the repository's <code>scenarios/</code> folder holds six more.</p>
    </div>`)}
    <div class="sp-about-pair">
    ${part('sp-who', 'Who builds it', `<div class="sp-text">
      <p data-text="body">Paracosm is built by <a href="https://frame.dev">Frame.dev</a>, the team behind <a href="https://agentos.sh">AgentOS</a>, the agent runtime it runs on. AgentOS carries its agent orchestration, model calls, tool forging and memory.</p>
      <p data-text="body">To reach the team about investment, partnerships or private deployment, write to ${mail}.</p>
    </div>`)}
    ${part('sp-open', 'Open source', `<div class="sp-text">
      <p data-text="body">Paracosm is open source under the <a href="${REPO}/blob/master/LICENSE">Apache-2.0</a> license. The source is on <a href="${REPO}">GitHub</a> and the package on <a href="${NPM}">npm</a>. A contribution comes in under the same license; <a href="${REPO}/blob/master/CONTRIBUTING.md">CONTRIBUTING.md</a> says how.</p>
    </div>`)}
    </div>
    ${part('sp-try', 'Try it', `<ul class="sp-list">
      <li data-text="body">${tryIt}</li>
      <li data-text="body">Install the package with <code>npm install paracosm</code>. It needs Node.js 22 or newer and an OpenAI or Anthropic API key, or a model on your own computer through Ollama.</li>
      <li data-text="body">Serve the same dashboard on your machine with <code>npx paracosm dashboard</code>, at <code>http://localhost:3456</code>.</li>
    </ul>
    <div class="sp-try-keys">
      <a class="sp-action sp-action-quiet sp-try-run" href="/sim">Run a what-if</a>
      <div class="lp-install sp-install">
        <div class="lp-install-field" tabindex="-1">
          <code class="lp-install-line" id="sp-install-line" tabindex="0" role="region" aria-label="Install command" translate="no">npm install paracosm</code>
          <button type="button" class="lp-copy" data-copy="npm install paracosm" data-select="sp-install-line" data-status="sp-install-status" aria-label="Copy the install command" hidden>Copy</button>
        </div>
        <p class="lp-copy-status" id="sp-install-status" role="status"></p>
      </div>
    </div>
    <p class="sp-next" data-text="body">More answers are in the <a href="/faq">FAQ</a>, and every way to reach the team is on the <a href="/contact">Contact</a> page.</p>`)}
  </div>
</section>`;
}

/** A slug of a group's label, for its heading's id. */
function slug(label: string): string {
  return 'faq-' + label.toLowerCase().replace(/&amp;/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** The question each group of the FAQ page opens on: the one whose answer shows the product. */
const GROUP_LEADS: Readonly<Record<string, string>> = Object.freeze({ 'Cost and access': 'q-cost', 'How a run works': 'q-forge' });

/** A department as a line reads it: `life-support` reads Life support. */
function departmentWords(name: string): string {
  const words = name.replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A name in code, with a place to break after each of its underscores. */
function codeWords(name: string): string {
  return esc(name).replace(/_/g, '_<wbr>');
}

/** The cost answer's figures: the saved run the home page plays, as its digest records it. */
function runFigure(run: SavedRunFacts | null): string {
  if (!run) return '';
  const figures: Array<[string, string]> = [
    ['Scenario', esc(run.scenario)],
    ['Leaders', `${esc(run.leaders[0])} and ${esc(run.leaders[1])}`],
    ['Length', `${run.turns} turns`],
    ['Cost', `$${run.usd.toFixed(2)}`],
    ['Calls', `${run.llmCalls} model calls`],
    ...(run.seconds ? [['Time', durationWords(run.seconds)] as [string, string]] : []),
  ];
  return `<figure class="sp-shows sp-facts">
        <figcaption class="sp-facts-head" data-text="other">The saved run the <a href="/">home page</a> plays, as it ran</figcaption>
        <dl class="sp-facts-list">${figures.map(([label, value]) => `<div><dt data-text="other">${label}</dt><dd data-text="other">${value}</dd></div>`).join('')}</dl>
      </figure>`;
}

/** The forging answer's card: a tool the saved run forged, in the home page's card (`.lp-peek`), with the judge's verdict. */
function toolFigure(run: SavedRunFacts | null): string {
  const tool = run?.tool;
  if (!tool) return '';
  const fields = ([['Takes', tool.inputs], ['Gives', tool.outputs]] as const)
    .filter(([, names]) => names.length > 0)
    .map(([label, names]) => `<div><p class="lp-peek-about" data-text="other">${label}</p><ul>${names.map(name => `<li translate="no" data-text="other">${codeWords(name)}</li>`).join('')}</ul></div>`)
    .join('');
  return `<figure class="sp-shows sp-tool lp-peek">
        <figcaption class="lp-peek-about" data-text="other">A tool the saved run forged: ${esc(departmentWords(tool.department))}, ${esc(tool.leader)}, turn ${tool.turn}</figcaption>
        <p class="lp-peek-name lp-peek-tool sp-tool-name" translate="no" data-text="heading">${codeWords(tool.name)}</p>
        <p class="lp-peek-judge" data-text="other"><span class="${tool.passed ? 'lp-judged' : 'lp-judged lp-refused-tool'}">${tool.passed ? 'Judge approved' : 'Rejected'}</span> <span class="lp-judged-score">${tool.score.toFixed(2)}</span></p>
        ${tool.about ? `<p class="lp-peek-words" data-text="body">${esc(tool.about)}</p>` : ''}
        ${fields ? `<div class="lp-peek-fields">${fields}</div>` : ''}
      </figure>`;
}

/**
 * The FAQ's folds, in the page itself after its questions: each answer but
 * the first of its group folds before the page is drawn, its key opens and
 * closes it, and a find in the page opens the answer it finds in.
 */
const FAQ_FOLDS = `(function () {
  document.querySelectorAll('main .sp-qa').forEach(function (qa) {
    var key = qa.querySelector('.sp-q-key');
    var answer = qa.querySelector('.sp-answer');
    if (!key || !answer) return;
    var set = function (open) {
      key.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) answer.removeAttribute('hidden');
      else answer.setAttribute('hidden', 'until-found');
    };
    if (answer.hasAttribute('data-fold')) set(false);
    key.addEventListener('click', function () { set(key.getAttribute('aria-expanded') !== 'true'); });
    answer.addEventListener('beforematch', function () { key.setAttribute('aria-expanded', 'true'); });
  });
})();`;

/**
 * The FAQ page (DECISIONS.md of docs/design/small-pages-2026-12-14): its
 * search and its groups in a column at the left, its questions at the right.
 * Each question is a heading whose key opens its answer in place, and the
 * first answer of each group stands open; the others are hidden until a
 * press, their address or a find in the page opens them. The answers are
 * written open and FAQ_FOLDS folds them as the page is read, so with scripts
 * off every answer is open, and the keys work when the page's script does not
 * load. The cost answer leads its group with the saved
 * run's figures, and the forging answer leads its group with a tool the run
 * forged. The page's script (assets/site-pages.js) adds the search.
 */
function faqMain(ctx: SitePageContext): string {
  const landing = landingFaq(ctx.landingHtml);
  const project = projectQuestions(ctx);
  const groups = (landing.length > 0 ? [landing[0], project, ...landing.slice(1)] : [project]).map((group) => {
    const at = group.questions.findIndex((q) => q.id === GROUP_LEADS[group.label]);
    return at > 0 ? { ...group, questions: [group.questions[at], ...group.questions.filter((_, index) => index !== at)] } : group;
  });
  const run = ctx.savedRun ?? null;
  const shows: Readonly<Record<string, string>> = { 'q-cost': runFigure(run), 'q-forge': toolFigure(run) };
  const sections = groups.map((group) => {
    const id = slug(group.label);
    const items = group.questions.map((q, index) => `<div class="sp-qa">
        <h3 class="sp-q" id="${esc(q.id)}" data-text="heading"><button type="button" class="sp-q-key" aria-expanded="true" aria-controls="${esc(q.id)}-answer"><span>${q.question}</span><span class="sp-q-sign" aria-hidden="true"></span></button></h3>
        <div class="sp-answer" id="${esc(q.id)}-answer"${index === 0 ? '' : ' data-fold'}><div class="lp-fold-body">${q.answer}${shows[q.id] ?? ''}</div></div>
      </div>`).join('\n      ');
    return `<section class="sp-group" aria-labelledby="${id}">
      <h2 class="lp-h2" id="${id}" data-text="heading">${group.label}</h2>
      ${items}
    </section>`;
  }).join('\n    ');
  const nav = groups.map((group) => `<li><a href="#${slug(group.label)}" data-text="other">${group.label}</a></li>`).join('');
  // On a phone the groups are one row that scrolls sideways; these keys at its ends move it, and the page's script shows them.
  const step = (way: -1 | 1) => `<button type="button" class="sp-faq-step" data-step="${way}" aria-label="${way < 0 ? 'Earlier groups' : 'Later groups'}" hidden><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${way < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg></button>`;
  return `<section class="lp-sec sp-head" aria-labelledby="sp-title">
  <div class="lp-sec-col">
    <h1 class="sp-title" id="sp-title" data-text="heading">${WORDS.faq.h1}</h1>
    <p class="lp-sec-lead" data-text="body">What a run costs, your own API keys, what the hosted demo keeps, the license, who builds Paracosm and how a run works. For anything this page does not answer, write to ${mail}.</p>
  </div>
</section>
<section class="lp-sec sp-faq-sec" aria-label="The questions">
  <div class="lp-sec-col sp-faq">
    <div class="sp-faq-side">
      <div class="sp-faq-find" role="search" hidden>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>
        <input type="search" id="sp-faq-search" aria-label="Search questions" placeholder="Search questions" autocomplete="off" spellcheck="false" aria-describedby="sp-faq-count">
      </div>
      <p class="sp-faq-count" id="sp-faq-count" role="status" data-text="other"></p>
      <nav class="sp-faq-nav" aria-label="Groups">${step(-1)}<ul>${nav}</ul>${step(1)}</nav>
    </div>
    <div class="sp-faq-groups">
    ${sections}
    </div>
  </div>
</section>
<script>${FAQ_FOLDS}</script>`;
}

/** A line drawing a row of the Contact page leads with, 24 px in the ink, which a screen reader skips. */
function glyph(paths: string): string {
  return `<svg class="sp-row-glyph" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

const GLYPHS = {
  mail: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3.5 6.5 12 13l8.5-6.5"/>',
  bug: '<path d="M8 10a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0z"/><path d="M12 10v9M4 13h4M16 13h4M5 8l3 2M19 8l-3 2M5 19l3-2M19 19l-3-2M10 6 8.5 4M14 6l1.5-2"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>',
  branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10M18 9c0 5-12 3-12 8"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/>',
} as const;

/**
 * The Contact page (DECISIONS.md of docs/design/small-pages-2026-12-14): the
 * address once, large, with its Copy key, which the page's script shows
 * (assets/site-pages.js), then one row a way to reach the team: its line
 * drawing, its heading, its words with their links, and a key at its end.
 */
function contactMain(): string {
  const row = (id: string, drawing: string, heading: string, words: string, key: { href: string; words: string }) => `<li class="sp-row">
        ${glyph(drawing)}
        <h2 class="sp-row-head" id="${id}" data-text="heading">${heading}</h2>
        <p data-text="body">${words}</p>
        <a class="sp-row-key" href="${esc(key.href)}"${key.href.startsWith('mailto:') ? '' : ' target="_blank" rel="noopener"'} aria-describedby="${id}" data-text="body">${key.words}<span aria-hidden="true">&nbsp;&#8599;</span></a>
      </li>`;
  return `<section class="lp-sec sp-head" aria-labelledby="sp-title">
  <div class="lp-sec-col">
    <h1 class="sp-title" id="sp-title" data-text="heading">${WORDS.contact.h1}</h1>
    <p class="lp-sec-lead" data-text="body">Write to the team behind Paracosm, report a bug or contribute.</p>
    <div class="sp-mail">
      <a class="sp-mail-address" href="mailto:${TEAM}" id="sp-mail-address" data-text="heading">${TEAM}</a>
      <button type="button" class="sp-action sp-copy" data-copy="${TEAM}" data-select="sp-mail-address" aria-label="Copy the address" hidden><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/></svg><span class="sp-copy-word">Copy</span></button>
      <p class="sp-copy-status" role="status" data-text="other"></p>
    </div>
  </div>
</section>
<section class="lp-sec sp-reach" aria-label="Ways to reach the team">
  <div class="lp-sec-col">
    <ul class="sp-rows">
      ${row('sp-email', GLYPHS.mail, 'Email the team', `Write to the team about investment, partnerships, private deployment, custom scenarios and government work. Questions about this site's data go there too.`, { href: `mailto:${TEAM}`, words: 'Write an email' })}
      ${row('sp-bug', GLYPHS.bug, 'Report a bug', `Search the <a href="${REPO}/issues">GitHub issues</a> first, then use the <a href="${REPO}/issues/new/choose">issue forms</a>. A bug in the AgentOS runtime belongs in <a href="https://github.com/framerslab/agentos/issues/new/choose">AgentOS's issues</a>.`, { href: `${REPO}/issues/new/choose`, words: 'Open an issue' })}
      ${row('sp-security', GLYPHS.shield, 'Report a security issue', `Report it privately, as the <a href="${REPO}/blob/master/.github/SECURITY.md">security policy</a> says, never in a public issue.`, { href: `${REPO}/blob/master/.github/SECURITY.md`, words: 'Read the policy' })}
      ${row('sp-contribute', GLYPHS.branch, 'Contribute', `The source is at <a href="${REPO}">github.com/framerslab/paracosm</a>. <a href="${REPO}/blob/master/CONTRIBUTING.md">CONTRIBUTING.md</a> has the setup, the rules and how a contribution is licensed.`, { href: `${REPO}/blob/master/CONTRIBUTING.md`, words: 'How to contribute' })}
      ${row('sp-ask', GLYPHS.chat, 'Ask a question', `Questions about using Paracosm and general discussion go to <a href="https://wilds.ai/discord">Discord</a>.`, { href: 'https://wilds.ai/discord', words: 'Join Discord' })}
    </ul>
  </div>
</section>`;
}

/** "2 turns", "1 turn". */
function turnsWords(turns: number): string {
  return `${turns} ${turns === 1 ? 'turn' : 'turns'}`;
}

/**
 * The run key's second line: on the hosted demo the free run and its turns,
 * read from the server, else that the run uses this server's keys.
 */
export function twinRunKeyLine(ctx: Pick<SitePageContext, 'hostedDemo' | 'twinTurns'>): string {
  return ctx.hostedDemo ? `A free run, ${turnsWords(ctx.twinTurns)}` : "On this server's keys";
}

/**
 * One of the page's code panes: the site's dark pane (`.lp-code`) with its
 * caption, a Copy key the page's script shows, its status line and the
 * code as a named region that scrolls inside itself.
 */
function codePane(o: { id: string; caption: string; region: string; copy: string; code: string; language: 'json' | 'typescript' }): string {
  return `<div class="lp-code" tabindex="-1">
      <div class="lp-code-head"><span class="lp-code-caption" data-text="other">${esc(o.caption)}</span><button type="button" class="lp-code-copy" aria-label="${esc(o.copy)}" hidden>Copy</button></div>
      <p class="lp-code-status" role="status" aria-label="Copy result"></p>
      <pre class="lp-code-body" id="${o.id}" tabindex="0" role="region" aria-label="${esc(o.region)}" translate="no"><code>${highlightCode(o.code, o.language)}</code></pre>
    </div>`;
}

/**
 * A measure's value as the figure shows it: the number exactly as the
 * recording holds it, with its unit. Nothing is rounded here, so two values
 * the recording keeps apart stay apart and in their order (10004 and 10004.9,
 * 50.001 and 50.002); the recording sets the precision its values carry.
 */
function measureValue(measure: { value: number; unit?: string }): string {
  const figure = String(measure.value);
  return measure.unit ? `${figure}${/^[%°]/.test(measure.unit) ? '' : ' '}${measure.unit}` : figure;
}

/** The two arms' names, as the figure and its switch say them. */
const ARM_NAMES = { treated: 'With the change', control: 'Control' } as const;
type Arm = keyof typeof ARM_NAMES;

/**
 * One turn of one arm: its number, the decision in one line, and each
 * measure's value with the other arm's value for the same turn under it.
 */
function turnCell(recording: TwinRecording, arm: Arm, index: number): string {
  const other: Arm = arm === 'treated' ? 'control' : 'treated';
  const turn = recording.arms[arm].turns[index];
  const twin = recording.arms[other].turns[index];
  const measures = turn.measures.map((measure) => {
    const across = twin.measures.find((m) => m.id === measure.id);
    return `<div class="sp-measure"><dt data-text="other">${esc(measure.label)}</dt><dd><span class="sp-value" data-text="other">${esc(measureValue(measure))}</span>${across ? `<span class="sp-other" data-text="other">${ARM_NAMES[other]} ${esc(measureValue(across))}</span>` : ''}</dd></div>`;
  }).join('');
  return `<li><div class="sp-turn" role="group" aria-label="Turn ${turn.turn}">
          <p class="sp-turn-name" data-text="other">Turn ${turn.turn}</p>
          <p class="sp-decision" data-text="other">${esc(turn.decision)}</p>
          <dl class="sp-measures">${measures}</dl>
        </div></li>`;
}

/**
 * The worked example's two arms (feature 4). From 1,100 px: the shared start
 * once at the left, then With the change over Control, a turn of one arm
 * over the same turn of the other. Under 1,100 px: a switch of two radios,
 * then the chosen arm's turns as a list; the radios work with scripts off.
 * With no recording in the build: the frame, the two arm names and one
 * sentence.
 */
function armsFigure(recording: TwinRecording | null): string {
  const name = 'The worked example, turn by turn, with the change and as the control';
  if (!recording) {
    return `<figure class="sp-figure sp-figure-empty" aria-label="${name}">
      <div class="sp-arm-names">
        <p class="sp-arm-name" data-text="other">${ARM_NAMES.treated}</p>
        <p class="sp-arm-name" data-text="other">${ARM_NAMES.control}</p>
      </div>
      <p class="sp-figure-note" data-text="body">The recorded run is not in this build.</p>
    </figure>`;
  }
  const turns = recording.arms.treated.turns.length;
  const start = recording.start.map((m) => `<div class="sp-measure"><dt data-text="other">${esc(m.label)}</dt><dd><span class="sp-value" data-text="other">${esc(measureValue(m))}</span></dd></div>`).join('');
  const row = (arm: Arm) => `<div class="sp-arm-row" role="group" aria-label="${ARM_NAMES[arm]}">
        <p class="sp-arm-name" data-text="other">${ARM_NAMES[arm]}</p>
        <ol class="sp-turns">${recording.arms[arm].turns.map((_, i) => turnCell(recording, arm, i)).join('')}</ol>
      </div>`;
  const list = (arm: Arm) => `<ol class="sp-turns sp-arm-list" data-arm="${arm}" aria-label="${ARM_NAMES[arm]}">${recording.arms[arm].turns.map((_, i) => turnCell(recording, arm, i)).join('')}</ol>`;
  return `<figure class="sp-figure" aria-label="${name}" style="--sp-turns: ${turns}" data-turns="${turns}">
      <div class="sp-arms-wide">
        <div class="sp-start" role="group" aria-label="Start"><p class="sp-turn-name" data-text="other">Start, both arms</p><dl class="sp-measures">${start}</dl></div>
        ${row('treated')}
        ${row('control')}
      </div>
      <div class="sp-arms-narrow">
        <fieldset class="sp-arm-switch">
          <legend class="lp-sr">Arm</legend>
          <label class="sp-arm-key"><input type="radio" name="sp-arm" value="treated" checked><span data-text="other">${ARM_NAMES.treated}</span></label>
          <label class="sp-arm-key"><input type="radio" name="sp-arm" value="control"><span data-text="other">${ARM_NAMES.control}</span></label>
        </fieldset>
        ${list('treated')}
        ${list('control')}
      </div>
      <figcaption class="sp-figure-from" data-text="other">${esc(recording.subject.name)} and ${esc(recording.intervention.name)}, led by ${esc(recording.leader.name)}, seed ${recording.seed}, in ${esc(recording.scenario.name)}. Recorded from real runs on ${recording.recordedAt} with Paracosm ${esc(recording.version)}.</figcaption>
    </figure>`;
}

/** The demo's limits on a twin run, said in the last block (feature 6). */
function twinLimits(ctx: SitePageContext): string {
  return ctx.hostedDemo
    ? `In the hosted demo, a twin run on the host's keys is ${turnsWords(ctx.twinTurns)} and counts against the day's free runs for your address. With your own OpenAI or Anthropic key, entered in Settings, it does not.`
    : 'Runs on this server use its own API keys.';
}

/**
 * The digital twin API page (FEATURES.md of its design round): the first
 * screen's heading, lead and quiet line on which kind of twin this is, and
 * its row of ways on (features 1 and 2); then the call, the request and the
 * response over HTTP and the TypeScript example (feature 5); one run's two
 * arms, drawn from the recording of the worked example (feature 4); and
 * what a twin run tells you, with the demo's limits (feature 6). The texts are
 * written into the page, so they paint before any script; the page's script
 * (assets/digital-twin-page.js) adds the Copy keys and counts the presses.
 */
function digitalTwinMain(ctx: SitePageContext): string {
  const line = twinRunKeyLine(ctx);
  return `<section class="lp-sec sp-head" aria-labelledby="sp-title">
  <div class="lp-sec-col">
    <h1 class="sp-title" id="sp-title" data-text="heading">${esc(DIGITAL_TWIN_WORDS.h1)}</h1>
    <p class="lp-sec-lead" data-text="body">${esc(DIGITAL_TWIN_WORDS.lead)}</p>
    <p class="sp-kind" data-text="other">${esc(DIGITAL_TWIN_WORDS.kind)}</p>
    <div class="sp-ways">
      <a class="lp-key sp-run" href="${esc(TWIN_TAB_HREF)}" data-lp-demo="twin_page" aria-label="Run a digital twin, ${esc(line.charAt(0).toLowerCase() + line.slice(1))}"><span class="lp-key-label">Run a digital twin</span><span class="lp-key-line">${esc(line)}</span></a>
      <a class="lp-star sp-request" href="#the-call">API request</a>
      <div class="lp-install sp-install">
        <div class="lp-install-field" tabindex="-1">
          <code class="lp-install-line" tabindex="0" role="region" aria-label="Install command" translate="no">npm install paracosm</code>
          <button type="button" class="lp-copy" aria-label="Copy the install command" hidden>Copy</button>
        </div>
        <p class="lp-copy-status" role="status"></p>
      </div>
    </div>${twinClipFigure(ctx.twinClip ?? null)}
  </div>
</section>
<section class="lp-sec sp-call" aria-labelledby="the-call">
  <div class="lp-sec-col">
    <h2 class="lp-h2" id="the-call" tabindex="-1" data-text="heading">The call</h2>
    <h3 class="lp-h3 sp-call-head" data-text="heading">Over HTTP</h3>
    <div class="sp-text">
      <p data-text="body">Send it to a server you run with <code>npx paracosm dashboard</code>, at <code>http://localhost:3456</code>. A run takes 1 to 6 turns, ${TWIN_RUN_TURNS} unless you ask.</p>
    </div>
    <div class="sp-panes">
    ${codePane({ id: 'twin-request', caption: 'POST /api/quickstart/simulate-intervention', region: 'The request', copy: 'Copy the request', code: TWIN_REQUEST, language: 'json' })}
    ${codePane({ id: 'twin-response', caption: '200 response', region: 'The 200 response', copy: 'Copy the response', code: TWIN_RESPONSE, language: 'json' })}
    </div>
    <div class="sp-text">
      <p data-text="body"><code>artifact</code> is the run's whole <code>RunArtifact</code>, with the subject and the intervention recorded. <a href="${TWIN_ROUTE_DOCS}">Every field and status code</a></p>
    </div>
    <h3 class="lp-h3 sp-call-head" data-text="heading">In TypeScript, with the control arm</h3>
    <div class="sp-text">
      <p data-text="body">Install with <code>npm install paracosm</code>. It needs Node.js 22 or newer and an OpenAI or Anthropic API key.</p>
    </div>
    <div class="sp-panes sp-panes-one">
    ${codePane({ id: 'twin-typescript', caption: 'TypeScript', region: 'The TypeScript example', copy: 'Copy the TypeScript example', code: TWIN_TYPESCRIPT, language: 'typescript' })}
    </div>
  </div>
</section>
${band('sp-arms', 'One run, two arms', `<div class="sp-text">
      <p data-text="body">A twin run takes one subject and one change, which the API calls an intervention. Run it, then run the control arm: the same subject, the same leader and the same seed, with no change. The kernel is seeded, so both arms start alike.</p>
    </div>
    ${armsFigure(ctx.twinRecording)}
    <div class="sp-text">
      <p data-text="body">Over HTTP, the same request with no <code>intervention</code> runs the control arm. From TypeScript it is <code>twin.simulate()</code>. In the demo's tab, start the arm with the change, then press Run the subject with no change on its Result: both arms show in one chart for each figure.</p>
    </div>`)}
${band('sp-tells', 'What a twin run tells you', `<div class="sp-text">
      <p data-text="body">A twin run is a simulation. Its people are written by a language model from the profile you give, and no real person is asked anything. Use it before research, to find the objections and edge cases worth testing with real people.</p>
      <p data-text="body">The kernel and the seed are fixed, so both arms start alike. A language model writes each turn, so read a difference between the arms as a lead to check. A second pair of runs with another seed is a fair test of it.</p>
      <p data-text="body">${esc(twinLimits(ctx))}</p>
    </div>
    <p class="sp-next" data-text="body">Run one in <a href="${esc(TWIN_TAB_HREF)}" data-lp-demo="twin_page_closing">the demo's Digital twin tab</a>, or read more in <a href="/faq">the FAQ</a> and <a href="${TWIN_ROUTE_DOCS}">the HTTP API docs</a>. The source is on <a href="${REPO}">GitHub</a> and the package on <a href="${NPM}">npm</a>.</p>`)}`;
}

/** The pages whose keys, search and drawings the site pages' script runs (assets/site-pages.js). */
const SCRIPTED_PAGES: ReadonlySet<SitePage> = new Set<SitePage>(['about', 'faq', 'contact']);

/** The whole page at a site page's address. */
export function sitePageHtml(page: SitePage, ctx: SitePageContext): string {
  const words = WORDS[page];
  const url = `${SITE_ORIGIN}${SITE_PAGE_PATHS[page]}`;
  const title = esc(words.title);
  const description = esc(words.description);
  // The digital twin API page's picture is its clip's poster, where the build holds one.
  const image = page === 'digital-twin' && ctx.twinClip ? `${SITE_ORIGIN}${ctx.twinClip.poster}` : SOCIAL_IMAGE;
  const schema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': words.schemaType,
    name: words.title,
    // An article names its heading, its day and its picture, which a result may show.
    ...(page === 'digital-twin' && { headline: words.h1, inLanguage: 'en', image }),
    description: words.description,
    url,
    isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
    about: { '@id': `${SITE_ORIGIN}/#software` },
    publisher: { '@id': `${SITE_ORIGIN}/#publisher` },
    ...((page === 'privacy' || page === 'terms') && { dateModified: LEGAL_UPDATED[page] }),
    ...(page === 'digital-twin' && { dateModified: DIGITAL_TWIN_UPDATED }),
  }).replace(/</g, '\\u003c');
  const main = page === 'about' ? aboutMain(ctx)
    : page === 'faq' ? faqMain(ctx)
    : page === 'contact' ? contactMain()
    : page === 'privacy' ? privacyMain(ctx)
    : page === 'digital-twin' ? digitalTwinMain(ctx)
    : termsMain(ctx);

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
<meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${image}">
<meta name="theme-color" content="#0a0806">
${siteLookScript(page)}
${KEYS_SCRIPT}
<link rel="icon" href="/favicon.png" sizes="32x32">
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<script type="application/ld+json">${schema}</script>
${linkedFrameAssets(ctx.version)}
${page === 'about' && ctx.savedRun ? ABOUT_RUN_PRELOADS : ''}${page === 'digital-twin' ? `<script src="/brand/digital-twin-page.js?v=${encodeURIComponent(ctx.version)}" defer></script>\n` : ''}${SCRIPTED_PAGES.has(page) ? `<script src="/brand/site-pages.js?v=${encodeURIComponent(ctx.version)}" defer></script>\n` : ''}${page === 'faq' ? `<noscript><style>.sp-q-key { pointer-events: none; } .sp-q-sign { display: none; }</style></noscript>\n` : ''}</head>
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

/**
 * Marks the root while the page is read (`data-keys`), and takes the mark off
 * at DOMContentLoaded, once every deferred script has run. A key that needs a
 * script is written hidden, and the styles let it stand in its place under the
 * mark: it is there from the first frame, nothing moves when its script shows
 * it, and one whose script did not run is hidden again. The landing page
 * (src/dashboard/landing.html) and the API docs (scripts/docs-home-head.mjs)
 * carry the same line.
 */
export const KEYS_SCRIPT = "<script>(function(r){r.dataset.keys='';document.addEventListener('DOMContentLoaded',function(){r.removeAttribute('data-keys')})})(document.documentElement)</script>";

/**
 * What About's figure is drawn with (assets/site-pages.js): the home page's
 * module and the saved run, asked for with the page, so the fields fill at
 * the first paint or close to it.
 */
const ABOUT_RUN_PRELOADS = `<link rel="modulepreload" href="/assets/landing-run.js">
<link rel="preload" href="/landing-replay.json" as="fetch" crossorigin>
`;

/** Mounts the header and the foot (assets/site-header.js) of a page the server writes. */
const mount = "const bar = document.querySelector('.sh-bar'); if (bar) mountSiteHeader(bar); const foot = document.querySelector('footer.ft'); if (foot) mountSiteFoot(foot);";

function linkedFrameAssets(version: string): string {
  const v = encodeURIComponent(version);
  // The first drawing waits until the page is read, so a move here from another page shows no empty one between them.
  return `<link rel="expect" href="#main-content" blocking="render">
<link rel="preload" href="/brand/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/brand/fonts/jetbrains-mono-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link href="/brand/fonts/fonts.css" rel="stylesheet">
<link rel="stylesheet" href="/brand/landing.css?v=${v}">
<link rel="stylesheet" href="/brand/site-header.css?v=${v}">
<script type="module">
  import { mountSiteFoot, mountSiteHeader } from '/brand/site-header.js?v=${v}';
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

/**
 * The glider's four shapes as Conway's B3/S23 steps it, one tile down and one
 * right every four steps, each tile at its place from the step's corner and
 * its strength: 4 born in the step on screen, 3 living on, then 2 and 1 for
 * the tiles it left one and two steps before (DECISIONS.md of
 * docs/design/small-pages-2026-12-14, "How the glider is drawn").
 */
const GLIDER: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  [[-1, 1, 1], [0, 0, 2], [0, 2, 3], [1, 0, 4], [1, 1, 2], [1, 2, 3], [2, 1, 3], [2, 2, 4]],
  [[0, 0, 1], [0, 1, 4], [0, 2, 2], [1, 0, 2], [1, 1, 1], [1, 2, 3], [1, 3, 4], [2, 1, 3], [2, 2, 3]],
  [[0, 1, 2], [0, 2, 4], [1, 0, 1], [1, 2, 2], [1, 3, 3], [2, 1, 3], [2, 2, 3], [2, 3, 4]],
  [[0, 1, 1], [0, 2, 2], [1, 1, 4], [1, 2, 1], [1, 3, 3], [2, 1, 2], [2, 2, 3], [2, 3, 3], [3, 2, 4]],
];

/**
 * The missing page's and the unsubscribe page's field: a glider crossing it,
 * drawn by the page's own style so the unsubscribe page, whose link carries a
 * token, loads nothing beyond itself. A checkbox in its corner pauses it, by
 * the style alone. Under reduced motion it stands still on a shorter field,
 * with no checkbox.
 */
function gliderHtml(): string {
  const phases = GLIDER.map(cells => `<div class="sp-glider-phase">${cells.map(([x, y, strength]) => `<i style="--x:${x};--y:${y}" data-s="${strength}"></i>`).join('')}</div>`).join('');
  return `<div class="sp-glider-box">
<label class="sp-glider-key"><input type="checkbox" aria-label="Pause the moving tiles"><span data-text="other">Pause</span></label>
<div class="sp-glider" aria-hidden="true"><div class="sp-glider-move">${phases}</div></div>
</div>`;
}

function standalonePage(page: 'not-found' | 'unsubscribe', title: string, body: string, version: string, head = '', glider = false): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
${head}<meta name="theme-color" content="#0a0806">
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
${glider ? gliderHtml() : ''}
</div>
</section>
</main>
${siteFooterHtml(page)}
</body>
</html>`;
}

/** The shared frame and home action for a missing HTML document. */
export function missingPageHtml(version: string): string {
  return standalonePage('not-found', 'This page is not here', `<p data-text="body">Check the address or start again from the home page.</p>
<div class="sp-keys">
<a class="sp-action" data-read-exception="primary" href="/">Go to the home page</a>
<a class="sp-action sp-action-quiet" href="/sim?tab=sim"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M7 4.5v15l12-7.5z"/></svg>Watch a run</a>
</div>`, version, '', true);
}

/**
 * The shared frame for a home page Run key (/sim/scenario/<id>) that picks
 * nothing: the scenario is still loading after a restart, and the page asks
 * again by itself after `retrySeconds`, or its id is too long to hold as a
 * pick. `text` is plain words.
 */
export function scenarioPickPageHtml(title: string, text: string, version: string, retrySeconds?: number): string {
  const head = retrySeconds ? `<meta http-equiv="refresh" content="${retrySeconds}">\n` : '';
  return standalonePage('not-found', title, `<div class="sp-actions">
<p data-text="body">${esc(text)}</p>
<a class="sp-action" data-read-exception="primary" href="/sim?tab=quickstart">Open the Run tab</a>
</div>`, version, head);
}

/** The self-contained frame around a state of the native unsubscribe form. */
export function unsubscribePageHtml(title: string, body: string): string {
  return standalonePage('unsubscribe', title, body, '', '', true);
}
