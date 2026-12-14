/**
 * Docs heads: TypeDoc titles every page "<name> | paracosm - v<version>",
 * describes every page as "Documentation for paracosm", writes no canonical
 * link and no share tags, and has no option for any of them. After `typedoc`,
 * this gives the docs pages the sitemap lists, and the README page, a title
 * and a description of their own, a canonical link and share tags. On the
 * docs home (docs/api/modules.html, where /docs redirects) it puts a heading
 * and a lead a visitor sees in place of TypeDoc's page title, which the docs
 * theme hides, with a search field under them and, beside them, the install
 * line and the README's Quickstart example, each with a Copy key
 * (docs/design/small-pages-2026-12-14/DECISIONS.md). The example is read from
 * README.md when the docs are built, so the two never drift. The README page (docs/api/index.html) shares the docs home's
 * words, so its canonical link names the docs home.
 *
 * The step fails when a configured page is missing or its markup changes.
 * The served-page test checks metadata for each URL listed in the sitemap.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DOCS_ORIGIN = 'https://paracosm.agentos.sh/docs';

/** The address of the docs home, the page /docs redirects to and the sitemap lists. */
export const DOCS_HOME_URL = `${DOCS_ORIGIN}/modules.html`;
/** The picture every page of the site shares with a link. */
export const SOCIAL_IMAGE = 'https://paracosm.agentos.sh/brand/social/paracosm-social-1200x630.png';
/** The `<title>` that replaces TypeDoc's "paracosm - v<version>" on the docs home pages. */
export const DOCS_HOME_TITLE = 'Paracosm API reference: digital twin and what-if simulation SDK';
/** The description meta tag that replaces TypeDoc's "Documentation for paracosm" on the docs home pages. */
export const DOCS_HOME_DESCRIPTION =
  'TypeScript reference for Paracosm, the open-source digital twin API: DigitalTwin, WorldModel, fork, replay and the RunArtifact schema.';
/** The docs home's h1. */
export const DOCS_HOME_HEADING = 'Digital twins you can fork, replay and run from your code.';
/** The docs home's lead, as markup. */
export const DOCS_HOME_LEAD =
  'Paracosm runs a digital twin of a person, a team or a world through a what-if, with and without the change, from the same seed. ' +
  'Install it with <code>npm install paracosm</code>, run the twin with <code>twin.intervene()</code> and its control arm with <code>twin.simulate()</code>, ' +
  'then fork a run saved with snapshots at a past turn with <code>forkFromArtifact()</code> and check it with <code>replay()</code>. ' +
  '<code>paracosm dashboard</code> serves the same engine over HTTP.';

/**
 * The README's Quickstart example: the first TypeScript block under its
 * "## Quickstart" heading, which runs as it stands with an OpenAI or
 * Anthropic API key. A README without one stops the docs build.
 */
export function quickstartExample(readme) {
  const at = readme.indexOf('\n## Quickstart');
  const block = at === -1 ? null : readme.slice(at).match(/```typescript\n([\s\S]*?)```/);
  if (!block) throw new Error('README.md: no TypeScript example under "## Quickstart" for the docs home');
  return block[1].replace(/\s+$/, '');
}

/** The example the docs home shows, read from the README beside this script. */
export const DOCS_HOME_EXAMPLE = quickstartExample(readFileSync(new URL('../README.md', import.meta.url), 'utf8'));

const REFERENCE = 'Paracosm API reference';

/** The pages under docs/api this step writes, each with its words and its canonical address. */
export const DOCS_PAGES = {
  'index.html': { title: DOCS_HOME_TITLE, description: DOCS_HOME_DESCRIPTION, canonical: DOCS_HOME_URL },
  'modules.html': {
    title: DOCS_HOME_TITLE,
    description: DOCS_HOME_DESCRIPTION,
    canonical: DOCS_HOME_URL,
    heading: DOCS_HOME_HEADING,
    lead: DOCS_HOME_LEAD,
  },
  'modules/paracosm.html': {
    title: `paracosm: run, runMany and WorldModel | ${REFERENCE}`,
    description:
      'The root export of the Paracosm digital twin API: run(), runMany(), compileScenario() and the WorldModel class, ' +
      'with simulate(), intervene(), batch(), forkFromArtifact() and replay(), and the public types.',
  },
  'modules/paracosm_core.html': {
    title: `paracosm/core: SimulationKernel and SeededRng | ${REFERENCE}`,
    description:
      "Paracosm's lowest layer: the deterministic SimulationKernel, SeededRng, generateInitialPopulation() and the types of the state a kernel holds.",
  },
  'modules/paracosm_compiler.html': {
    title: `paracosm/compiler: compileScenario | ${REFERENCE}`,
    description:
      'compileScenario() turns a scenario JSON draft into a runnable ScenarioPackage and writes its runtime hooks with LLM calls. ' +
      'A prompt, a brief or a URL can ground the draft first.',
  },
  'modules/paracosm_schema.html': {
    title: `paracosm/schema: RunArtifact and stream event schemas | ${REFERENCE}`,
    description:
      "Zod schemas and TypeScript types for Paracosm's RunArtifact and stream events. Validate a stored run with RunArtifactSchema.parse(), or import the types alone.",
  },
  'modules/paracosm_digital-twin.html': {
    title: `paracosm/digital-twin: DigitalTwin, subjects and interventions | ${REFERENCE}`,
    description:
      'DigitalTwin with SubjectConfig and InterventionConfig: run a person, a team or a system through a change with intervene(), ' +
      'and its control arm on the same seed with simulate().',
  },
  'modules/paracosm_swarm.html': {
    title: `paracosm/swarm: read a run's agent swarm | ${REFERENCE}`,
    description:
      "Functions that read the agent swarm in a Paracosm RunArtifact: getSwarm(), swarmByDepartment(), swarmFamilyTree(), moodHistogram() and departmentHeadcount(). Each reads the artifact alone.",
  },
};

