/**
 * The dashboard's page as the server sends it.
 *
 * The dashboard's build is one page for every tab, and its script draws the
 * tab. So that a visitor never sees the page stand empty while the script
 * loads, the server writes into that page what is known before it runs:
 *
 * - the site's one header (assets/site-header.js) with the opening tab's key
 *   marked, the same header every other page carries, so a move from one of
 *   them leaves the header where it was;
 * - the opening tab's frame: its headings, its keys and quiet blocks in the
 *   boxes of what it waits for, which the build drew from the dashboard's own
 *   components (src/dashboard/src/shell/frames.tsx, vite.config.ts);
 * - the files of that tab's code, so the browser asks for them with the page
 *   and not after the page's script has run;
 * - the answers the tab reads first (`#boot-answers`), so its first drawing
 *   holds them (src/dashboard/src/earlyAnswers.ts).
 *
 * A build without the frames file, or a tab without a frame, gets the header
 * and the answers alone.
 *
 * @module paracosm/server/dashboard-page
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { siteHeaderHtml } from '../../assets/site-header.js';

/** The file the dashboard's build writes its tabs' frames and files into, beside its index.html. */
export const TAB_FRAMES_FILE = 'tab-frames.json';

/** The element the answers stand in; src/dashboard/src/earlyAnswers.ts reads it by this id. */
export const BOOT_ANSWERS_ID = 'boot-answers';

/** Where index.html takes the header, the frame and the answers. */
const HEADER_PLACE = '<!--dashboard:header-->';
const FRAME_PLACE = '<!--dashboard:frame-->';
const ANSWERS_PLACE = '<!--dashboard:answers-->';

/** The dashboard's tabs that a page can open on, by the name the address gives them. */
export const OPENING_TABS = ['quickstart', 'sim', 'viz', 'settings', 'reports', 'chat', 'library', 'studio'] as const;
export type OpeningTab = (typeof OPENING_TABS)[number];

/** What the build knows of the tabs: each frame's HTML by its name, and the files of each tab's code. */
export interface TabFrames {
  frames: Record<string, string>;
  files: Record<string, { scripts: string[]; styles: string[] }>;
}

