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
 * (docs/design/small-pages-2026-12-14/DECISIONS.md). A guide from docs/ that
 * typedoc.json lists under projectDocuments gets the site's text sizes, and
 * its tables a box to scroll in. The example is read from
 * README.md when the docs are built, so the two never drift. The README page (docs/api/index.html) shares the docs home's
 * words, so its canonical link names the docs home.
 *
 * Every page of the reference, those the sitemap leaves out too, then opens
 * whole (openDocsPage). TypeDoc hides a page's body until its own script has
 * run and built the side tree, so a visitor sees an empty window first, and
 * whatever measures the page meanwhile measures nothing. This step takes the
 * hiding out, writes the side tree into the page, asks for the two fonts
 * with the page and lets the keys a script works stand from the first frame.
 *
 * The step fails when a configured page is missing or its markup changes.
 * The served-page test checks metadata for each URL listed in the sitemap.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';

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
  'modules/paracosm_conversation-twin.html': {
    title: `paracosm/conversation-twin: a simulated person who talks with your agent | ${REFERENCE}`,
    description:
      'runConversation(), runPairedConversations() and createConversationTwin(): a simulated person holds dated sessions with your agent. ' +
      'With the profile sampler, the item banks and their scoring.',
  },
  'modules/paracosm_swarm.html': {
    title: `paracosm/swarm: read a run's agent swarm | ${REFERENCE}`,
    description:
      "Functions that read the agent swarm in a Paracosm RunArtifact: getSwarm(), swarmByDepartment(), swarmFamilyTree(), moodHistogram() and departmentHeadcount(). Each reads the artifact alone.",
  },
  'documents/Conversation_twins.html': {
    title: 'Conversation twins: simulated people who talk with your agent | Paracosm',
    description:
      'A guide to paracosm/conversation-twin: a simulated person who talks with your agent over dated sessions, keeps a diary and answers a sourced questionnaire. ' +
      'It has a quick start that runs offline.',
  },
};

const TITLE = /<title>[^<]*<\/title>/;
const GENERATED_HEAD = /<!-- paracosm:docs-head -->[\s\S]*?<!-- \/paracosm:docs-head -->/;
const GENERATED_TWIN = /<!-- paracosm:docs-twin -->[\s\S]*?<!-- \/paracosm:docs-twin -->/;
const HOME_HEADER = /<header class="pdh-home">[\s\S]*?<\/header>/;
const DESCRIPTION = /<meta name="description" content="[^"]*"\s*\/?>/;
// The panel TypeDoc puts a Markdown document in (templates/document.tsx), and a table inside it.
const GUIDE_PANEL = /<div class="tsd-panel tsd-typography( pdh-guide)?">/;
const GUIDE_TABLE = /(?<!<div class="pdh-table" tabindex="0">)<table>[\s\S]*?<\/table>/g;
// TypeDoc's page title (partials/header.tsx): the breadcrumb, then the h1, closing the block.
const PAGE_TITLE_HEADING = /(<div class="tsd-page-title">[\s\S]*?)<h1\b[^>]*>[^<]*<\/h1>(<\/div>)/;

/** Reciprocal links back to AgentOS Docs shown on the Paracosm docs home. */
export const AGENTOS_DOCS_LINKS = Object.freeze([
  Object.freeze({ label: 'AgentOS Paracosm Guide', href: 'https://docs.agentos.sh/features/paracosm' }),
  Object.freeze({ label: 'Digital Twin API Guide', href: 'https://docs.agentos.sh/features/paracosm-digital-twin' }),
  Object.freeze({ label: 'TypeScript SDK Reference', href: 'https://docs.agentos.sh/paracosm/paracosm' }),
  Object.freeze({ label: 'AgentOS Docs Home', href: 'https://docs.agentos.sh/' }),
]);