const TITLE = /<title>[^<]*<\/title>/;
const GENERATED_HEAD = /<!-- paracosm:docs-head -->[\s\S]*?<!-- \/paracosm:docs-head -->/;
const HOME_HEADER = /<header class="pdh-home">[\s\S]*?<\/header>/;
const DESCRIPTION = /<meta name="description" content="[^"]*"\s*\/?>/;
// TypeDoc's page title (partials/header.tsx): the breadcrumb, then the h1, closing the block.
const PAGE_TITLE_HEADING = /(<div class="tsd-page-title">[\s\S]*?)<h1\b[^>]*>[^<]*<\/h1>(<\/div>)/;

/** Escapes a value for an HTML attribute. */
function attribute(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Escapes text for HTML. */
function text(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * The docs home's header: the heading, its lead and a search field that
 * opens the reference's search (assets/site-pages.js shows it and runs it),
 * then the install line and the README's example, each with a Copy key the
 * same script shows, and one line that says where the example comes from.
 */
function homeHeader(words) {
  const glass = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>';
  const arrow = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';
  const copy = (from, name) => `<button type="button" class="pdh-copy" data-copy-from="${from}" data-status="pdh-copy-status" aria-label="${name}" hidden>Copy</button>`;
  return '<header class="pdh-home">' +
    '<div class="pdh-home-words">' +
    `<h1 class="pdh-home-title">${text(words.heading)}</h1>` +
    `<p class="pdh-home-lead">${words.lead}</p>` +
    `<form class="pdh-home-search" role="search" hidden>${glass}<input type="search" name="q" aria-label="Search the API" placeholder="Search the API" autocomplete="off" spellcheck="false"><button type="submit" class="pdh-home-go" aria-label="Search the docs">${arrow}</button></form>` +
    '</div>' +
    '<figure class="pdh-code" aria-label="Install Paracosm and run a what-if">' +
    `<div class="pdh-code-install"><code id="pdh-install" translate="no">npm install paracosm</code>${copy('pdh-install', 'Copy the install command')}</div>` +
    `<div class="pdh-code-example"><div class="pdh-code-head"><span class="pdh-code-name">Quickstart</span>${copy('pdh-example', 'Copy the example')}</div><pre class="pdh-code-body" tabindex="0"><code id="pdh-example" translate="no">${text(DOCS_HOME_EXAMPLE)}</code></pre></div>` +
    '<figcaption class="pdh-code-from">The Quickstart from the README. It needs Node.js 22 or newer and an OpenAI or Anthropic API key.</figcaption>' +
    '<p class="pdh-copy-status" id="pdh-copy-status" role="status"></p>' +
    '</figure>' +
    '</header>';
}

/** The page's markup with its words, canonical link and share tags in place of TypeDoc's. */
export function rewriteDocsPage(html, page) {
  const words = DOCS_PAGES[page];
  if (!TITLE.test(html)) throw new Error(`${page}: no <title> to rewrite`);
  if (!DESCRIPTION.test(html)) throw new Error(`${page}: no description meta tag to rewrite`);
  if (!words) throw new Error(`${page}: no words for this page in scripts/docs-home-head.mjs`);
  const canonical = words.canonical ?? `${DOCS_ORIGIN}/${page}`;
  const title = attribute(words.title);
  const description = attribute(words.description);
  const head = [
    '<!-- paracosm:docs-head -->',
    `<meta name="description" content="${description}"/>`,
    `<link rel="canonical" href="${canonical}"/>`,
    `<meta property="og:title" content="${title}"/>`,
    `<meta property="og:description" content="${description}"/>`,
    '<meta property="og:type" content="website"/>',
    `<meta property="og:url" content="${canonical}"/>`,
    '<meta property="og:site_name" content="Paracosm by AgentOS"/>',
    `<meta property="og:image" content="${SOCIAL_IMAGE}"/>`,
    '<meta name="twitter:card" content="summary_large_image"/>',
    `<meta name="twitter:title" content="${title}"/>`,
    `<meta name="twitter:description" content="${description}"/>`,
    `<meta name="twitter:image" content="${SOCIAL_IMAGE}"/>`,
    '<!-- /paracosm:docs-head -->',
  ].join('');
  const headToReplace = GENERATED_HEAD.test(html) ? GENERATED_HEAD : DESCRIPTION;
  let out = html.replace(TITLE, `<title>${text(words.title)}</title>`).replace(headToReplace, head);
  if (words.heading) {
    const header = homeHeader(words);
    if (HOME_HEADER.test(out)) {
      out = out.replace(HOME_HEADER, header);
    } else {
      if (!PAGE_TITLE_HEADING.test(out)) throw new Error(`${page}: no page title h1 to replace`);
      // Keep the breadcrumb in TypeDoc's block and show one h1 in the new header.
      out = out.replace(PAGE_TITLE_HEADING, (_whole, opening, closing) => (
        `${opening}${closing}\n${header}`
      ));
    }
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const pages = Object.keys(DOCS_PAGES).map(page => {
    const file = join(root, 'docs', 'api', page);
    return { file, html: rewriteDocsPage(readFileSync(file, 'utf8'), page) };
  });
  for (const { file, html } of pages) writeFileSync(file, html);
}
