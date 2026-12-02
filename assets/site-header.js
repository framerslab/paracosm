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
 * The row is one row at every width. When its controls do not fit, they
 * fold into MORE in one order (`FOLD_STEPS`): About, Features and FAQ leave
 * the row first, then the status takes its short form, then How it works
 * leaves, then the status, then Reports, then Watch, then the look switch (MORE then holds it
 * as an item that names the look it switches to), then the logotype, and
 * last the GitHub key drops its word and keeps its mark. The GitHub key
 * never leaves the row. The stylesheet folds by the window's width before
 * this script runs; the script then measures the row and folds further
 * while it still does not fit (a run's actions in the row, larger text).
 * MORE names the open section it holds; where the row does not fit at the
 * last fold with that name, MORE reads More again (still the open page's
 * key). Past that the keys scroll sideways in one row behind previous and
 * next keys.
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
  howItWorks: 'How it works',
  switchToLight: 'Switch to the light look',
  switchToDark: 'Switch to the dark look',
  lookNotKept: 'This browser did not keep the look. It holds until you leave this page.',
  statusLine: 'Replaying a saved run is free. Your own API key runs more.',
  previous: 'Show previous sections',
  next: 'Show next sections',
  github: 'GitHub',
  githubName: 'Paracosm on GitHub',
});

/** The repository, which the GitHub key and MORE's GitHub link open. */
export const GITHUB_HREF = 'https://github.com/framerslab/paracosm';

/**
 * The keys the row carries after its tabs, in order: About and FAQ open the
 * site's About and FAQ pages, and Features opens its section of the landing
 * page, from any page.
 */
export const SECTION_KEYS = Object.freeze([
  Object.freeze({ id: 'about', label: 'About', href: '/about' }),
  Object.freeze({ id: 'features', label: 'Features', hash: '#features' }),
  Object.freeze({ id: 'faq', label: 'FAQ', href: '/faq' }),
]);

/** A key's address: its page, or its landing page section, the hash alone on the landing page itself. */
export function sectionHref(page, section) {
  if (section.href) return section.href;
  return (page === 'landing' ? '' : '/') + section.hash;
}

/**
 * The event a press of the GitHub key sends on the document. Each page
 * counts it through its own consent-aware analytics; the header itself
 * sends nothing anywhere.
 */
export const GITHUB_EVENT = 'paracosm:github';

/**
 * The event a press of About, Features or FAQ sends on the document, in the
 * row or in MORE's menu, with `detail.id` the section's name. The link
 * then opens the section; a page may count the press.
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

/** The line under each section's name in the MORE menu. */
export const MORE_TAB_LINES = Object.freeze({
  studio: 'Open run files and branch a run.',
  viz: 'Everyone in the run, drawn as a living map.',
  chat: 'Talk with a character from the run.',
  library: 'Your saved runs.',
  settings: 'Leaders, models and your own API key.',
  about: 'What Paracosm is and who builds it.',
});

/**
 * The site's own pages MORE's menu lists after About, each with the page name
 * its header carries, the line under its name and its address.
 */
export const SITE_PAGES = Object.freeze([
  Object.freeze({ page: 'faq', label: 'FAQ', href: '/faq', description: 'Answers to the questions people ask first.' }),
  Object.freeze({ page: 'contact', label: 'Contact', href: '/contact', description: 'Write to the team at team@frame.dev.' }),
]);

/**
 * The pages MORE's menu lists after Settings rather than with the folded
 * keys, by the name the row's keys carry: About and FAQ while the row has
 * folded their keys, and Contact, which has no key in the row.
 */
const MENU_PAGES = new Set(['about', ...SITE_PAGES.map((link) => link.page)]);

/** The package's links under the MORE menu's rule, each with its line. */
export const PACKAGE_LINKS = Object.freeze([
  Object.freeze({ label: 'Docs', href: '/docs', external: false, description: 'The API reference and guides.' }),
  Object.freeze({ label: 'GitHub', href: GITHUB_HREF, external: true, description: 'The source code.' }),
  Object.freeze({ label: 'npm', href: 'https://www.npmjs.com/package/paracosm', external: true, description: 'The package to install.' }),
]);