const TWIN_TS_HTTP_SAMPLE = `import { DigitalTwin } from 'paracosm/digital-twin';

// TypeScript SDK: pass provider credentials to compilation and each simulation arm
const apiKey = process.env.OPENAI_API_KEY ?? 'YOUR_API_KEY';
const twin = await DigitalTwin.fromJson(scenarioJson, { apiKey });
const treated = await twin.intervene({ subject, intervention, actor, maxTurns: 2, seed: 11, apiKey });
const control = await twin.simulate({ subject, actor, maxTurns: 2, seed: 11, apiKey });

// HTTP & Platform API (/api/quickstart/simulate-intervention and /api/v1/runs/*)
const runRes = await fetch('http://localhost:3456/api/quickstart/simulate-intervention', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ apiKey: 'YOUR_API_KEY', scenarioId: 'product-first-week', subject, intervention }),
});
const { artifact } = await runRes.json();

// In platform_api mode (ADMIN_WRITE=true), X-Admin-Token must match the server's ADMIN_TOKEN.
const historyRes = await fetch('http://localhost:3456/api/v1/runs?group=run&limit=10', {
  headers: { 'X-Admin-Token': 'YOUR_ADMIN_TOKEN' },
});`;

const TWIN_WIRE_PAYLOAD_SAMPLE = `// Input JSON (subject + counterfactual intervention)
{
  "subject": {
    "id": "persona-dana",
    "name": "Dana Okafor",
    "profile": { "age": 31, "job": "shift nurse", "device": "phone" },
    "signals": [{ "label": "sessions a week", "value": 4 }]
  },
  "intervention": {
    "id": "three-step-setup",
    "name": "Three-step setup",
    "description": "First use asks three questions in place of twelve and offers a worked example.",
    "duration": { "value": 7, "unit": "days" },
    "adherenceProfile": { "expected": 0.9 }
  },
  "scenarioId": "product-first-week",
  "options": { "maxTurns": 2, "seed": 11, "costPreset": "economy" }
}

// Output RunArtifact JSON (schema-valid metadata, subject, intervention, metrics, and cost)
{
  "metadata": {
    "runId": "product-first-week-1777185685084",
    "scenario": { "id": "product-first-week", "name": "Product First Week" },
    "mode": "turn-loop",
    "seed": 11,
    "startedAt": "2026-12-27T18:00:00.000Z"
  },
  "subject": { "id": "persona-dana", "name": "Dana Okafor" },
  "intervention": {
    "id": "three-step-setup",
    "name": "Three-step setup",
    "description": "First use asks three questions in place of twelve and offers a worked example."
  },
  "finalState": { "metrics": { "population": 1, "morale": 0.88 } },
  "cost": { "totalUSD": 0.042, "llmCalls": 10 }
}`;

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
  const agentosLinks = AGENTOS_DOCS_LINKS.map(
    link => `<a href="${attribute(link.href)}">${text(link.label)}</a>`,
  ).join('');
  return '<header class="pdh-home">' +
    '<div class="pdh-home-words">' +
    `<h1 class="pdh-home-title">${text(words.heading)}</h1>` +
    `<p class="pdh-home-lead">${words.lead}</p>` +
    `<form class="pdh-home-search" role="search" hidden>${glass}<input type="search" name="q" aria-label="Search the API" placeholder="Search the API" autocomplete="off" spellcheck="false"><button type="submit" class="pdh-home-go" aria-label="Search the docs">${arrow}</button></form>` +
    `<nav class="pdh-agentos-nav" aria-label="AgentOS documentation">${agentosLinks}</nav>` +
    '</div>' +
    '<figure class="pdh-code" aria-label="Install Paracosm and run a what-if">' +
    `<div class="pdh-code-install"><code id="pdh-install" translate="no">npm install paracosm</code>${copy('pdh-install', 'Copy the install command')}</div>` +
    `<div class="pdh-code-example"><div class="pdh-code-head"><span class="pdh-code-name">Quickstart</span>${copy('pdh-example', 'Copy the example')}</div><pre class="pdh-code-body" tabindex="0"><code id="pdh-example" translate="no">${text(DOCS_HOME_EXAMPLE)}</code></pre></div>` +
    '<figcaption class="pdh-code-from">The Quickstart from the README. It needs Node.js 22 or newer and an OpenAI or Anthropic API key.</figcaption>' +
    '<p class="pdh-copy-status" id="pdh-copy-status" role="status"></p>' +
    '</figure>' +
    '</header>';
}

