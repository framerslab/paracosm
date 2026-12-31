/**
 * The one header of every page Paracosm serves: the landing page at /, the
 * About, FAQ and Contact pages at /about, /faq and /contact, the dashboard at
 * /sim and the API docs under /docs.
 *
 * One source for all of them. The server writes `siteHeaderHtml()` into the
 * landing page, the About, FAQ and Contact pages and every docs page, the
 * dashboard renders the same string, and every page runs `mountSiteHeader()`
 * on it, so the row, its
 * keys, the MORE menu, the look switch and the mark are the same markup with
 * the same behaviour everywhere. Its stylesheet is assets/site-header.css,
 * served at /brand/site-header.css and bundled into the dashboard.
 *
 * The row holds the mark and logotype, eight keys (Run, Watch, Studio,
 * Visualization and Library, the dashboard's tabs, then Docs, About and Blog),
 * More, the GitHub mark and the look switch. More's menu always holds
 * Reports, Chat and Settings, the FAQ and the site's other pages. Where the
 * row cannot hold every key, the keys that do not fit move, from the last
 * one back, into More's menu, in the row's order and above the menu's groups. The
 * fold measures the space available with the page's fonts and controls.
 * Past the last fold the keys scroll on one line. From 600 px More
 * reads More; under 600 px it shows a menu icon named Menu. Where the menu
 * holds the current page or tab, the key carries the page's mark and the
 * menu marks the page.
 *
 * This file is plain JavaScript with no import, so a page can load it as a
 * module with no build step. Its types are in site-header.d.ts.
 */

/** The header's words. */
export const HEADER_WORDS = Object.freeze({
  skip: 'Skip to the page',
  home: 'Paracosm, home',
  sections: 'Sections',
  more: 'More',
  menu: 'Menu',
  howItWorks: 'How it works',
  switchToLight: 'Switch to the light look',
  switchToDark: 'Switch to the dark look',
  lookNotKept: 'This browser did not keep the look. It holds until you leave this page.',
  previous: 'Show previous sections',
  next: 'Show next sections',
  githubName: 'Paracosm on GitHub',
});

/**
 * The foot's words (src/server/site-footer-links.ts writes the foot): its
 * fold key, open and folded, and the arrow keys of its row of links.
 */
export const FOOT_WORDS = Object.freeze({
  hide: 'Hide foot',
  show: 'Show links',
  earlier: 'Earlier links',
  later: 'Later links',
});

/** Where this browser keeps the foot's fold for every page: `folded` or `open`. */
export const FOOT_KEY = 'paracosm-foot';

/** The repository, which the GitHub key opens. */
export const GITHUB_HREF = 'https://github.com/framerslab/paracosm';

/** The AgentOS site, which the header and footer share. */
export const AGENTOS_HREF = 'https://agentos.sh';
/** The AgentOS documentation home (`https://docs.agentos.sh/`). */
export const AGENTOS_DOCS_HREF = 'https://docs.agentos.sh/';
/** The Paracosm overview guide on AgentOS Docs (`/features/paracosm`). */
export const AGENTOS_PARACOSM_GUIDE_HREF = 'https://docs.agentos.sh/features/paracosm';
/** The Paracosm Digital Twin API guide on AgentOS Docs (`/features/paracosm-digital-twin`). */
export const AGENTOS_DIGITAL_TWIN_GUIDE_HREF = 'https://docs.agentos.sh/features/paracosm-digital-twin';
/** The generated Paracosm TypeScript SDK reference on AgentOS Docs (`/paracosm/paracosm`). */
export const AGENTOS_PARACOSM_SDK_HREF = 'https://docs.agentos.sh/paracosm/paracosm';
/**
 * The AgentOS blog, where Paracosm's posts are, which the row's Blog key and
 * the foot open in this tab. The site's old /blog addresses redirect there
 * (src/server/blog-redirects.ts).
 */
export const BLOG_HREF = 'https://agentos.sh/blog/';

/** The package on npm. */
export const NPM_HREF = 'https://www.npmjs.com/package/paracosm';

/**
 * The event a press of the GitHub key, or of GitHub in More's Code group,
 * sends on the document, with `detail.from` set to `header`. Each page
 * counts it through its own consent-aware analytics; the header itself
 * sends nothing anywhere.
 */
export const GITHUB_EVENT = 'paracosm:github';

/**
 * The event a press of FAQ, About or Features sends on the document, in the
 * row or in More's menu, with `detail.id` the key's name (`faq`, `about` or
 * `features`). The link then opens its page or section; a page may count the
 * press.
 */
export const SECTION_EVENT = 'paracosm:section';

/** Each dashboard tab's name, as the header and its MORE menu show it. */
export const TAB_NAMES = Object.freeze({
  quickstart: 'Run',
  sim: 'Watch',
  reports: 'Reports',
  studio: 'Studio',
  viz: 'Visualization',
  chat: 'Chat',
  library: 'Library',
  settings: 'Settings',
  about: 'About',
});

/** The line under each dashboard tab's name in More's menu. */
export const MORE_TAB_LINES = Object.freeze({
  sim: 'The run on screen, turn by turn.',
  reports: 'A verdict for a pair, a ranking for 3 or more leaders.',
  studio: 'Open run files and branch a run.',
  viz: 'Everyone in the run, drawn as a living map.',
  chat: 'Talk with a character from the run.',
  library: 'Your saved runs.',
  settings: 'Your API keys, models and stored data.',
});

/** The dashboard tabs the row shows as keys, in order. */
export const ROW_TABS = Object.freeze(['quickstart', 'sim', 'studio', 'viz', 'library']);
/** The dashboard tabs More's menu always holds, in its Dashboard group, in order. */
export const MENU_TABS = Object.freeze(['reports', 'chat', 'settings']);

/**
 * The row's three keys after the dashboard's tabs, in order: the pages they
 * open, each with the line its row in More's menu shows where the row has
 * folded it.
 */
export const ROW_LINKS = Object.freeze([
  Object.freeze({ id: 'docs', label: 'Docs', href: '/docs', description: 'The API reference and guides.' }),
  Object.freeze({ id: 'about', label: 'About', href: '/about', description: 'What Paracosm is and who builds it.' }),
  Object.freeze({ id: 'blog', label: 'Blog', href: BLOG_HREF, description: 'Posts on runs and twins, on the AgentOS blog.' }),
]);

/** The FAQ page, which More's Paracosm group always holds. */
export const FAQ_LINK = Object.freeze({ id: 'faq', label: 'FAQ', href: '/faq', description: 'Answers to the questions people ask first.' });