/** The visitor's state when a provider key saved in this browser pays for runs. */
export const OWN_KEYS = Object.freeze({ long: 'Your API key', short: 'Your key' });
/**
 * The visitor's state on a server that runs on its own keys: the status is
 * the key to Settings' API key form, so it reads as what it offers.
 */
export const SERVER_KEYS = Object.freeze({ long: 'Use your own key', short: 'Own key' });
/** The visitor's state once the hosted demo's free run for the day is used. */
export const NO_FREE_RUNS = Object.freeze({ long: 'Free demo: no run left today', short: 'No free run' });

/** The visitor's state for a positive count of free runs left today. */
export function freeRuns(remaining) {
  const runs = remaining === 1 ? 'run' : 'runs';
  return { long: `Free demo: ${remaining} ${runs} left today`, short: `${remaining} free ${runs}` };
}

/** Whether a state is one of the hosted demo's free-run states, which carry the status's second line. */
export function isFreeDemoState(state) {
  return !!state && /^Free demo: /.test(state.long);
}

/** Where the status leads: the demo's Settings, at the key field. */
export const STATUS_HREF = '/sim?tab=settings#key-openai';

/**
 * Where Settings keeps the visitor's provider keys: this tab's session
 * storage, and before that the browser's local storage, which the dashboard
 * moves into the tab when it opens (KEY_OVERRIDES_KEY in
 * src/dashboard/src/hooks/useLastLaunchConfig.ts).
 */
const KEY_OVERRIDES_KEY = 'paracosm:keyOverrides';

/** A provider key as the server reads one: a blank or masked (`sk-...`) value is no key. */
function isKey(value) {
  return typeof value === 'string' && value.trim() !== '' && !value.includes('...');
}

/**
 * Whether this browser holds an OpenAI or Anthropic key the visitor saved in
 * Settings, read as the dashboard reads it (hasSessionProviderKey). It reads
 * only whether a key is there, never its value; storage that throws or holds
 * JSON that does not parse holds no key.
 */
export function hasSavedProviderKey(win) {
  for (const area of ['sessionStorage', 'localStorage']) {
    try {
      const saved = JSON.parse(win[area].getItem(KEY_OVERRIDES_KEY) || 'null');
      if (saved && typeof saved === 'object' && (isKey(saved.openai) || isKey(saved.anthropic))) return true;
    } catch {
      // This storage holds no key the page can read.
    }
  }
  return false;
}

/** The three tabs the row shows as keys, in order. */
export const ROW_TABS = Object.freeze(['quickstart', 'sim', 'reports']);
/** The six sections the MORE menu holds, in order: About is the site's About page, listed while the row has folded its key. */
export const MENU_TABS = Object.freeze(['studio', 'viz', 'chat', 'library', 'settings', 'about']);

/** The fold steps, from wide to narrow. Step n hides what steps 1 to n name. */
export const FOLD_STEPS = Object.freeze(['sections', 'status-short', 'how', 'status', 'reports', 'watch', 'look', 'wordmark', 'github-word']);
const MAX_FOLD = FOLD_STEPS.length;

const BREATH_MS = 4500;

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

/** The name of the site page `page` is, About, FAQ or Contact, or null for any other page. */
function sitePageName(page) {
  if (page === 'about') return TAB_NAMES.about;
  const own = SITE_PAGES.find((link) => link.page === page);
  return own ? own.label : null;
}

/** Whether the row carries a key of its own for the site page `page`: About and FAQ do, Contact does not. */
function hasRowKey(page) {
  return SECTION_KEYS.some((section) => section.id === page);
}

/**
 * The label MORE shows: Docs on the docs; on the About, FAQ and Contact
 * pages the page's name while the row does not show the page's own key,
 * else More, since that key marks the page; the open section when it stands
 * in the menu, else More. `ownInRow` says whether the row shows the page's
 * own key; before the row is measured it shows every key.
 */