const NO_FRAMES: TabFrames = { frames: {}, files: {} };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const names = (value: unknown): string[] => (Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string' && /^assets\/[\w.-]+$/.test(name)) : []);

/** Reads the frames file of the build in `distDir`; none for a build without one, or one that does not parse. */
export function readTabFrames(distDir: string): TabFrames {
  const path = resolve(distDir, TAB_FRAMES_FILE);
  if (!existsSync(path)) return NO_FRAMES;
  try {
    const read: unknown = JSON.parse(readFileSync(path, 'utf-8'));
    if (!isRecord(read)) return NO_FRAMES;
    const frames = Object.fromEntries(Object.entries(isRecord(read.frames) ? read.frames : {})
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
    const files = Object.fromEntries(Object.entries(isRecord(read.files) ? read.files : {}).filter(([, value]) => isRecord(value))
      .map(([tab, value]) => [tab, { scripts: names((value as Record<string, unknown>).scripts), styles: names((value as Record<string, unknown>).styles) }]));
    return { frames, files };
  } catch (err) {
    console.warn(`[dashboard] ${TAB_FRAMES_FILE} was not read; its pages open without a frame:`, err);
    return NO_FRAMES;
  }
}

/** The examples a digital twin's address can open its card on (`twin`), as twinExampleIn reads them (components/digital-twin/twinCardWords.ts). */
export const TWIN_EXAMPLES: readonly string[] = ['product-first-week', 't2d-glp1-protocol'];

/** Whether a run key's press (`start=1`) asks this address to start its run, which opens on Watch. */
function startsRun(query: URLSearchParams): boolean {
  return query.get('start') === '1' && query.get('make') !== 'twin' && !query.has('replay');
}

/**
 * The tab an address opens, by the dashboard's own rules
 * (src/dashboard/src/tab-routing.ts and main.tsx; dashboard-page.test.ts
 * holds the two together). A fragment never reaches the server, so an old
 * address that names its tab there opens on Run's frame.
 */
export function openingTab(url: URL): OpeningTab {
  const query = url.searchParams;
  const tab = query.get('tab');
  if (startsRun(query)) return 'sim';
  if (tab === 'settings' && query.get('focus') === 'run-settings') return 'quickstart';
  if (tab === 'branches') return 'studio';
  if (tab === 'log') return 'settings';
  return OPENING_TABS.find(name => name === tab) ?? 'quickstart';
}

/** What the server knows of a visitor's runs as it sends the page. */
export interface KnownRuns {
  /** Whether the server may hold a run for this visitor, live or finished. */
  run: boolean;
  /** Whether it keeps an earlier run of theirs, which the pages of no run offer. */
  last?: boolean;
  /** Whether the saved run the address names opens on a page of its own make: a digital twin's, or a run's of three leaders and more. */
  other?: boolean;
}

/**
 * The frame an address opens on: its tab's, or, after a colon, the page of
 * that tab the address or the visitor's having no run leads to.
 */
export function openingFrame(url: URL, { run, last = false, other = false }: KnownRuns): string {
  const query = url.searchParams;
  const tab = openingTab(url);
  const saved = Boolean(query.get('replay'));
  const empty = last ? 'empty:last' : 'empty';
  switch (tab) {
    case 'sim':
      // A run key's press shows its wait; one with a typed what-if (`prompt`) builds its scenario first.
      if (startsRun(query)) return query.get('prompt')?.trim() ? 'sim:building' : 'sim:starting';
      if (!saved && !run) return `sim:${empty}`;
      if (saved && other) return 'sim:other';
      // A run opens on its result where the address says so, else on the colony a phone was showing.
      return query.get('watchTurn') === 'end' ? 'sim:result' : query.get('watchPlace') === '2' ? 'sim:second' : 'sim';
    case 'reports':
      return saved || run ? tab : `reports:${empty}`;
    case 'viz':
      return saved || run ? tab : 'viz:empty';
    case 'studio':
      // As the tab itself reads it (studioOpens.ts): a request to edit a scenario comes before Branches.
      if (query.get('edit')?.trim()) return 'studio:scenario';
      if (query.get('tab') === 'branches' || query.get('sub') === 'branches') return 'studio:branches';
      return query.get('scenario') ? 'studio:scenario' : 'studio';
    case 'library':
      return query.get('runId') ? 'library:run' : query.get('view') === 'table' ? 'library:table' : 'library';
    case 'settings':
      return query.get('tab') === 'log' || query.get('sub') === 'log' ? 'settings:log' : 'settings';
    case 'quickstart':
      if (query.get('make') !== 'twin') return 'quickstart';
      return TWIN_EXAMPLES.includes(query.get('twin') ?? '') ? `quickstart:twin:${query.get('twin')}` : 'quickstart:twin';
    case 'chat':
      // An address that names a person opens on the conversation with them, as the panel reads it (readChatPlace, tab-routing.ts).
      return query.get('agent') ? 'chat:person' : 'chat';
    default:
      return tab;
  }
}

/**
 * Every frame of an address's page in the order they stand: its tab's, and
 * around it, where the address names a saved run, the line that says so and
 * the run's status line at the foot. Watch with no saved run brings the wait of
 * a launch too, which shows where the browser knows of one (index.html).
 */
export function openingFrames(url: URL, runs: KnownRuns): string[] {
  const frame = openingFrame(url, runs);
  const tab = openingTab(url);
  if (!url.searchParams.get('replay')) return tab === 'sim' && !startsRun(url.searchParams) ? [frame, 'launch'] : [frame];
  return [
    url.searchParams.get('instead') ? 'saved-line:instead' : 'saved-line',
    frame,
    'run-status',
  ];
}

/**
 * What stands in the place of the page of no run in a tab that knows of one
 * the server does not find by its cookie (index.html says which it is): the
 * wait for the run this tab holds, or for the digital twin it showed before a
 * reload, which opens again as the saved run it was kept as.
 */
export function nearFrames(url: URL): Record<'run' | 'twin', string[]> {
  const twin = new URL(url);
  twin.searchParams.set('replay', 'kept');
  return { run: [openingFrame(url, { run: true })], twin: openingFrames(twin, { run: true, other: true }) };
}

/** JSON that can stand in a script element: no `<` closes it, and no line separator breaks it. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/** What the server knows as it sends the page. */
export interface DashboardKnown {
  /** False when the server holds no run for this visitor; true when it does; absent when the address names a run of its own. */
  run?: boolean;
  /** Whether it keeps an earlier run of theirs, and whether the saved run the address names is no pair's ({@link KnownRuns}). */
  last?: boolean;
  other?: boolean;
  /** The first reads' answers by their address, as those addresses answer them. */
  answers: Record<string, unknown>;
}

/** The dashboard's page for `url`: the build's `html` with the header, the frame, the files and the answers written in. */
export function dashboardPageHtml(html: string, { frames, files }: TabFrames, url: URL, known: DashboardKnown): string {
  const tab = openingTab(url);
  const runs: KnownRuns = { run: known.run !== false, last: known.last, other: known.other };
  const drawn = (parts: string[]): string => parts.map(part => frames[part] ?? '').join('');
  const near = openingFrame(url, runs).includes(':empty')
    ? Object.entries(nearFrames(url)).map(([kind, parts]) => `<div data-near="${kind}">${drawn(parts)}</div>`).join('') : '';
  const frame = drawn(openingFrames(url, runs)) + near;
  // A press on another tab before the script has drawn stays on the saved run, as the dashboard's own header does.
  const replay = url.searchParams.get('replay');
  const { scripts, styles } = files[tab] ?? { scripts: [], styles: [] };
  const asked = [
    // The first drawing waits for the header and the frame, which stand over the answers.
    `<link rel="expect" href="#${BOOT_ANSWERS_ID}" blocking="render">`,
    ...scripts.map(file => `<link rel="modulepreload" crossorigin href="/${file}">`),
    ...styles.map(file => `<link rel="preload" as="style" crossorigin href="/${file}">`),
  ].join('');
  const answers = { ...known.answers, ...(known.run === undefined ? {} : { run: known.run }) };
  // Each piece goes in through a function: a `$` in it is its own and no pattern of replace().
  return html
    .replace(HEADER_PLACE, () => siteHeaderHtml({ page: 'sim', current: tab, ...(replay ? { keep: `replay=${encodeURIComponent(replay)}` } : {}) }))
    .replace(FRAME_PLACE, () => (frame ? `<section class="boot-frame" data-boot-frame inert aria-hidden="true">${frame}</section>` : ''))
    .replace(ANSWERS_PLACE, () => `<script type="application/json" id="${BOOT_ANSWERS_ID}">${scriptJson(answers)}</script>`)
    .replace('</head>', () => `${asked}</head>`);
}