/** The digital twin API page, which More's Paracosm group holds above the FAQ. */
export const TWIN_LINK = Object.freeze({ id: 'digital-twin', label: 'Digital twin API', href: '/digital-twin', description: 'One subject, one change, and a control run.' });

/** The pages other than the dashboard that More's menu always holds, so More carries their mark. */
const MENU_PAGES = Object.freeze(['digital-twin', 'faq', 'contact']);

/** Every key of the row before More, in order, by the name its `data-fold-key` carries. */
export const ROW_KEYS = Object.freeze([...ROW_TABS, ...ROW_LINKS.map((link) => link.id)]);

/** The code's two links in More's menu, each with its line. */
export const PACKAGE_LINKS = Object.freeze([
  Object.freeze({ label: 'GitHub', href: GITHUB_HREF, external: true, description: 'The source code.' }),
  Object.freeze({ label: 'npm', href: NPM_HREF, external: true, description: 'The package to install.' }),
]);

/**
 * More's menu, group by group. Each group shows its name over its rows, and
 * each row its name over one line. A `tab` row opens a dashboard tab, `how`
 * opens How it works (a card on the dashboard, the landing page's section
 * elsewhere), a `section` row opens a section of the landing page, and a
 * `link` row opens its address; a link with a `section` says so when it
 * takes a press (SECTION_EVENT).
 */
export const MORE_GROUPS = Object.freeze([
  Object.freeze({ name: 'Dashboard', items: Object.freeze(MENU_TABS.map((tab) => (
    Object.freeze({ kind: 'tab', tab, label: TAB_NAMES[tab], description: MORE_TAB_LINES[tab] })
  ))) }),
  Object.freeze({ name: 'Paracosm', items: Object.freeze([
    Object.freeze({ kind: 'how', label: HEADER_WORDS.howItWorks, description: 'How a run goes, turn by turn.' }),
    Object.freeze({ kind: 'section', id: 'features', label: 'Features', hash: '#features', description: 'Seeded runs, grounded compile, forged tools and leader personalities.' }),
    Object.freeze({ kind: 'link', page: TWIN_LINK.id, label: TWIN_LINK.label, href: TWIN_LINK.href, external: false, description: TWIN_LINK.description }),
    Object.freeze({ kind: 'link', page: FAQ_LINK.id, section: FAQ_LINK.id, label: FAQ_LINK.label, href: FAQ_LINK.href, external: false, description: FAQ_LINK.description }),
    Object.freeze({ kind: 'link', page: 'contact', label: 'Contact', href: '/contact', external: false, description: 'Write to the team at team@frame.dev.' }),
  ]) }),
  Object.freeze({ name: 'AgentOS', items: Object.freeze([
    Object.freeze({ kind: 'link', label: 'AgentOS', href: AGENTOS_HREF, external: false, description: 'An open-source TypeScript framework for AI agents.' }),
    Object.freeze({ kind: 'link', label: 'AgentOS Docs Home', href: AGENTOS_DOCS_HREF, external: false, description: 'Guides, runtime recipes and full API reference.' }),
    Object.freeze({ kind: 'link', label: 'AgentOS Paracosm Guide', href: AGENTOS_PARACOSM_GUIDE_HREF, external: false, description: 'Swarm world modeling and architecture on AgentOS.' }),
    Object.freeze({ kind: 'link', label: 'Digital Twin API Guide', href: AGENTOS_DIGITAL_TWIN_GUIDE_HREF, external: false, description: 'Counterfactual twins, HTTP payloads and GMI playtesting.' }),
    Object.freeze({ kind: 'link', label: 'TypeScript SDK Reference', href: AGENTOS_PARACOSM_SDK_HREF, external: false, description: 'Generated Paracosm and Digital Twin symbol reference.' }),
  ]) }),
  Object.freeze({ name: 'Code', items: Object.freeze(PACKAGE_LINKS.map((link) => Object.freeze({ kind: 'link', ...link }))) }),
]);

/**
 * The fold steps, from wide to narrow, for a row that does not fit.
 * Step n hides what steps 1 to n
 * name: the keys from the last one back to Studio, then the logotype, then
 * Watch and the look switch.
 */
export const FOLD_STEPS = Object.freeze(['blog', 'about', 'docs', 'library', 'viz', 'studio', 'wordmark', 'sim', 'look']);
const MAX_FOLD = FOLD_STEPS.length;

const BREATH_MS = 4500;
/**
 * The home page's draw of the mark ends 850 ms after the page's first style
 * (assets/site-header.css). The header marks itself drawn when its last part
 * ends. DRAW_MS is the fallback if the browser does not report that it ended.
 */
const DRAW_MS = 3000;
/** The keyframes of the home page's draw, in assets/site-header.css. */
const DRAW_NAMES = Object.freeze(['sh-spoke-draw', 'sh-dot-settle', 'sh-cross-in']);

/** The ground of each look, which the browser's bar takes (src/dashboard/src/theme/look.ts). */
const LOOK_GROUND = Object.freeze({ light: '#f0e6d2', dark: '#0a0806' });

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** The default address of a dashboard tab. About is the site's About page. */
export function tabHref(tab) {
  if (tab === 'about') return '/about';
  if (tab === 'quickstart') return '/sim';
  return '/sim?tab=' + tab;
}

/** The orbit mark, drawn in the page's own HTML and hidden from a screen reader. */
export function markSvg() {
  const spokes = [[37.63, 10.98], [53.02, 26.37], [47.39, 47.39], [26.37, 53.02], [10.98, 37.63], [16.61, 16.61]];
  const dots = ['rust', 'amber', 'teal', 'rust', 'teal', 'amber'];
  const lines = spokes.map(([x, y]) => `<line class="sh-spoke" x1="32" y1="32" x2="${x}" y2="${y}"/>`).join('');
  const cross = spokes.map(([x, y], i) => {
    const [x2, y2] = spokes[(i + 2) % spokes.length];
    return `<line class="sh-cross" x1="${x}" y1="${y}" x2="${x2}" y2="${y2}"/>`;
  }).join('');
  const circles = spokes.map(([x, y], i) => `<circle class="sh-dot sh-dot-${dots[i]}" cx="${x}" cy="${y}" r="3.52"/>`).join('');
  return '<svg class="sh-mark" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="28" height="28" aria-hidden="true" focusable="false">' +
    `<g class="sh-orbit">${lines}</g><g class="sh-crosses">${cross}</g>` +
    '<circle class="sh-glow" cx="32" cy="32" r="9.2"/><circle class="sh-hub" cx="32" cy="32" r="5.12"/>' +
    `<g class="sh-dots">${circles}</g></svg>`;
}