function moreLabelOf(page, current, ownInRow = true) {
  if (page === 'docs') return PACKAGE_LINKS[0].label;
  const own = sitePageName(page);
  if (own) return ownInRow && hasRowKey(page) ? HEADER_WORDS.more : own;
  if (page !== 'sim' || !current) return HEADER_WORDS.more;
  if (MENU_TABS.includes(current)) return TAB_NAMES[current];
  return HEADER_WORDS.more;
}

/**
 * Whether the status holds the width of the longest free-demo state: while
 * the state is unknown and while it is one of the hosted demo's, whose words
 * change as runs are spent. A payer's words (Your API key, Use your own key)
 * do not change that way and take their own width.
 */
function holdsWidth(state) {
  return !state || isFreeDemoState(state);
}

/**
 * The status's words. Two hidden copies of the longest state hold the row's
 * width while the state is unknown or one of the free demo's, so the fold
 * does not move as the count changes.
 * The words are a live region with no role of their own: a role such as
 * status would keep them out of the link's name.
 */
function statusInner(state) {
  const long = state ? state.long : '';
  const short = state ? state.short : '';
  return '<span class="sh-status-box">' +
    `<span class="sh-reserve sh-reserve-long" aria-hidden="true">${esc(NO_FREE_RUNS.long)}</span>` +
    `<span class="sh-reserve sh-reserve-short" aria-hidden="true">${esc(NO_FREE_RUNS.short)}</span>` +
    `<span class="sh-status-words" aria-live="polite" aria-atomic="true"><span class="sh-long">${esc(long)}</span><span class="sh-short">${esc(short)}</span></span>` +
    '</span>' +
    `<span class="sh-sr">${isFreeDemoState(state) ? ' ' + esc(HEADER_WORDS.statusLine) : ''}</span>`;
}

/**
 * The look a page opens in, set by an inline script in its head before
 * anything paints: a look the visitor saved with the switch (`paracosm-theme`)
 * wins on every page; with none saved the page follows the system's look. On
 * the docs (`page` is `docs`) TypeDoc's own saved look (`tsd-theme`) comes
 * between the two, and a saved look is copied to it, so TypeDoc keeps the
 * same one. The look switch below writes the same keys. The dashboard's
 * index.html runs the same rule from src/dashboard/src/theme/look.ts.
 */
export function siteLookScript(page) {
  const docs = page === 'docs';
  return '<script>(function(){var r=document.documentElement,s=null,t=null;' +
    "try{s=localStorage.getItem('paracosm-theme');" + (docs ? "t=localStorage.getItem('tsd-theme');" : '') + '}catch(e){}' +
    "if(s==='light'||s==='dark'){" + (docs ? "try{localStorage.setItem('tsd-theme',s)}catch(e){}" : '') + '}' +
    "else{s=(t==='light'||t==='dark')?t:(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark')}" +
    (docs ? 'r.dataset.theme=s;' : '') +
    "r.classList.toggle('light',s==='light');r.style.colorScheme=s;" +
    "var m=document.querySelector('meta[name=\"theme-color\"]');if(m)m.setAttribute('content',s==='light'?'#f0e6d2':'#0a0806');" +
    '})();</script>';
}

/** The skip link, the first stop of the tab order, placed before the header. */
export function siteSkipHtml(target) {
  return `<a class="sh-skip" href="#${esc(target)}">${esc(HEADER_WORDS.skip)}</a>`;
}

/**
 * The header's HTML. `page` is `landing`, `about`, `faq`, `contact`, `sim` or
 * `docs`; `current` is the dashboard's open tab on /sim; `status` the
 * visitor's state, or null while it is unknown.
 */