/** Dedicated Digital Twin API section on the docs home (#digital-twin-api). */
function homeDigitalTwinSection() {
  const copy = (from, statusId, name) => `<button type="button" class="pdh-copy" data-copy-from="${from}" data-status="${statusId}" aria-label="${name}" hidden>Copy</button>`;
  return '<!-- paracosm:docs-twin -->' +
    '<section class="pdh-twin" id="digital-twin-api" aria-labelledby="pdh-twin-heading">' +
    '<div class="pdh-twin-header">' +
    '<h2 class="pdh-twin-title" id="pdh-twin-heading">Digital Twin API</h2>' +
    '<p class="pdh-twin-lead">' +
    'Model a person, team, product rollout or organization under a counterfactual change with <code>paracosm/digital-twin</code> alongside <code>@framers/agentos</code>. ' +
    'Read the full <a href="https://docs.agentos.sh/features/paracosm-digital-twin">Digital Twin API Guide</a>, ' +
    'browse the <a href="https://docs.agentos.sh/paracosm/paracosm">TypeScript SDK Reference</a> and ' +
    '<a href="https://docs.agentos.sh/features/paracosm">AgentOS Paracosm Guide</a> on ' +
    '<a href="https://docs.agentos.sh/">AgentOS Docs</a>, or try a live two-arm run on the <a href="/digital-twin">Digital twin API page</a>.' +
    '</p>' +
    '<div class="pdh-twin-install">' +
    '<code id="pdh-twin-install-cmd" translate="no">npm i paracosm @framers/agentos</code>' +
    copy('pdh-twin-install-cmd', 'pdh-twin-copy-status', 'Copy the Digital Twin install command') +
    '</div>' +
    '<p class="pdh-copy-status" id="pdh-twin-copy-status" role="status"></p>' +
    '</div>' +
    '<div class="pdh-twin-grid">' +
    '<div class="pdh-twin-card">' +
    '<div class="pdh-twin-card-head">TypeScript SDK &amp; HTTP (/api/v1/*)</div>' +
    `<pre class="pdh-twin-pre" tabindex="0"><code translate="no">${text(TWIN_TS_HTTP_SAMPLE)}</code></pre>` +
    '</div>' +
    '<div class="pdh-twin-card">' +
    '<div class="pdh-twin-card-head">Input JSON -&gt; Output RunArtifact JSON</div>' +
    `<pre class="pdh-twin-pre" tabindex="0"><code translate="no">${text(TWIN_WIRE_PAYLOAD_SAMPLE)}</code></pre>` +
    '</div>' +
    '</div>' +
    '</section>' +
    '<!-- /paracosm:docs-twin -->';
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
  if (page.startsWith('documents/')) {
    if (!GUIDE_PANEL.test(out)) throw new Error(`${page}: no document panel to set as a guide`);
    // A guide reads at the site's text sizes, and a table wider than the page scrolls in its own box.
    out = out.replace(GUIDE_PANEL, '<div class="tsd-panel tsd-typography pdh-guide">')
      .replace(GUIDE_TABLE, (table) => `<div class="pdh-table" tabindex="0">${table}</div>`);
  }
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
    const twin = homeDigitalTwinSection();
    if (GENERATED_TWIN.test(out)) {
      out = out.replace(GENERATED_TWIN, twin);
    } else if (/<\/div>\s*<div class="col-sidebar"(?=[\s>])/.test(out)) {
      out = out.replace(/<\/div>(\s*<div class="col-sidebar"(?=[\s>]))/, `\n${twin}</div>$1`);
    } else if (/<\/div><\/div><\/body>/.test(out)) {
      out = out.replace(/<\/div>(<\/div><\/body>)/, `\n${twin}</div>$1`);
    }
  }
  return out;
}

/** What TypeDoc's own script (static/main.js) names each kind of the side tree's icons, by its number. */
const KIND_NAMES = Object.freeze({
  1: 'Project', 2: 'Module', 4: 'Namespace', 8: 'Enumeration', 16: 'Enumeration Member', 32: 'Variable', 64: 'Function',
  128: 'Class', 256: 'Interface', 512: 'Constructor', 1024: 'Property', 2048: 'Method', 4096: 'Call Signature',
  8192: 'Index Signature', 16384: 'Constructor Signature', 32768: 'Parameter', 65536: 'Type Literal', 131072: 'Type Parameter',
  262144: 'Accessor', 524288: 'Get Signature', 1048576: 'Set Signature', 2097152: 'Type Alias', 4194304: 'Reference', 8388608: 'Document',
});