/** The GitHub mark, drawn in the page's own HTML and hidden from a screen reader. */
export function githubMarkSvg() {
  return '<svg class="sh-github-mark" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" focusable="false">' +
    '<path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>';
}

/** The look switch's two drawings: a sun shows in the dark look, a moon in the light look. */
function lookSvgs() {
  return '<svg class="sh-glyph sh-sun" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">' +
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/></svg>' +
    '<svg class="sh-glyph sh-moon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">' +
    '<path d="M21 13.2A9.1 9.1 0 0 1 10.8 3a9.1 9.1 0 1 0 10.2 10.2Z"/></svg>';
}

/** More's menu icon, three lines, which names the key Menu where the key shows it: under 600 px. */
function menuSvg() {
  return `<svg class="sh-menu-glyph" role="img" aria-label="${esc(HEADER_WORDS.menu)}" viewBox="0 0 24 24" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">` +
    '<path class="sh-menu-top" d="M4 7h16"/><path class="sh-menu-mid" d="M4 12h16"/><path class="sh-menu-low" d="M4 17h16"/></svg>';
}

/**
 * Whether More's menu holds the current page or tab at every width: the FAQ
 * and Contact pages and the dashboard's Reports, Chat and Settings tabs,
 * which the row has no key for. More is then marked as the page. A page
 * whose key the row has folded marks More once the header has measured its
 * row.
 */
function moreHolds(page, current) {
  if (MENU_PAGES.includes(page)) return true;
  return page === 'sim' && MENU_TABS.includes(current);
}

/**
 * The look a page opens in, and whether its foot opens folded, set by an
 * inline script in its head before anything paints: a look the visitor saved
 * with the switch (`paracosm-theme`) wins on every page; with none saved the
 * page follows the system's look. On the docs (`page` is `docs`) TypeDoc's
 * own saved look (`tsd-theme`) comes between the two, and a saved look is
 * copied to it, so TypeDoc keeps the same one. The look switch below writes
 * the same keys. The dashboard's index.html runs the same rule from
 * src/dashboard/src/theme/look.ts. The foot's fold is the root's `data-foot`:
 * `folded` where this browser kept the fold (FOOT_KEY), `open` otherwise and
 * where the browser refuses its storage (footStartsFolded, mountSiteFoot).
 * Where the page's module did not load or did not finish, no key could open a
 * folded foot, so once the page is read the fold is taken off and the foot
 * stands open with no fold key, as with scripts off.
 */
export function siteLookScript(page) {
  const docs = page === 'docs';
  return '<script>(function(){var r=document.documentElement,s=null,t=null,f=null;' +
    "try{s=localStorage.getItem('paracosm-theme');" + (docs ? "t=localStorage.getItem('tsd-theme');" : '') +
    `f=localStorage.getItem('${FOOT_KEY}');` + '}catch(e){}' +
    "if(s==='light'||s==='dark'){" + (docs ? "try{localStorage.setItem('tsd-theme',s)}catch(e){}" : '') + '}' +
    "else{s=(t==='light'||t==='dark')?t:(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark')}" +
    (docs ? 'r.dataset.theme=s;' : '') +
    "r.classList.toggle('light',s==='light');r.style.colorScheme=s;" +
    "r.dataset.foot=f==='folded'?'folded':'open';" +
    "document.addEventListener('DOMContentLoaded',function(){if(!document.querySelector('footer.ft[data-mounted]'))r.removeAttribute('data-foot')});" +
    "var m=document.querySelector('meta[name=\"theme-color\"]');if(m)m.setAttribute('content',s==='light'?'#f0e6d2':'#0a0806');" +
    '})();</script>';
}

/** The skip link, the first stop of the tab order, placed before the header. */
export function siteSkipHtml(target) {
  return `<a class="sh-skip" href="#${esc(target)}">${esc(HEADER_WORDS.skip)}</a>`;
}

/**
 * The header's HTML. `page` is `landing`, `about`, `faq`, `contact`, `privacy`,
 * `terms`, `digital-twin`, `sim`, `docs`, `not-found` or `unsubscribe`; `current` is the
 * dashboard's open tab on /sim. The key of the open tab or page carries the
 * page's mark in the row. `keep` is a query every tab's address keeps, such as
 * the saved run the dashboard's page is on.
 */
export function siteHeaderHtml(options) {
  const page = options.page;
  const current = page === 'sim' ? (options.current || 'quickstart') : null;
  const navigation = page === 'sim' || page === 'landing' ? HEADER_WORDS.sections : 'Site';
  const kept = (tab) => esc(options.keep ? '/sim?tab=' + tab + '&' + options.keep : tabHref(tab));
  const tabs = ROW_TABS.map((tab) => {
    const extra = page === 'landing' && tab === 'quickstart' ? ' data-lp-demo="header"' : '';
    const here = current === tab ? ' aria-current="page"' : '';
    return `<a class="sh-key" data-tab="${tab}" data-fold-key="${tab}" href="${kept(tab)}"${here}${extra}><span class="sh-label">${esc(TAB_NAMES[tab])}</span></a>`;
  }).join('');
  // About says when it takes a press (SECTION_EVENT); Docs and Blog are plain links.
  const links = ROW_LINKS.map((link) => {
    const section = link.id === 'about' ? ` data-section="${link.id}"` : '';
    const here = page === link.id ? ' aria-current="page"' : '';
    return `<a class="sh-key" data-fold-key="${link.id}"${section} href="${link.href}"${here}><span class="sh-label">${esc(link.label)}</span></a>`;
  }).join('');
  const keys = tabs + links;
  const more = `<button type="button" class="sh-key sh-more" aria-haspopup="menu" aria-expanded="false" aria-controls="sh-menu"` +
    (moreHolds(page, current) ? ' aria-current="page"' : '') +
    `><span class="sh-label" data-more-label>${esc(HEADER_WORDS.more)}</span><span class="sh-caret" aria-hidden="true"></span>${menuSvg()}</button>`;
  return `<header class="sh-bar" role="banner" data-page="${page}"${current ? ` data-current="${current}"` : ''} data-fold="0">` +
    `<div class="sh-row" data-row="Header">` +
    `<a class="sh-home" href="/" aria-label="${esc(HEADER_WORDS.home)}">${markSvg()}` +
    `<span class="sh-wordmark" translate="no" aria-hidden="true">PARA<span class="sh-cosm" data-read-exception="wordmark">COSM</span></span></a>` +
    `<nav class="sh-nav" aria-label="${esc(navigation)}">` +
    `<button type="button" class="sh-arrow sh-prev" aria-label="${esc(HEADER_WORDS.previous)}" hidden><span aria-hidden="true">‹</span></button>` +
    `<div class="sh-keys" data-fade-start data-fade-end>${keys}${more}</div>` +
    `<button type="button" class="sh-arrow sh-next" aria-label="${esc(HEADER_WORDS.next)}" hidden><span aria-hidden="true">›</span></button>` +
    `</nav>` +
    `<span class="sh-slot" data-slot="actions"></span>` +
    `<a class="sh-github" href="${GITHUB_HREF}" target="_blank" rel="noopener noreferrer" aria-label="${esc(HEADER_WORDS.githubName)}">${githubMarkSvg()}</a>` +
    `<button type="button" class="sh-look" aria-label="${esc(HEADER_WORDS.switchToLight)}">${lookSvgs()}</button>` +
    `</div>` +
    `<p class="sh-look-note" role="status" aria-live="polite"></p>` +
    `<div class="sh-menu" id="sh-menu" role="menu" aria-label="${esc(HEADER_WORDS.sections)}" hidden></div>` +
    `</header>`;
}