export function siteHeaderHtml(options) {
  const page = options.page;
  const current = page === 'sim' ? (options.current || 'quickstart') : null;
  const state = options.status || null;
  const moreLabel = moreLabelOf(page, current);
  const moreOpen = moreLabel !== HEADER_WORDS.more;
  const keys = ROW_TABS.map((tab) => {
    const extra = page === 'landing' && tab === 'quickstart' ? ' data-lp-demo="header"' : '';
    const here = current === tab ? ' aria-current="page"' : '';
    return `<a class="sh-key" data-tab="${tab}" data-fold-key="${tab}" href="${tabHref(tab)}"${here}${extra}><span class="sh-label">${esc(TAB_NAMES[tab])}</span></a>`;
  }).join('') + SECTION_KEYS.map((section) => {
    const here = page === section.id ? ' aria-current="page"' : '';
    return `<a class="sh-key" data-section="${section.id}" href="${sectionHref(page, section)}"${here}><span class="sh-label">${esc(section.label)}</span></a>`;
  }).join('');
  const more = `<button type="button" class="sh-key sh-more" aria-haspopup="menu" aria-expanded="false" aria-controls="sh-menu"` +
    (moreOpen ? ` aria-current="page" aria-label="${esc(moreLabel.toUpperCase())}"` : '') +
    `><span class="sh-label" data-more-label>${esc(moreLabel)}</span><span class="sh-caret" aria-hidden="true"></span></button>`;
  const how = page === 'sim'
    ? `<button type="button" class="sh-how" aria-expanded="false" aria-haspopup="dialog">${esc(HEADER_WORDS.howItWorks)}</button>`
    : `<a class="sh-how" href="${page === 'landing' ? '#how-it-works' : '/#how-it-works'}">${esc(HEADER_WORDS.howItWorks)}</a>`;
  return `<header class="sh-bar" role="banner" data-page="${page}"${current ? ` data-current="${current}"` : ''} data-fold="0">` +
    `<div class="sh-row" data-row="Header">` +
    `<a class="sh-home" href="/" aria-label="${esc(HEADER_WORDS.home)}">${markSvg()}` +
    `<span class="sh-wordmark" translate="no" aria-hidden="true">PARA<span class="sh-cosm" data-read-exception="wordmark">COSM</span></span></a>` +
    `<nav class="sh-nav" aria-label="${esc(HEADER_WORDS.sections)}">` +
    `<button type="button" class="sh-arrow sh-prev" aria-label="${esc(HEADER_WORDS.previous)}" hidden><span aria-hidden="true">‹</span></button>` +
    `<div class="sh-keys" data-fade-start data-fade-end>${keys}${more}</div>` +
    `<button type="button" class="sh-arrow sh-next" aria-label="${esc(HEADER_WORDS.next)}" hidden><span aria-hidden="true">›</span></button>` +
    `</nav>` +
    `<a class="sh-status" href="${STATUS_HREF}"${state ? '' : ' data-empty'}${holdsWidth(state) ? ' data-reserve' : ''}>${statusInner(state)}</a>` +
    how +
    `<span class="sh-slot" data-slot="actions"></span>` +
    `<a class="sh-github" href="${GITHUB_HREF}" target="_blank" rel="noopener noreferrer" aria-label="${esc(HEADER_WORDS.githubName)}">${githubMarkSvg()}` +
    `<span class="sh-github-word">${esc(HEADER_WORDS.github)}</span></a>` +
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
 * switch, the status, How it works, the skip link and the mark's breath.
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
  const moreText = more.querySelector('[data-more-label]');
  const menu = bar.querySelector('.sh-menu');
  const status = bar.querySelector('.sh-status');
  const how = bar.querySelector('.sh-how');
  const look = bar.querySelector('.sh-look');
  const note = bar.querySelector('.sh-look-note');
  const slot = bar.querySelector('.sh-slot');
  const github = bar.querySelector('.sh-github');
  const sections = Array.from(bar.querySelectorAll('.sh-key[data-section]'));
  // The row's key for the site page this is, About or FAQ; Contact and every other page have none.
  const ownKey = sections.find((link) => link.getAttribute('data-section') === page) || null;
  /** Whether the row shows the key of the section `id`. */
  const sectionInRow = (id) => sections.some((link) => link.getAttribute('data-section') === id && shown(link));
  const prev = bar.querySelector('.sh-prev');
  const next = bar.querySelector('.sh-next');
  const key = (tab) => bar.querySelector(`.sh-key[data-tab="${tab}"]`);

  let current = bar.getAttribute('data-current') || null;
  // Where MORE names the open page, the dashboard and the About, FAQ and
  // Contact pages, the name gives way to the word More on a row too narrow for it.
  const namesGiveWay = page === 'sim' || sitePageName(page) !== null;
  const longWords = status.querySelector('.sh-long')?.textContent || '';
  let state = longWords ? { long: longWords, short: status.querySelector('.sh-short')?.textContent || '' } : null;
  let fold = 0;
  let showing = '';
  let howAt = null;
  let open = false;
  let frame = 0;
  let noteTimer = 0;
  const cleanups = [];
  const listen = (target, type, fn, options) => {
    target.addEventListener(type, fn, options);
    cleanups.push(() => target.removeEventListener(type, fn, options));
  };

  // ------------------------------------------------------------ the fold

  /**
   * MORE names the open section when the row does not show its key: a menu
   * section, Reports or Watch once folded, or the About or FAQ page once the
   * row has folded its key.
   */
  function labelNow() {
    if (page === 'sim' && (current === 'reports' || current === 'sim') && !shown(key(current))) return TAB_NAMES[current];
    return moreLabelOf(page, current, ownKey !== null && shown(ownKey));
  }

  /**
   * Writes MORE's label. MORE is the open page's key while it holds the open
   * section; `plain` keeps the word More on it all the same, for a row too
   * narrow for the section's name.
   */
  function setMoreLabel(plain) {
    const named = labelNow();
    const label = plain && namesGiveWay ? HEADER_WORDS.more : named;
    moreText.textContent = label;
    if (named === HEADER_WORDS.more) more.removeAttribute('aria-current');
    else more.setAttribute('aria-current', 'page');
    if (label === HEADER_WORDS.more) more.removeAttribute('aria-label');
    else more.setAttribute('aria-label', label.toUpperCase());
  }

  /**
   * Whether the row holds its controls inside its padding. The row's
   * scrollWidth leaves out its end padding, so controls that run over that
   * padding to the window's edge (a run's actions in the row) read as
   * fitting by it alone: the controls' own edges are read too.
   */
  function fits() {
    if (row.scrollWidth > row.clientWidth + 1) return false;
    const box = row.getBoundingClientRect();
    const style = win.getComputedStyle(row);
    const start = box.left + parseFloat(style.paddingLeft);
    const end = box.right - parseFloat(style.paddingRight);
    for (const control of row.querySelectorAll(':scope > *, :scope > .sh-slot > *')) {
      if (!shown(control) || control.classList.contains('sh-slot')) continue;
      const edges = control.getBoundingClientRect();
      if (edges.left < start - 1 || edges.right > end + 1) return false;
    }
    return true;
  }

  /** Which of the controls MORE's menu can hold the row shows, as one word. */
  function rowShows() {
    return [status, how, key('reports'), key('sim'), look, sections[0]].map((element) => (shown(element) ? '1' : '0')).join('');
  }

  /** The key How it works stands for: its own where the row shows it, else MORE, whose menu holds it. */
  function howKey() {
    return shown(how) ? how : more;
  }

  /** Folds the row by steps until it fits, at MORE's name and then at the word More. */
  function foldToFit(plain) {
    for (let step = 0; step <= MAX_FOLD; step++) {
      bar.dataset.fold = String(step);
      fold = step;
      setMoreLabel(plain);
      if (fits()) return true;
    }
    return false;
  }

  function measure() {
    frame = 0;
    const before = fold;
    delete bar.dataset.scroll;
    // MORE's section name gives way to the word More before the keys scroll,
    // so no key is wider than the strip between the arrows.
    const fitted = foldToFit(false) || (namesGiveWay && labelNow() !== HEADER_WORDS.more && foldToFit(true));
    if (!fitted) {
      fold = MAX_FOLD;
      bar.dataset.fold = String(MAX_FOLD);
      setMoreLabel(true);
      bar.dataset.scroll = '';
    }
    updateArrows();
    bar.dataset.measured = '';
    // The window's width folds controls too, by the stylesheet alone: an open
    // menu built before the row changed would lack what the row now holds back.
    const now = rowShows();
    if (open && (fold !== before || now !== showing)) close(focusInMenu());
    showing = now;
    // The page keeps the key that How it works's card returns focus to.
    const howNow = howKey();
    if (howNow !== howAt) {
      howAt = howNow;
      hooks.onHowKey?.(howNow);
    }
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
    const here = current === tab || (tab === 'about' && page === 'about');
    return item('a', { href, 'data-tab': tab, 'aria-current': here ? 'page' : null }, TAB_NAMES[tab], line);
  }

  function build() {
    menu.textContent = '';
    if (state && !shown(status)) {
      menu.append(item('a', { href: STATUS_HREF, 'data-status': '' }, state.long, isFreeDemoState(state) ? HEADER_WORDS.statusLine : ''));
    }
    if (!shown(how)) {
      menu.append(page === 'sim'
        ? item('button', { type: 'button', 'data-how': '' }, HEADER_WORDS.howItWorks)
        : item('a', { href: how.getAttribute('href'), 'data-how': '' }, HEADER_WORDS.howItWorks));
    }
    // The folded tabs in the order the row folds them: Reports, then Watch.
    if (!shown(key('reports'))) menu.append(tabItem('reports'));
    if (!shown(key('sim'))) menu.append(tabItem('sim'));
    // The folded keys the menu does not list among its pages: Features. A
    // folded About or FAQ stands after Settings instead.
    for (const link of sections) {
      if (!shown(link) && !MENU_PAGES.has(link.getAttribute('data-section'))) {
        menu.append(item('a', { href: link.getAttribute('href'), 'data-section': link.getAttribute('data-section') }, link.textContent.trim()));
      }
    }
    // The look switch, where the row has folded it, names the look it switches to.
    if (!shown(look)) {
      menu.append(item('button', { type: 'button', 'data-look': '' }, lookNow() === 'dark' ? HEADER_WORDS.switchToLight : HEADER_WORDS.switchToDark));
    }
    const chat = hooks.showChat ? hooks.showChat() : true;
    // Each once: About and FAQ only while the row has folded their keys.
    for (const tab of MENU_TABS) {
      if (tab === 'chat' && !chat) continue;
      if (tab === 'about' && sectionInRow('about')) continue;
      menu.append(tabItem(tab, MORE_TAB_LINES[tab]));
    }
    // The FAQ and Contact pages, after About.
    for (const link of SITE_PAGES) {
      if (sectionInRow(link.page)) continue;
      menu.append(item('a', { href: link.href, 'aria-current': page === link.page ? 'page' : null }, link.label, link.description));
    }
    const rule = doc.createElement('div');
    rule.className = 'sh-rule';
    rule.setAttribute('role', 'separator');
    rule.setAttribute('aria-orientation', 'horizontal');
    menu.append(rule);
    for (const link of PACKAGE_LINKS) {
      // GitHub stands in the row at every width, its mark alone on a phone, so it is not listed again.
      if (link.href === GITHUB_HREF && shown(github)) continue;
      const here = page === 'docs' && link.href === '/docs' ? 'page' : null;
      menu.append(item('a', link.external
        ? { href: link.href, target: '_blank', rel: 'noopener noreferrer' }
        : { href: link.href, 'aria-current': here }, link.label, link.description));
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
    menu.style.top = top + 'px';
    menu.style.maxHeight = Math.max(160, win.innerHeight - top - 16) + 'px';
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

  /** What names a menu row across a rebuild: its address, its tab and whether it is How it works. */
  function rowKey(element) {
    return [element.getAttribute('href') || '', element.getAttribute('data-tab') || '', element.hasAttribute('data-how') ? 'how' : ''].join('|');
  }

  /** Builds the open menu again, as when the status changes, with focus on the same row. */
  function rebuild() {
    if (!open) return;
    const active = doc.activeElement;
    const kept = active && menu.contains(active) ? rowKey(active) : null;
    build();
    place();
    if (kept === null) return;
    const rows = Array.from(menu.querySelectorAll('[role="menuitem"]'));
    (rows.find((row) => rowKey(row) === kept) || rows[0])?.focus();
  }

  function openMenu() {
    hooks.onMenuOpen?.();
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
    if (chosen.hasAttribute('data-status') && !modified && hooks.onStatus) {
      event.preventDefault();
      close(true);
      hooks.onStatus();
      return;
    }
    if (chosen.hasAttribute('data-section')) {
      doc.dispatchEvent(new win.CustomEvent(SECTION_EVENT, { detail: { id: chosen.getAttribute('data-section') } }));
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
  const onPhoneChange = () => close(open && focusInMenu());
  phoneQuery.addEventListener('change', onPhoneChange);
  cleanups.push(() => phoneQuery.removeEventListener('change', onPhoneChange));
  listen(win, 'resize', place);
  listen(win, 'scroll', place, { passive: true, capture: true });

  // -------------------------------------------------------- keys and links

  listen(keysRow, 'click', (event) => {
    const link = event.target instanceof win.Element ? event.target.closest('a.sh-key[data-tab]') : null;
    if (!link || !hooks.onTab) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    hooks.onTab(link.getAttribute('data-tab'));
  });
  listen(status, 'click', (event) => {
    if (!hooks.onStatus || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    hooks.onStatus();
  });
  if (page === 'sim') listen(how, 'click', () => hooks.onHowItWorks?.(how));
  // A press of About, Features or FAQ in the row says which section it opens.
  listen(keysRow, 'click', (event) => {
    const link = event.target instanceof win.Element ? event.target.closest('a.sh-key[data-section]') : null;
    if (link) doc.dispatchEvent(new win.CustomEvent(SECTION_EVENT, { detail: { id: link.getAttribute('data-section') } }));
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

  // The page's root carries the breath too, so a mark elsewhere on the page
  // (the landing page's nameplate) breathes with the header's.
  if (!win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    bar.dataset.breathe = '';
    root.dataset.markBreathe = '';
    const rest = () => {
      delete bar.dataset.breathe;
      delete root.dataset.markBreathe;
    };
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
  measure();

  const handle = {
    more,
    how,
    slot,
    /** Updates the open tab, the visitor's state and How it works's state. */
    update(next) {
      let refold = false;
      let statusChanged = false;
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
      }
      if ('status' in next) {
        const value = next.status || null;
        if ((value && value.long) !== (state && state.long) || (value && value.short) !== (state && state.short)) {
          state = value;
          status.querySelector('.sh-long').textContent = state ? state.long : '';
          status.querySelector('.sh-short').textContent = state ? state.short : '';
          status.querySelector('.sh-sr').textContent = isFreeDemoState(state) ? ' ' + HEADER_WORDS.statusLine : '';
          if (state) status.removeAttribute('data-empty');
          else status.setAttribute('data-empty', '');
          status.toggleAttribute('data-reserve', holdsWidth(state));
          refold = true;
          statusChanged = true;
        }
      }
      if ('howOpen' in next && page === 'sim') how.setAttribute('aria-expanded', next.howOpen ? 'true' : 'false');
      if (refold) measure();
      // An open menu shows the new status, or drops it, at once.
      if (statusChanged) rebuild();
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

  // The server writes the status of the pages it serves whole (the landing
  // page, the docs) without the key a visitor saved in this browser, which
  // pays first, as on the dashboard. Read again when the browser shows the
  // page from its back-forward cache, after a visit to Settings; on the
  // hosted demo the free runs left are read again from the server then too,
  // since a run spent in the dashboard leaves the page's count behind.
  if (page !== 'sim') {
    let served = state;
    let reads = 0;
    const readKey = () => handle.update({ status: hasSavedProviderKey(win) ? OWN_KEYS : served });
    const readRuns = () => {
      if (!isFreeDemoState(served)) return;
      const read = ++reads;
      win.fetch('/rate-limit', { credentials: 'same-origin', cache: 'no-store' })
        .then((response) => (response.ok ? response.json() : null))
        .then((answer) => {
          // A newer read went out after this one: its answer stands, not this older one.
          if (read !== reads || !answer || typeof answer.remaining !== 'number') return;
          served = answer.remaining === 0 ? NO_FREE_RUNS : freeRuns(answer.remaining);
          readKey();
        })
        .catch(() => {
          // The count the page holds stands until the server answers.
        });
    };
    readKey();
    listen(win, 'pageshow', (event) => {
      if (!event.persisted) return;
      readKey();
      readRuns();
    });
  }

  return handle;
}