/**
 * The side tree TypeDoc writes to assets/navigation.js: a base64 string of
 * deflated JSON, a list of `{ text, path, kind, class, icon, children }`.
 */
export function docsTree(script) {
  const packed = script.match(/window\.navigationData\s*=\s*"([^"]+)"/)?.[1];
  if (!packed) throw new Error('assets/navigation.js: no navigation data for the side tree');
  return JSON.parse(inflateSync(Buffer.from(packed, 'base64')).toString('utf8'));
}

/** A name with the places it may break at, where TypeDoc's script puts them. */
function breakable(name) {
  return name.split(/(?<=[^A-Z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])|(?<=[_-])(?=[^_-])/).map(text).join('<wbr/>');
}

/**
 * The side tree as markup, for the page at `page` whose own `base` leads to
 * docs/api: the elements and classes TypeDoc's script builds, each branch's
 * link beside its toggle, not inside it, so no link stands inside another
 * control. The branches that lead to the page are open and its link is marked.
 */
export function docsTreeHtml(nodes, page, base) {
  const root = base === './' ? '' : base;
  const holds = node => node.path === page || (node.children ?? []).some(holds);
  const icon = id => `<use href="${attribute(`${root}assets/icons.svg#icon-${id}`)}"></use>`;
  const label = (node, extra) => {
    const kind = node.path ? KIND_NAMES[node.kind] : 'Folder';
    const glyph = kind ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" class="tsd-kind-icon" aria-label="${kind}">${icon(node.path ? node.icon || node.kind : 'folder')}</svg>` : '';
    const words = `${glyph}<span>${breakable(node.text)}</span>`;
    if (!node.path) return `<span>${words}</span>`;
    const here = node.path === page;
    const classes = [extra, here ? 'current' : ''].filter(Boolean).join(' ');
    return `<a href="${attribute(root + node.path)}"${classes ? ` class="${attribute(classes)}"` : ''}${here ? ' aria-current="page"' : ''}>${words}</a>`;
  };
  const row = (node, above) => {
    if (!node.children) return `<li>${label(node, node.class)}</li>`;
    const key = [...above, node.text];
    const chevron = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none">${icon('chevronDown')}</svg>`;
    const branch = (inside, name) => `<details class="${attribute(node.class ? `${node.class} tsd-accordion` : 'tsd-accordion')}"${holds(node) ? ' open' : ''}>` +
      `<summary class="tsd-accordion-summary" data-key="${attribute(key.join('$'))}"${name}>${chevron}${inside}</summary>` +
      `<div class="tsd-accordion-details"><ul class="tsd-nested-navigation">${node.children.map(child => row(child, key)).join('')}</ul></div></details>`;
    if (!node.path) return `<li>${branch(label(node, ''), '')}</li>`;
    return `<li class="tsd-fixed-accordion-row">${branch('', ` aria-label="${attribute(`Toggle ${node.text}`)}"`)}${label(node, 'tsd-extracted-summary-link')}</li>`;
  };
  return nodes.map(node => row(node, [])).join('');
}

/** The two files every page's words are set in (assets/fonts/), asked for with the page. */
const FONT_PRELOADS = ['inter-latin-wght-normal', 'jetbrains-mono-latin-wght-normal']
  .map(name => `<link rel="preload" href="/brand/fonts/${name}.woff2" as="font" type="font/woff2" crossorigin>`)
  .join('');

/** KEYS_SCRIPT of src/server/site-pages.ts: the keys a script works stand in their places while the page is read. */
const KEYS_SCRIPT = "<script>(function(r){r.dataset.keys='';document.addEventListener('DOMContentLoaded',function(){r.removeAttribute('data-keys')})})(document.documentElement)</script>";

/**
 * Run where the side tree ends, before the page is drawn: each section and
 * branch takes the state this browser kept for it, which TypeDoc's script
 * would apply later. The branches that lead to the page stay open and are
 * kept open, as TypeDoc keeps them, and the tree scrolls to the page's link
 * where the window does not reach it.
 */