/** Whether an element is laid out on the page. */
function shown(element) {
  return !!element && element.getClientRects().length > 0;
}

/**
 * Gives a header its behaviour: the fold, MORE and its menu, the look
 * switch, How it works, the skip link and the mark's breath.
 * `hooks` lets the dashboard take tab changes, How it works and the look
 * into its own state; without them the header's links are plain links and
 * the look switch sets the look itself.
 */
export function mountSiteHeader(bar, hooks) {
  hooks = hooks || {};
  const doc = bar.ownerDocument;
  const win = doc.defaultView;
  const root = doc.documentElement;
  const page = bar.getAttribute('data-page') || 'landing';
  const row = bar.querySelector('.sh-row');
  const nav = bar.querySelector('.sh-nav');
  const keysRow = bar.querySelector('.sh-keys');
  const more = bar.querySelector('.sh-more');
  const home = bar.querySelector('.sh-home');
  const menu = bar.querySelector('.sh-menu');
  const look = bar.querySelector('.sh-look');
  const note = bar.querySelector('.sh-look-note');
  const slot = bar.querySelector('.sh-slot');
  const github = bar.querySelector('.sh-github');
  const prev = bar.querySelector('.sh-prev');
  const next = bar.querySelector('.sh-next');
  const key = (tab) => bar.querySelector(`.sh-key[data-tab="${tab}"]`);
  /** A key of the row by the name its `data-fold-key` carries: a tab's, or docs or about. */
  const rowKey = (id) => bar.querySelector(`.sh-key[data-fold-key="${id}"]`);
  /** What each fold step hides, in FOLD_STEPS' order. */
  const foldTargets = FOLD_STEPS.map((step) => (
    step === 'wordmark' ? bar.querySelector('.sh-wordmark') : step === 'look' ? look : rowKey(step)
  ));

  let current = bar.getAttribute('data-current') || null;
  let chatOff = false;
  let fold = 0;
  let shownKeys = '';
  let open = false;
  let frame = 0;
  let noteTimer = 0;
  const cleanups = [];
  const listen = (target, type, fn, options) => {
    target.addEventListener(type, fn, options);
    cleanups.push(() => target.removeEventListener(type, fn, options));
  };

  // ------------------------------------------------------------ the fold

  /** The row's key for the open tab or page, where the row has one. */
  function ownKey() {
    if (page === 'sim') return ROW_TABS.includes(current) ? key(current) : null;
    return ROW_LINKS.some((link) => link.id === page) ? rowKey(page) : null;
  }

  /**
   * Marks More as the page where its menu holds the current page or tab:
   * one the row has no key for, or one whose key the row has moved into the
   * menu. The menu's item for the page carries the same mark.
   */
  function markMore() {
    const own = ownKey();
    if (own ? !shown(own) : moreHolds(page, current)) more.setAttribute('aria-current', 'page');
    else more.removeAttribute('aria-current');
  }

  /**
   * Leaves Chat out of More's menu where the page says the scenario has no
   * character chat, unless Chat is the open tab: its row then stays, marked
   * as the page. Says whether that changed.
   */
  function applyChat() {
    const off = hooks.showChat ? hooks.showChat() === false && current !== 'chat' : false;
    if (off === chatOff) return false;
    chatOff = off;
    return true;
  }

  /** Applies the first `steps` fold steps and clears the rest. */
  function setFold(steps) {
    foldTargets.forEach((target, index) => target?.toggleAttribute('data-folded', index < steps));
    bar.dataset.fold = String(steps);
  }

  /**
   * Whether the row holds its controls inside its padding. The row's
   * scrollWidth leaves out its end padding, so controls that run over that
   * padding to the window's edge (a run's actions in the row) read as
   * fitting by it alone: the controls' own edges are read too.
   */
  function fits() {
    if (row.scrollWidth > row.clientWidth + 1 || keysRow.scrollWidth > keysRow.clientWidth + 1) return false;
    const box = row.getBoundingClientRect();
    const style = win.getComputedStyle(row);
    const start = box.left + parseFloat(style.paddingLeft);
    const end = box.right - parseFloat(style.paddingRight);
    for (const control of row.querySelectorAll(':scope > *, :scope > .sh-slot > *')) {
      if (!shown(control) || control.classList.contains('sh-slot') || win.getComputedStyle(control).position === 'absolute') continue;
      const edges = control.getBoundingClientRect();
      if (edges.left < start - 1 || edges.right > end + 1) return false;
    }
    return true;
  }

  function measure() {
    frame = 0;
    // A row that is not laid out has no widths, and every fold would read as fitting: it is measured once it shows.
    if (!shown(row)) return;
    const before = fold;
    const keysBefore = shownKeys;
    const active = doc.activeElement;
    // Clear the stylesheet's first-paint estimates before measuring the full row.
    bar.dataset.measured = '';
    delete bar.dataset.scroll;
    for (fold = 0; fold <= MAX_FOLD; fold++) {
      setFold(fold);
      if (fits()) break;
    }
    if (fold > MAX_FOLD) {
      fold = MAX_FOLD;
      bar.dataset.scroll = '';
    }
    // An open menu lists the keys that have folded, so close it when the list changes.
    shownKeys = ROW_KEYS.filter((id) => shown(rowKey(id))).join(' ');
    markMore();
    updateArrows();
    if (open && (fold !== before || shownKeys !== keysBefore)) close(focusInMenu());
    if (foldTargets.includes(active) && !shown(active)) more.focus();
  }

  function schedule() {
    if (frame) return;
    frame = win.requestAnimationFrame(measure);
  }

  // ------------------------------------------- one-row scroll past the last fold

  function updateArrows() {
    const scrolling = bar.hasAttribute('data-scroll');
    prev.hidden = !scrolling;
    next.hidden = !scrolling;
    if (!scrolling) return;
    const end = keysRow.scrollWidth - keysRow.clientWidth;
    // A focused arrow the row's end disables hands focus to the other arrow,
    // never to the page.
    const active = doc.activeElement;
    prev.disabled = keysRow.scrollLeft <= 1;
    next.disabled = keysRow.scrollLeft >= end - 1;
    if (active === next && next.disabled && !prev.disabled) prev.focus();
    else if (active === prev && prev.disabled && !next.disabled) next.focus();
  }

  function scrollKeys(direction) {
    const reduced = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
    keysRow.scrollBy({ left: direction * keysRow.clientWidth * 0.8, behavior: reduced ? 'auto' : 'smooth' });
  }
  listen(prev, 'click', () => scrollKeys(-1));
  listen(next, 'click', () => scrollKeys(1));
  listen(keysRow, 'scroll', updateArrows, { passive: true });

  // ------------------------------------------------------------- the menu

  function focusInMenu() {
    const active = doc.activeElement;
    return !active || active === doc.body || menu.contains(active);
  }

  function item(tag, attrs, name, line) {
    const el = doc.createElement(tag);
    el.className = 'sh-item';
    el.setAttribute('role', 'menuitem');
    el.tabIndex = -1;
    for (const [attr, value] of Object.entries(attrs)) if (value != null) el.setAttribute(attr, value);
    const title = doc.createElement('span');
    title.className = 'sh-item-name';
    title.textContent = name;
    el.append(title);
    if (line) {
      el.append(doc.createTextNode(' '));
      const below = doc.createElement('span');
      below.className = 'sh-item-line';
      below.textContent = line;
      el.append(below);
    }
    return el;
  }

  function tabItem(tab, line) {
    const href = hooks.tabHref ? hooks.tabHref(tab) : tabHref(tab);
    const here = current === tab;
    return item('a', { href, 'data-tab': tab, 'aria-current': here ? 'page' : null }, TAB_NAMES[tab], line);
  }

  /** A group of More's menu: its name, shown over its rows and read as the group's name. */
  function group(name) {
    const box = doc.createElement('div');
    box.className = 'sh-group';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', name);
    const title = doc.createElement('div');
    title.className = 'sh-group-name';
    title.setAttribute('aria-hidden', 'true');
    title.textContent = name;
    box.append(title);
    return box;
  }

  /** One row of a group, by its kind, or null where the page leaves it out. */
  function groupItem(entry) {
    if (entry.kind === 'tab') return entry.tab === 'chat' && chatOff ? null : tabItem(entry.tab, entry.description);
    if (entry.kind === 'how') {
      return page === 'sim'
        ? item('button', { type: 'button', 'data-how': '', 'aria-haspopup': 'dialog' }, entry.label, entry.description)
        : item('a', { href: page === 'landing' ? '#how-it-works' : '/#how-it-works', 'data-how': '' }, entry.label, entry.description);
    }
    if (entry.kind === 'section') {
      return item('a', { href: (page === 'landing' ? '' : '/') + entry.hash, 'data-section': entry.id }, entry.label, entry.description);
    }
    return item('a', entry.external
      ? { href: entry.href, target: '_blank', rel: 'noopener noreferrer', 'data-github': entry.href === GITHUB_HREF ? '' : null }
      : { href: entry.href, 'data-section': entry.section || null, 'aria-current': entry.page && entry.page === page ? 'page' : null }, entry.label, entry.description);
  }

  /**
   * Builds the menu: first what the row does not show at this width, in the
   * row's order (the link home where a page hides the mark, which the row
   * itself never folds, then the keys, a run's actions and the look switch),
   * then a rule, then More's groups.
   */
  function build() {
    menu.textContent = '';
    if (!shown(home)) menu.append(item('a', { href: '/' }, 'Paracosm home'));
    for (const tab of ROW_TABS) {
      if (shown(key(tab))) continue;
      menu.append(tabItem(tab, MORE_TAB_LINES[tab]));
    }
    for (const link of ROW_LINKS) {
      if (shown(rowKey(link.id))) continue;
      menu.append(item('a', {
        href: link.href, 'data-section': link.id === 'about' ? link.id : null,
        'aria-current': page === link.id ? 'page' : null,
      }, link.label, link.description));
    }
    const runActions = slot.querySelector('#run-actions-key');
    if (runActions && !shown(runActions)) {
      menu.append(item('button', { type: 'button', 'data-run-actions': '', 'aria-haspopup': 'menu' }, 'Run actions'));
    }
    // The look switch, where the row has folded it, names the look it switches to.
    if (!shown(look)) {
      menu.append(item('button', { type: 'button', 'data-look': '' }, lookNow() === 'dark' ? HEADER_WORDS.switchToLight : HEADER_WORDS.switchToDark));
    }
    if (menu.childElementCount > 0) {
      const rule = doc.createElement('div');
      rule.className = 'sh-rule';
      rule.setAttribute('role', 'separator');
      rule.setAttribute('aria-orientation', 'horizontal');
      menu.append(rule);
    }
    for (const entry of MORE_GROUPS) {
      const box = group(entry.name);
      for (const row of entry.items) {
        const element = groupItem(row);
        if (element) box.append(element);
      }
      menu.append(box);
    }
  }

  /**
   * Places the open menu under the header. On a phone the stylesheet lays it
   * across the page's column by the same media query the row folds by, so
   * its width follows the window as the browser lays it out; from 600 px
   * the menu is 360 px wide, under MORE and inside the column.
   */
  function place() {
    if (!open) return;
    const top = bar.getBoundingClientRect().bottom;
    const consent = doc.getElementById('pcc')?.getBoundingClientRect();
    const bottom = consent?.height ? Math.min(win.innerHeight, consent.top) : win.innerHeight;
    menu.style.top = top + 'px';
    menu.style.maxHeight = Math.max(44, bottom - top - 16) + 'px';
    if (phoneQuery.matches) {
      menu.style.left = '';
      menu.style.width = '';
      return;
    }
    const pad = 24;
    const width = 360;
    const left = Math.min(Math.max(more.getBoundingClientRect().left, pad), root.clientWidth - width - pad);
    menu.style.left = left + 'px';
    menu.style.width = width + 'px';
  }

  function openMenu() {
    if (hooks.onMenuOpen?.() === false) return;
    build();
    open = true;
    menu.hidden = false;
    more.setAttribute('aria-expanded', 'true');
    place();
    menu.querySelector('[role="menuitem"]')?.focus();
  }

  function close(restore) {
    if (!open) return;
    open = false;
    menu.hidden = true;
    more.setAttribute('aria-expanded', 'false');
    if (restore) more.focus();
  }

  listen(more, 'click', () => (open ? close(false) : openMenu()));
  listen(more, 'keydown', (event) => {
    if (event.key !== 'ArrowDown' || open) return;
    event.preventDefault();
    openMenu();
  });
  listen(menu, 'keydown', (event) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      close(true);
      return;
    }
    if (event.key === ' ' && event.target instanceof win.HTMLAnchorElement) {
      event.preventDefault();
      event.target.click();
      return;
    }
    const items = Array.from(menu.querySelectorAll('[role="menuitem"]'));
    const at = items.indexOf(doc.activeElement);
    let to;
    switch (event.key) {
      case 'ArrowDown': to = (at + 1) % items.length; break;
      case 'ArrowUp': to = at < 0 ? items.length - 1 : (at + items.length - 1) % items.length; break;
      case 'Home': to = 0; break;
      case 'End': to = items.length - 1; break;
      default: return;
    }
    event.preventDefault();
    items[to]?.focus();
  });
  listen(menu, 'click', (event) => {
    const chosen = event.target instanceof win.Element ? event.target.closest('[role="menuitem"]') : null;
    if (!chosen) return;
    const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (chosen.hasAttribute('data-how')) {
      if (page === 'sim') {
        event.preventDefault();
        close(true);
        hooks.onHowItWorks?.(more);
        return;
      }
      // A modified click opens the section in another tab, so focus goes back
      // to MORE as it does for the other links.
      close(modified);
      return;
    }
    if (chosen.hasAttribute('data-look')) {
      event.preventDefault();
      close(true);
      switchLook();
      return;
    }
    if (chosen.hasAttribute('data-run-actions')) {
      close(true);
      slot.querySelector('#run-actions-key')?.click();
      return;
    }
    if (chosen.hasAttribute('data-section')) {
      doc.dispatchEvent(new win.CustomEvent(SECTION_EVENT, { detail: { id: chosen.getAttribute('data-section') } }));
    }
    // GitHub in the Code group is counted as the row's GitHub mark is.
    if (chosen.hasAttribute('data-github')) {
      doc.dispatchEvent(new win.CustomEvent(GITHUB_EVENT, { detail: { from: 'header' } }));
    }
    const tab = chosen.getAttribute('data-tab');
    if (tab && !modified && hooks.onTab) {
      event.preventDefault();
      close(true);
      hooks.onTab(tab);
      return;
    }
    // A link that opens another tab leaves this page where it is, so focus
    // goes back to MORE; a link that replaces the page needs none.
    close(modified || chosen.getAttribute('target') === '_blank');
  });
  listen(doc, 'pointerdown', (event) => {
    if (!open || !(event.target instanceof win.Node)) return;
    if (!menu.contains(event.target) && !more.contains(event.target)) close(false);
  });
  const phoneQuery = win.matchMedia('(max-width: 599.98px)');
  const onLayoutChange = () => close(open && focusInMenu());
  listen(phoneQuery, 'change', onLayoutChange);
  listen(win.matchMedia('(max-width: 379.98px)'), 'change', onLayoutChange);
  listen(win, 'paracosm:consent-ready', place);
  listen(win, 'resize', place);
  listen(win, 'scroll', place, { passive: true, capture: true });

  // -------------------------------------------------------- keys and links

  listen(keysRow, 'click', (event) => {
    const pressed = event.target instanceof win.Element ? event.target.closest('a.sh-key') : null;
    if (!pressed) return;
    // About says it took a press, as its row in More's menu does; the link then opens its page.
    if (pressed.hasAttribute('data-section')) {
      doc.dispatchEvent(new win.CustomEvent(SECTION_EVENT, { detail: { id: pressed.getAttribute('data-section') } }));
      return;
    }
    if (!pressed.hasAttribute('data-tab') || !hooks.onTab) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    hooks.onTab(pressed.getAttribute('data-tab'));
  });
  // One event a press of the GitHub key, by pointer or keyboard, for the page to count.
  listen(github, 'click', () => {
    doc.dispatchEvent(new win.CustomEvent(GITHUB_EVENT, { detail: { from: 'header' } }));
  });

  // ------------------------------------------------------------- the look

  function lookNow() {
    return root.classList.contains('light') ? 'light' : 'dark';
  }

  /**
   * Labels the look switch and gives the browser's bar the look's ground, when
   * the page opens and on every change. The switch's item in MORE's menu, built
   * while the look was another, takes the same name, so it names the look its
   * next press switches to.
   */
  function labelLook() {
    const now = lookNow();
    const name = now === 'dark' ? HEADER_WORDS.switchToLight : HEADER_WORDS.switchToDark;
    look.setAttribute('aria-label', name);
    const folded = menu.querySelector('[data-look] .sh-item-name');
    if (folded && folded.textContent !== name) folded.textContent = name;
    doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', LOOK_GROUND[now]);
  }

  function setLook(to) {
    root.classList.toggle('light', to === 'light');
    root.style.colorScheme = to;
    if (root.hasAttribute('data-theme')) root.dataset.theme = to;
    doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', LOOK_GROUND[to]);
    let kept = true;
    try {
      win.localStorage.setItem('paracosm-theme', to);
      if (root.hasAttribute('data-theme')) win.localStorage.setItem('tsd-theme', to);
    } catch (error) {
      kept = false;
    }
    return kept;
  }

  /** Switches to the other look: from the row's switch, or from its item in MORE where the row has folded it. */
  function switchLook() {
    const to = lookNow() === 'light' ? 'dark' : 'light';
    if (hooks.onLook) {
      hooks.onLook(to);
    } else if (!setLook(to)) {
      note.textContent = HEADER_WORDS.lookNotKept;
      win.clearTimeout(noteTimer);
      noteTimer = win.setTimeout(() => { note.textContent = ''; }, 4000);
    }
    labelLook();
    doc.dispatchEvent(new win.CustomEvent('paracosm:look', { detail: { to } }));
  }
  listen(look, 'click', switchLook);
  labelLook();
  const looks = new win.MutationObserver(labelLook);
  looks.observe(root, { attributes: true, attributeFilter: ['class'] });
  cleanups.push(() => looks.disconnect());

  // -------------------------------------------------------- the skip link

  listen(doc, 'click', (event) => {
    const skip = event.target instanceof win.Element ? event.target.closest('a.sh-skip') : null;
    if (!skip) return;
    const target = doc.getElementById((skip.getAttribute('href') || '').slice(1));
    if (!target) return;
    event.preventDefault();
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus();
    target.scrollIntoView({ block: 'start' });
  });

  // ------------------------------------------------------- the mark's breath

  // On the landing page the mark draws once as the page loads instead, by
  // the stylesheet, and then rests: once the draw ends or is interrupted the bar is marked
  // drawn, so a mark that is hidden and shown again does not draw a second time.
  if (page === 'landing') {
    const mark = bar.querySelector('.sh-mark');
    const draws = (animation) => DRAW_NAMES.includes(animation.animationName);
    const stopListening = () => {
      mark?.removeEventListener('animationend', settled);
      mark?.removeEventListener('animationcancel', interrupted);
    };
    const done = () => {
      bar.dataset.drawn = '';
      stopListening();
      win.clearTimeout(fallback);
    };
    // The draw is over when no part of the mark still draws or waits to.
    function settled() {
      if (!mark || typeof mark.getAnimations !== 'function' || !mark.getAnimations({ subtree: true }).some(draws)) done();
    }
    function interrupted(event) {
      if (DRAW_NAMES.includes(event.animationName)) done();
    }
    const fallback = win.setTimeout(done, DRAW_MS);
    if (!shown(mark) || win.matchMedia('(prefers-reduced-motion: reduce)').matches) done();
    else {
      mark.addEventListener('animationend', settled);
      mark.addEventListener('animationcancel', interrupted);
    }
    cleanups.push(() => {
      stopListening();
      win.clearTimeout(fallback);
    });
  } else if (!win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    bar.dataset.breathe = '';
    const rest = () => { delete bar.dataset.breathe; };
    const breath = win.setTimeout(rest, BREATH_MS);
    cleanups.push(() => {
      win.clearTimeout(breath);
      rest();
    });
  }

  // -------------------------------------------------------------- measuring

  const sizes = new win.ResizeObserver(schedule);
  sizes.observe(row);
  for (const child of row.children) sizes.observe(child);
  for (const child of keysRow.children) sizes.observe(child);
  cleanups.push(() => sizes.disconnect());
  const slotted = new win.MutationObserver(() => {
    for (const child of slot.children) sizes.observe(child);
    schedule();
  });
  slotted.observe(slot, { childList: true });
  cleanups.push(() => slotted.disconnect());
  if (doc.fonts) listen(doc.fonts, 'loadingdone', schedule);
  if (hooks.tabHref) for (const tab of ROW_TABS) key(tab).setAttribute('href', hooks.tabHref(tab));
  applyChat();
  measure();

  const handle = {
    more,
    slot,
    /** Updates the open tab, each tab key's address and whether More's menu lists Chat. */
    update(next) {
      let refold = false;
      if ('current' in next && next.current !== current) {
        current = next.current;
        bar.setAttribute('data-current', current);
        for (const tab of ROW_TABS) {
          const link = key(tab);
          if (current === tab) link.setAttribute('aria-current', 'page');
          else link.removeAttribute('aria-current');
        }
        if (open) close(focusInMenu());
        refold = true;
      }
      if (hooks.tabHref) {
        for (const tab of ROW_TABS) key(tab).setAttribute('href', hooks.tabHref(tab));
        // An open menu's tab rows (Reports, Chat, Settings and any folded key) take the new addresses too.
        for (const link of menu.querySelectorAll('a[data-tab]')) link.setAttribute('href', hooks.tabHref(link.getAttribute('data-tab')));
      }
      // An open menu lists Chat or leaves it out, so close it when that changes.
      if (applyChat() && open) close(focusInMenu());
      if (refold) measure();
    },
    /** Closes the menu. */
    close(restore) { close(!!restore); },
    destroy() {
      close(false);
      if (frame) win.cancelAnimationFrame(frame);
      win.clearTimeout(noteTimer);
      for (const undo of cleanups.splice(0)) undo();
    },
  };

  return handle;
}

// =========================================================================
// The foot
// =========================================================================

/**
 * Whether a page's foot opens folded: a fold this browser kept with the
 * foot's key (FOOT_KEY) on any page wins; with none kept the dashboard's foot
 * (`dashboard` true) starts folded, so a tab's content keeps the screen, and
 * every other page's foot opens. Where the browser refuses its storage the
 * foot stands open. siteLookScript runs the same rule for the pages the
 * server writes, in their head before anything paints.
 */
export function footStartsFolded(dashboard) {
  try {
    const kept = window.localStorage.getItem(FOOT_KEY);
    return kept === 'folded' || (!!dashboard && kept !== 'open');
  } catch {
    return false;
  }
}

/**
 * Gives the page's foot its keys (src/server/site-footer-links.ts writes its
 * markup, assets/site-header.css "the foot" its look):
 *
 * - Hide foot folds the foot to one line holding Show links, after Analytics
 *   choices where the page offers them, and Show links opens it again. The
 *   fold is the `data-foot` attribute of the page's root, which the page set
 *   before its first paint (siteLookScript, or the dashboard's foot from
 *   footStartsFolded), and the choice is kept for every page under FOOT_KEY
 *   where the browser allows it; where it refuses, the choice holds until
 *   the page is left. A page the browser shows again from its back-forward
 *   cache takes the choice made since.
 * - The row of links and social keys scrolls sideways where it is wider than
 *   the foot. Earlier and Later then stand at its ends and move it most of a
 *   row's width, each pressable while there is more that way, and the left
 *   and right arrow keys move along the row's links and keys.
 * - While the consent bar (assets/consent/consent.js) stands over the end of
 *   the page, the foot keeps that much room under itself (`--ft-clear`), so
 *   the page's last controls and the foot scroll clear of the bar.
 *
 * Returns a handle whose `destroy()` removes what it added.
 */