const KEPT_STATE_SCRIPT = '<script>(function(d){' +
  "var name=function(s){return 'tsd-accordion-'+(s.dataset.key||s.textContent.trim().replace(/\\s+/g,'-').toLowerCase())};" +
  "d.querySelectorAll('details.tsd-accordion').forEach(function(e){var s=e.querySelector('summary'),v=null;if(!s)return;try{v=localStorage.getItem(name(s))}catch(x){}if(v)e.open=v==='true'});" +
  "var m=d.querySelector('.site-menu'),c=m&&m.querySelector('.tsd-small-nested-navigation .current');if(!c)return;" +
  "var open=function(e){e.open=true;var s=e.querySelector('summary');if(s)try{localStorage.setItem(name(s),'true')}catch(x){}};" +
  "if(c.previousElementSibling&&c.previousElementSibling.tagName==='DETAILS')open(c.previousElementSibling);" +
  "for(var n=c.parentElement;n&&n!==m;n=n.parentElement)if(n.tagName==='DETAILS')open(n);" +
  "var b=c.getBoundingClientRect();if(b.bottom<0||b.top>=window.innerHeight)m.scrollTop=b.top-d.documentElement.clientHeight/4" +
  '})(document)</script>';

const OPEN_MARK = '<!-- paracosm:docs-open -->';
const CHARSET = /<meta charset="utf-8"\s*\/?>/i;
/** TypeDoc's inline script (layouts/default.tsx): the body hidden, and shown again by its own script or after half a second. */
const HIDDEN_BODY = /document\.body\.style\.display\s*=\s*"none";\s*setTimeout\(\(\) => window\.app\s*\?\s*app\.showPage\(\)\s*:\s*document\.body\.style\.removeProperty\("display"\),\s*500\);?/;
const TREE_SCRIPT = /<script async src="[^"]*assets\/navigation\.js" id="tsd-nav-script"><\/script>/;
const TREE_LIST = /<ul class="tsd-small-nested-navigation" id="tsd-nav-container">\s*<li>[^<]*<\/li>\s*<\/ul>/;

/**
 * A page of the reference that shows whole in its first frame: its body never
 * hidden, the fonts asked for with it, the keys its scripts work in their
 * places and the side tree in the page. The list drops the id TypeDoc's
 * script looks for, so the tree is not built a second time, and the page asks
 * for no navigation script. The docs home shows no side tree, so its list is
 * left empty.
 */
export function openDocsPage(html, page, tree) {
  if (html.includes(OPEN_MARK)) return html;
  for (const [part, what] of [[CHARSET, 'charset'], [HIDDEN_BODY, 'script that hides the body'], [TREE_SCRIPT, 'navigation script'], [TREE_LIST, 'side tree list']]) {
    if (!part.test(html)) throw new Error(`${page}: no ${what} where TypeDoc writes it`);
  }
  const given = html.match(/<html\b[^>]*\sdata-base="([^"]*)"/)?.[1] ?? './';
  const base = given.endsWith('/') ? given : `${given}/`;
  const list = page === 'modules.html' ? '' : docsTreeHtml(tree, page, base);
  return html
    .replace(CHARSET, whole => `${whole}${OPEN_MARK}${FONT_PRELOADS}${KEYS_SCRIPT}`)
    .replace(HIDDEN_BODY, '')
    .replace(TREE_SCRIPT, '')
    .replace(TREE_LIST, () => `<ul class="tsd-small-nested-navigation">${list}</ul>${KEPT_STATE_SCRIPT}`);
}

/** Every page of the built reference, as its path under docs/api. media/ holds files the guides link, not pages TypeDoc wrote. */
function builtPages(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.html'))
    .map(entry => relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .filter(page => !page.startsWith('media/'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'docs', 'api');
  const tree = docsTree(readFileSync(join(folder, 'assets', 'navigation.js'), 'utf8'));
  // The pages with words of their own are read whether TypeDoc wrote them or not, so a missing one stops the build.
  const pages = [...new Set([...Object.keys(DOCS_PAGES), ...builtPages(folder)])].map(page => {
    const file = join(folder, page);
    const written = readFileSync(file, 'utf8');
    return { file, html: openDocsPage(page in DOCS_PAGES ? rewriteDocsPage(written, page) : written, page, tree) };
  });
  for (const { file, html } of pages) writeFileSync(file, html);
}