export function mountSiteFoot(foot) {
  const doc = foot.ownerDocument;
  const win = doc.defaultView;
  const root = doc.documentElement;
  const fold = foot.querySelector('.ft-fold');
  const row = foot.querySelector('.ft-row');
  const scroller = foot.querySelector('.ft-scroll');
  const steps = Array.from(foot.querySelectorAll('.ft-step'));
  let frame = 0;
  const cleanups = [];
  const listen = (target, type, fn, options) => {
    target.addEventListener(type, fn, options);
    cleanups.push(() => target.removeEventListener(type, fn, options));
  };

  // A page whose head set no fold opens its foot.
  if (root.dataset.foot !== 'folded' && root.dataset.foot !== 'open') root.dataset.foot = 'open';
  const folded = () => root.dataset.foot === 'folded';
  /** The row's links and keys on screen, in order. */
  const rowKeys = () => Array.from(scroller.querySelectorAll('a[href], button')).filter((el) => el.getClientRects().length > 0);

  /** Earlier and Later, and the row's fades, by where the row stands. */
  function stepState() {
    if (!row || !scroller) return;
    const held = steps.find((key) => key === doc.activeElement);
    // The row scrolls only while its links are wider than the whole row: the
    // room it has without the arrow keys, whose own width would otherwise
    // keep them shown once the links fit again.
    const overflows = !folded() && scroller.scrollWidth > row.clientWidth + 1;
    const end = scroller.scrollWidth - scroller.clientWidth;
    for (const key of steps) {
      key.hidden = !overflows;
      key.disabled = Number(key.getAttribute('data-step')) < 0 ? scroller.scrollLeft <= 1 : scroller.scrollLeft >= end - 1;
    }
    scroller.setAttribute('data-fade-start', overflows && scroller.scrollLeft > 1 ? 'true' : 'false');
    scroller.setAttribute('data-fade-end', overflows && scroller.scrollLeft < end - 1 ? 'true' : 'false');
    // A focused arrow key hands its focus on, never to the page: to the other
    // one at the row's end, and to the link or key beside it once the row fits.
    if (held && (held.hidden || held.disabled)) {
      const keys = rowKeys();
      const beside = Number(held.getAttribute('data-step')) < 0 ? keys[0] : keys[keys.length - 1];
      const next = steps.find((key) => key !== held && !key.disabled && !key.hidden) || beside;
      if (next) next.focus();
    }
  }

  function showFold() {
    if (fold) fold.setAttribute('aria-expanded', folded() ? 'false' : 'true');
    stepState();
    // And in the next frame: under reduced motion the dashboard gives every
    // element a transition of a hundredth of a millisecond, so a width read
    // straight after the fold changes is still the folded one.
    win.cancelAnimationFrame(frame);
    frame = win.requestAnimationFrame(stepState);
  }

  if (fold) {
    listen(fold, 'click', () => {
      const next = folded() ? 'open' : 'folded';
      root.dataset.foot = next;
      try {
        win.localStorage.setItem(FOOT_KEY, next);
      } catch {
        // Storage refused: the fold holds until the page is left, and the next page opens its foot.
      }
      showFold();
    });
    // Back and Forward can show the page as it was left, its head not run
    // again: it takes the fold chosen on another page since.
    listen(win, 'pageshow', (event) => {
      if (!event.persisted) return;
      let kept = null;
      try {
        kept = win.localStorage.getItem(FOOT_KEY);
      } catch {
        return;
      }
      if ((kept !== 'folded' && kept !== 'open') || kept === root.dataset.foot) return;
      root.dataset.foot = kept;
      showFold();
    });
  }

  for (const key of steps) {
    listen(key, 'click', () => {
      if (!scroller) return;
      scroller.scrollBy({ left: Number(key.getAttribute('data-step')) * Math.max(120, scroller.clientWidth * 0.8), behavior: 'auto' });
      stepState();
    });
  }

  if (scroller) {
    // The left and right arrow keys move along the row's links and keys; the
    // row scrolls to the one they reach.
    listen(scroller, 'keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const keys = rowKeys();
      const at = keys.indexOf(doc.activeElement);
      if (at === -1) return;
      const next = keys[at + (event.key === 'ArrowRight' ? 1 : -1)];
      if (!next) return;
      event.preventDefault();
      next.focus();
    });
    // A link or key the focus reaches, by Tab or an arrow key, scrolls wholly
    // into view: the browser leaves one that shows only in part where it is.
    listen(scroller, 'focusin', (event) => {
      const reached = event.target;
      if (reached && reached !== scroller && typeof reached.scrollIntoView === 'function') {
        reached.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
    listen(scroller, 'scroll', stepState, { passive: true });
    // The row's width, and its links', decide whether it scrolls: a key that
    // shows (Analytics choices, once the consent script shows it), a font
    // that arrives or a window that changes measures it again.
    const sizes = new win.ResizeObserver(stepState);
    if (row) sizes.observe(row);
    sizes.observe(scroller);
    for (const part of scroller.children) sizes.observe(part);
    cleanups.push(() => sizes.disconnect());
  }
  if (doc.fonts) listen(doc.fonts, 'loadingdone', stepState);

  // The consent bar is fixed over the end of the window until it is answered.
  // It joins the page after it loads, and its height follows its words and
  // the window, so the bar and what scrolls the foot are both measured.
  let bar = null;
  let view = null;
  const ends = new win.ResizeObserver(clearBar);
  function watched(before, now) {
    if (before === now) return now;
    if (before) ends.unobserve(before);
    if (now) ends.observe(now);
    return now;
  }
  /** Keeps as much room under the foot as the consent bar covers of what scrolls it. */
  function clearBar() {
    bar = watched(bar, doc.getElementById('pcc'));
    let holder = foot.parentElement;
    while (holder && holder !== doc.body && !/auto|scroll/.test(win.getComputedStyle(holder).overflowY)) holder = holder.parentElement;
    view = watched(view, holder && holder !== doc.body ? holder : null);
    const box = bar ? bar.getBoundingClientRect() : null;
    const end = view ? view.getBoundingClientRect().bottom : root.clientHeight;
    const covered = box && box.height > 0 ? Math.max(0, Math.ceil(end - box.top)) : 0;
    foot.style.setProperty('--ft-clear', `${covered}px`);
  }
  const joined = new win.MutationObserver(clearBar);
  joined.observe(doc.body, { childList: true });
  listen(win, 'resize', clearBar);
  cleanups.push(() => {
    joined.disconnect();
    ends.disconnect();
    foot.style.removeProperty('--ft-clear');
  });

  showFold();
  clearBar();
  // The keys work from here on, so the head's script leaves the fold in place (siteLookScript).
  foot.dataset.mounted = '';

  return {
    destroy() {
      delete foot.dataset.mounted;
      win.cancelAnimationFrame(frame);
      for (const undo of cleanups.splice(0)) undo();
    },
  };
}
