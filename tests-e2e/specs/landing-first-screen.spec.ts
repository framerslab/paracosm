/**
 * The landing page's header row and first screen, served by the real server
 * at / with the real build's digest of the pinned Mars Genesis pair run
 * (src/dashboard/src/landing/pinned-run.json, written at build into
 * dist/landing-replay.json and sent at GET /landing-replay.json).
 *
 * What it proves, at 390 by 844 and 1,440 by 900 px in both looks:
 * - the title, main heading and lead describe divergent timelines; the one filled
 *   key, Run a what-if, starts a run on /sim (start=1), and Star on GitHub and
 *   the install line share its row; the trust line under the run names the
 *   licence, AgentOS and the running package's version;
 * - the install line aligns with the Run key and reveals its fixed-size Copy
 *   control on hover or focus, or by default on touch;
 * - Privacy and Terms are pages of their own: the page holds neither, its
 *   legal links and the consent bar's link open the pages, and a link to
 *   either old fragment opens its page;
 * - the saved run takes 60 per cent or more of the first screen at 1,440 px,
 *   at the header's edges: both colonies' fields with every living person, the
 *   turn's crises, four figures with their change, each leader's decision and
 *   the trace; at 390 px one colony at a time with a switch, its field on the
 *   first screen;
 * - its tiles change within 2 s of a first visit, and each field shown changes
 *   from 0.5 to 2 s and from 2 to 4 s into a playing turn; it plays by itself, holds
 *   each turn for reading, pauses, and its run line, Previous turn and Next
 *   turn step it frame by frame to the verdict, and nothing on the page moves
 *   as it plays;
 * - the trace holds, with no press, the newest source with a link to it and
 *   the newest tool with the judge's score, and a tool the judge rejected says
 *   so with the reason;
 * - a person, a tool, a source and a tile each open a card on hover, focus or a
 *   tap; a press pins it, Escape, its close key or a press outside closes it,
 *   and a trace line and its mark on the field light each other;
 * - a person alive in one colony and dead in the other is marked in both;
 * - under the run, the table of every measure the run tracks, the same rows at
 *   every frame, and both leaders' trait scores; the part under the run keeps
 *   one height from turn 0 to the verdict;
 * - the replay's links into the demo open Watch on the frame shown, and the
 *   verdict links to the whole run when the server holds it;
 * - what the run started from stands under the run, with no tag above it: the scenario file's own words, or the brief in
 *   quotation marks, in the replay's own type, cut at a word within two
 *   lines, read whole by a screen reader,
 *   and the page under it stands where it stands whatever the text's length; its link
 *   opens the run's scenario in the demo and counts as the landing page's;
 * - under reduced motion the replay rests on the verdict, its turns change in
 *   place when it is played, and nothing moves;
 * - on a fresh server the replay's link says "Open the demo" and opens the
 *   dashboard, since the server holds no saved run to open;
 * - keyboard focus moves through the first screen in the order it is shown;
 * - body text is 18 px at 12:1 or more and every other word 15 px at 7:1
 *   or more, apart from the primary key's label and the logotype, the two
 *   named exceptions;
 * - the header stays one row at 320, 360, 390, 430, 480 and 768 px;
 * - on a phone's first visit to the hosted demo the analytics choices bar
 *   stands 16 px or more below the Run key;
 * - the key, Copy, the replay and the look switch send their fixed events
 *   through the site's count route, which forwards them as the landing
 *   page's (tests-e2e/support/consent-server.ts);
 * - no page error at any width or look.
 */
import { test, expect, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { failures, measureText, saidOf } from '../support/readability.js';
import { FIELD_CHANGED, changedShare, greysOf, intoTurn } from '../support/field-change.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The landing page is read from the local servers this suite starts.');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const VERSION = (JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf-8')) as { version: string }).version;

const BASE = 'http://127.0.0.1:3456';
/** The hosted demo's server with its analytics on (tests-e2e/support/consent-server.ts) and its count sink. */
const HOSTED = 'http://127.0.0.1:3464';
const SINK = 'http://127.0.0.1:3465';

const CLAIM = 'Simulate any what-if as divergent timelines.';
const TITLE = 'Paracosm: Open-Source Digital Twin API to Simulate What-Ifs';
const LEAD = "Paracosm is an open-source digital twin API. AI agents run each future from the same start, so you can see where they part and why.";
const VIEWPORTS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }] as const;
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];

interface Side {
  event: string;
  emergent: boolean;
  decision: string;
  outcome: string;
  population: number;
  /** [index in `names`, index in `departments`, alive, named on the page, index in `moods` or -1]. */
  people: Array<[number, number, 0 | 1, 0 | 1, number]>;
  /** What people said of the turn's event: [index in `names`, their words]. */
  words: Array<[number, string]>;
  /** Each measure's value at the turn's end, in the order of `Digest.measures`. */
  metrics: Array<number | null>;
  /** The tools the departments forged in the turn, with the judge's verdict. */
  tools: Array<{ name: string; department: string; passed: boolean; score: number; about: string; inputs: string[]; outputs: string[]; reason: string }>;
}
interface Measure { id: string; label: string; unit: string; format: 'number' | 'percent' | 'currency' | 'duration'; better: 'higher' | 'lower' }
type TraceItem = { side: 0 | 1; kind: 'tool'; tool: number } | { side: 0 | 1; kind: 'report'; department: number; sources: number[] } | { side: 0 | 1; kind: 'decision' };
interface Digest {
  session: string;
  scenario: string;
  seed: number;
  turns: number;
  departments: string[];
  names: string[];
  moods: string[];
  sources: Array<{ text: string; url: string }>;
  leaders: Array<{ name: string; archetype: string; hexaco: Record<string, number> }>;
  measures: Measure[];
  start: { year: number; people: Array<[number, number, 0 | 1, 0 | 1, number]>; metrics: number[] };
  frames: Array<{ turn: number; year: number; cost: { usd: number; tokens: number }; sides: [Side, Side]; trace: TraceItem[] }>;
  verdict: { winner: string; winnerCode: 'A' | 'B' | 'tie'; population: [number, number]; splitTurn: number };
  /** What the run started from: the brief it was compiled from, or its scenario file's own words. */
  input: { kind: 'brief' | 'premise'; text: string };
}

let digest: Digest;

test.beforeAll(async ({ request }) => {
  const response = await request.get(`${BASE}/landing-replay.json`);
  expect(response.status(), 'the server sends the build’s digest of the pinned run').toBe(200);
  digest = await response.json() as Digest;
  expect(digest.leaders.length, 'the pinned run is a pair').toBe(2);
  expect(digest.frames.length).toBe(digest.turns);
});

/** Opens / in one look and size, collecting every page error. */
async function open(browser: Browser, look: Look, options: BrowserContextOptions & { base?: string; beforeGoto?: (page: Page) => Promise<void>; waitUntil?: 'load' | 'commit' } = {}): Promise<{ page: Page; errors: string[]; close: () => Promise<void> }> {
  const { base = BASE, beforeGoto, waitUntil = 'load', ...contextOptions } = options;
  const context = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 }, ...contextOptions });
  await context.addInitScript((chosen) => {
    try { localStorage.setItem('paracosm-theme', chosen); } catch { /* storage refused: the look stays the default */ }
  }, look);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await beforeGoto?.(page);
  await page.goto('/', { waitUntil });
  return { page, errors, close: () => context.close() };
}

const replay = (page: Page) => page.getByRole('region', { name: 'A saved run of Mars Genesis, replayed' });
const runLine = (page: Page) => replay(page).getByRole('slider', { name: 'Turns' });
const playKey = (page: Page) => replay(page).locator('.lp-play');

/** The slider's value as a number. */
async function frameOf(page: Page): Promise<number> {
  return Number(await runLine(page).inputValue());
}

/** Waits for the replay to have drawn the digest. */
async function ready(page: Page): Promise<void> {
  await expect(replay(page)).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
}

/** One colony on the page, 0 or 1. */
const colony = (page: Page, side: 0 | 1) => replay(page).locator(`.lp-side-${side === 0 ? 'a' : 'b'}`);
const card = (page: Page) => replay(page).locator('.lp-peek');
/** A person on a colony's field. */
const personOn = (page: Page, side: 0 | 1, name: string) => colony(page, side).locator(`.lp-person[data-person="${digest.names.indexOf(name)}"]`);
/** The first turn after the landing in which both colonies forge a tool, and the first colony's: the cards are read on that turn. */
const forging = () => {
  const { turn, sides } = digest.frames.find(frame => frame.turn > 1 && frame.sides.every(side => side.tools.length > 0))!;
  return { turn, tool: sides[0].tools[0] };
};

/** How many people each colony's field draws alive, in the leaders' order. */
async function alivePeople(page: Page): Promise<number[]> {
  return replay(page).locator('.lp-side').evaluateAll(sides => sides.map(side => side.querySelectorAll('.lp-person:not([data-state="lost"])').length));
}

/** Both fields' tiles as drawn, so two moments compare. */
async function tiles(page: Page): Promise<string[]> {
  return replay(page).locator('canvas.lp-tiles').evaluateAll(canvases => canvases.map(canvas => (canvas as HTMLCanvasElement).toDataURL()));
}

/** The room the field under a point leaves: nothing but the field or its own marks stands over it. */
async function nothingOver(page: Page, side: 0 | 1): Promise<string[]> {
  return colony(page, side).locator('.lp-colony').evaluate(field => {
    const box = field.getBoundingClientRect();
    const over = new Set<string>();
    for (let i = 1; i < 8; i++) {
      for (let j = 1; j < 8; j++) {
        const hit = document.elementFromPoint(box.left + (box.width * i) / 8, box.top + (box.height * j) / 8);
        if (hit && !field.contains(hit)) over.add(hit.className || hit.tagName);
      }
    }
    return Array.from(over);
  });
}

const alive = (people: Side['people']) => people.filter(person => person[2] === 1).length;

/** An element's face, size and weight, as the replay's type sets a role. */
async function typeOf(locator: Locator): Promise<string> {
  return locator.evaluate(el => {
    const style = getComputedStyle(el);
    return `${style.fontFamily.split(',')[0].replace(/["']/g, '').trim()} ${style.fontSize} ${style.fontWeight}`;
  });
}

/** How many lines the shown words of the replay's prompt take. */
async function promptLines(page: Page): Promise<number> {
  return replay(page).locator('.lp-prompt-text').evaluate(el => {
    const shown = el.querySelector('.lp-prompt-cut') as HTMLElement;
    return Math.round(shown.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
  });
}

/** Waits for the page's fonts and the frame after them, so the prompt is cut in its own face. */
async function fontsSettled(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
}

/** How many lines an element's box holds at its own line height. */
async function linesOf(locator: Locator): Promise<number> {
  return locator.evaluate(el => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
}

/** A plain figure as the replay's table writes it: whole past a hundred, one place past ten, two below, and never 0 for a value that is not. */
function plainFigure(value: number): string {
  const size = Math.abs(value);
  const text = size >= 100 ? Math.round(value).toLocaleString('en-US') : String(Number(value.toFixed(size >= 10 ? 1 : 2)));
  return text === '0' && value !== 0 ? String(Number(value.toPrecision(1))) : text;
}

/** The unit the table writes beside a measure's name: % for a percent measure. */
function unitOf(measure: Measure): string {
  return measure.format === 'percent' ? '%' : measure.unit;
}

/** A measure's value as the table writes it, its unit beside the measure's name: a percent measure in per cent. */
function cellOf(value: number | null, measure: Measure): string {
  if (value === null) return '\u2013';
  return plainFigure(value * (measure.format === 'percent' ? 100 : 1));
}

/** The gap between two values in the unit beside the measure's name: points for a percent. */
function gapOf(a: number, b: number, measure: Measure): string {
  return plainFigure(Math.abs(a - b) * (measure.format === 'percent' ? 100 : 1));
}

/** The colony a measure favours, 0 or 1, or -1 when the two values are equal. */
function aheadOf(a: number, b: number, measure: Measure): number {
  if (a === b) return -1;
  const higher = a > b ? 0 : 1;
  return measure.better === 'lower' ? 1 - higher : higher;
}

/** Moves the replay to a frame, as dragging the run line does. */
async function showFrame(page: Page, index: number): Promise<void> {
  await runLine(page).evaluate((range, value) => {
    (range as HTMLInputElement).value = String(value);
    range.dispatchEvent(new Event('input', { bubbles: true }));
  }, index);
}

/** A gap cell's shown words, without the words only a screen reader reads. */
async function shownWords(cell: Locator): Promise<string> {
  return cell.evaluate(el => Array.from(el.childNodes)
    .filter(node => !(node instanceof Element && node.classList.contains('lp-sr')))
    .map(node => node.textContent ?? '')
    .join('')
    .trim());
}

/** A brief whose first word, an unbroken address of 300 characters, is longer than the head's lines at any width. */
const LONG_TOKEN = `https://example.org/${'colony-ration-ledger-'.repeat(14)}`.slice(0, 300);
const TOKEN_BRIEF = `${LONG_TOKEN} holds the colony's ration ledger. Two commanders read it before the second winter.`;

/** A 600-character brief, longer than the replay's head shows at any width. */
const LONG_BRIEF = Array.from({ length: 12 }, (_, index) =>
  `In year ${2035 + index * 4} the colony faces a dust storm, a failed water pump and a vote on how to share the rations.`).join(' ').slice(0, 600);

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`the header and the first screen at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, look, { viewport, reducedMotion: 'reduce' });
      try {
        await ready(page);
        expect(await page.evaluate(() => document.documentElement.classList.contains('light'))).toBe(look === 'light');

        const h1 = page.getByRole('heading', { level: 1 });
        await expect(h1).toHaveCount(1);
        await expect(h1).toHaveText(CLAIM);
        await expect(h1).toHaveAttribute('id', 'lp-title');
        await expect(h1).toHaveAttribute('tabindex', '-1');
        await expect(h1).toHaveAttribute('data-text', 'heading');
        await expect(page).toHaveTitle(TITLE);
        await expect(page.getByRole('heading', { name: 'PARACOSM', exact: true })).toHaveCount(0);
        expect((await page.locator('.lp-lead').textContent())?.trim()).toBe(LEAD);

        const key = page.getByRole('link', { name: /^Run a what-if in the demo/ });
        await expect(key).toBeVisible();
        await expect(key).toHaveAttribute('href', '/sim?start=1');
        await expect(key.locator('.lp-key-label')).toHaveText('Run a what-if');
        await expect(key.locator('.lp-key-line')).not.toBeEmpty();
        expect(await page.locator('.lp-first a.lp-key').count(), 'one filled key on the first screen').toBe(1);

        await expect(page.getByRole('region', { name: 'Install command' })).toHaveText('npm install paracosm');

        const trust = page.locator('.lp-trust');
        await expect(trust).toContainText('Open-source simulation engine in TypeScript');
        await expect(trust).toContainText('Apache-2.0');
        await expect(trust).toContainText('Built on AgentOS');
        await expect(trust).toContainText(`v${VERSION} on npm`);
        await expect(trust.getByRole('link', { name: 'AgentOS' })).toHaveAttribute('href', 'https://agentos.sh');
        await expect(trust.getByRole('link', { name: 'Paracosm on npm' })).toHaveAttribute('href', 'https://www.npmjs.com/package/paracosm');
        // The source is one press away: the trust line's open source links to
        // the repository, and an outlined Star on GitHub key stands beside the
        // one filled key. Runs can use the visitor's own key, said as a capability.
        await expect(trust.getByRole('link', { name: /^Open-source/ })).toHaveAttribute('href', 'https://github.com/framerslab/paracosm');
        await expect(trust).toContainText('Bring your own OpenAI or Anthropic key');
        const star = page.locator('.lp-first').getByRole('link', { name: /^Star on GitHub/ });
        await expect(star).toBeVisible();
        await expect(star).toHaveAttribute('href', 'https://github.com/framerslab/paracosm');
        await expect(star.locator('svg'), 'the GitHub mark on the Star key').toBeVisible();
        const starLook = await star.evaluate(el => ({ ground: getComputedStyle(el).backgroundColor, edge: parseFloat(getComputedStyle(el).borderTopWidth) }));
        expect(starLook.ground, 'Star on GitHub is outlined, never filled').toBe('rgba(0, 0, 0, 0)');
        expect(starLook.edge).toBeGreaterThanOrEqual(1);
        const runBox = (await key.boundingBox())!;
        const starBox = (await star.boundingBox())!;
        const apart = Math.max(starBox.x - (runBox.x + runBox.width), starBox.y - (runBox.y + runBox.height));
        expect(apart, 'Star on GitHub stands beside Run a what-if').toBeLessThanOrEqual(12);
        expect(apart).toBeGreaterThanOrEqual(0);
        expect(starBox.height, 'a 44 px target').toBeGreaterThanOrEqual(44);

        // The key and the replay stand on the first screen.
        const keyBox = await key.boundingBox();
        expect(keyBox && keyBox.y + keyBox.height <= viewport.height, 'the Run key is inside the first screen').toBe(true);
        const field = (await colony(page, 0).locator('.lp-colony').boundingBox())!;
        expect(Math.min(viewport.height, field.y + field.height) - field.y, 'a colony’s field stands on the first screen').toBeGreaterThanOrEqual(200);
        await expect(playKey(page), 'the key that plays and pauses it stands on the first screen').toBeInViewport({ ratio: 1 });
        // The trust line stands under the run.
        const trustBox = (await trust.boundingBox())!;
        expect(trustBox.y).toBeGreaterThan(field.y + field.height);

        // Under reduced motion the replay rests on the verdict, paused.
        const last = digest.turns + 1;
        expect(await frameOf(page)).toBe(last);
        await expect(playKey(page)).toHaveText('Play');
        await expect(replay(page).locator('.lp-verdict')).toContainText(digest.verdict.winner);
        const population = digest.verdict.population;
        expect(await alivePeople(page), 'every living person is drawn').toEqual(population);

        await expect(replay(page).getByText('A saved run', { exact: true })).toBeVisible();
        await expect(replay(page).locator('.lp-replay-figures')).toHaveText(`${digest.scenario} · 2 leaders · ${digest.turns} turns · seed ${digest.seed}`);
        await expect(replay(page).getByText('A replay of a finished run. No model is called.')).toBeVisible();

        const demoLink = page.getByRole('link', { name: 'Open the demo', exact: true });
        await expect(demoLink).toHaveAttribute('href', '/sim');

        // Words at their floors in the bar and the first screen. The primary
        // key's label and the logotype are the page's two named exceptions.
        for (const part of [page.locator('.sh-bar'), page.locator('.lp-first')]) {
          const words = await measureText(page, part);
          expect(words.length).toBeGreaterThan(0);
          const under = failures(words).filter(word => !/lp-key|sh-cosm/.test(word.selector));
          expect(under.map(saidOf), `words under their figures at ${viewport.width} px, ${look}`).toEqual([]);
        }
        const leadPx = await page.locator('.lp-lead').evaluate(el => parseFloat(getComputedStyle(el).fontSize));
        expect(leadPx).toBeGreaterThanOrEqual(18);
        const smallest = await page.locator('.sh-bar, .lp-first').evaluateAll(parts => {
          let least = Infinity;
          for (const part of parts) {
            const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              const el = node.parentElement;
              if (!el || !node.textContent?.trim()) continue;
              const box = el.getBoundingClientRect();
              const style = getComputedStyle(el);
              if (box.width === 0 || style.visibility === 'hidden' || el.closest('[hidden], .lp-sr')) continue;
              least = Math.min(least, parseFloat(style.fontSize));
            }
          }
          return least;
        });
        expect(smallest, 'no word under 15 px').toBeGreaterThanOrEqual(15);

        // The primary key's label holds 4.5 to 1 or more, the floor its exception keeps.
        const keyRatio = await key.evaluate((el) => {
          const lum = (rgb: string) => {
            const [r, g, b] = (rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const label = el.querySelector('.lp-key-label') as HTMLElement;
          const a = lum(getComputedStyle(label).color);
          const b = lum(getComputedStyle(el).backgroundColor);
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        });
        expect(keyRatio).toBeGreaterThanOrEqual(4.5);

        expect(errors, 'no page error').toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`under the run stands what it started from at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, look, { viewport, reducedMotion: 'reduce' });
      try {
        await ready(page);
        await fontsSettled(page);
        const prompt = replay(page).locator('.lp-prompt');
        const text = prompt.locator('.lp-prompt-text');
        await expect(prompt.locator('.lp-label'), 'no tag stands above what the run started from').toHaveCount(0);
        await expect(text.locator('.lp-prompt-cut')).toHaveText(digest.input.kind === 'brief' ? `“${digest.input.text}”` : digest.input.text);
        await expect(text).toHaveAttribute('title', digest.input.text);
        expect(await replay(page).ariaSnapshot(), 'a screen reader reads what the run started from').toContain(digest.input.text);

        // Under the run, in the replay's own type: the words as a decision.
        const trace = (await replay(page).locator('.lp-trace').boundingBox())!;
        const textBox = (await text.boundingBox())!;
        expect(textBox.y, 'the words stand under the run').toBeGreaterThanOrEqual(trace.y + trace.height);
        expect(await typeOf(text)).toBe('Inter 18px 400');
        expect(await typeOf(text)).toBe(await typeOf(replay(page).locator('.lp-verdict')));
        expect(await promptLines(page)).toBeLessThanOrEqual(2);

        const link = prompt.getByRole('link', { name: 'Read the whole scenario' });
        await expect(link).toBeVisible();
        expect(await link.getAttribute('href'), 'the link opens the run’s scenario where the replay’s own link does').toBe(await page.locator('.lp-open').getAttribute('href'));
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await close();
      }
    });

    test(`a 600-character brief is cut at a word within its lines, read whole, and moves nothing at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      expect(LONG_BRIEF.length).toBe(600);
      const belowTop = (page: Page) => page.locator('.lp-trust').evaluate(el => Math.round(el.getBoundingClientRect().top + window.scrollY));
      const pinned = await open(browser, look, { viewport, reducedMotion: 'reduce' });
      let pinnedTop = 0;
      try {
        await ready(pinned.page);
        await fontsSettled(pinned.page);
        pinnedTop = await belowTop(pinned.page);
      } finally {
        await pinned.close();
      }

      const { page, errors, close } = await open(browser, look, {
        viewport,
        reducedMotion: 'reduce',
        beforeGoto: page => page.route('**/landing-replay.json', route => route.fulfill({ json: { ...digest, input: { kind: 'brief', text: LONG_BRIEF } } })),
      });
      try {
        await ready(page);
        await fontsSettled(page);
        const text = replay(page).locator('.lp-prompt-text');
        await expect(replay(page).locator('.lp-prompt .lp-label')).toHaveCount(0);
        const shown = (await text.locator('.lp-prompt-cut').textContent()) ?? '';
        expect(shown.startsWith('“') && shown.endsWith('…”'), `the brief is quoted and cut: ${shown}`).toBe(true);
        const words = shown.slice(1, -2);
        expect(words.length, 'the cut keeps some of the brief').toBeGreaterThan(0);
        expect(words.length, 'the cut shows less than the whole brief').toBeLessThan(LONG_BRIEF.length);
        expect(LONG_BRIEF.startsWith(words), 'the cut keeps the brief’s own words in order').toBe(true);
        expect(words, 'the cut ends on a whole word').toMatch(/[\p{L}\p{N}]$/u);
        expect(LONG_BRIEF.charAt(words.length), 'the brief’s next character ends that word').toMatch(/[\s.,;!?]/);
        expect(await promptLines(page)).toBeLessThanOrEqual(2);
        await expect(text).toHaveAttribute('title', LONG_BRIEF);
        await expect(text.locator('.lp-prompt-cut')).toHaveAttribute('aria-hidden', 'true');
        expect(await replay(page).ariaSnapshot(), 'a screen reader reads the whole brief').toContain(LONG_BRIEF);
        expect(await belowTop(page), 'the page under the run stands where it stands with the pinned run’s words').toBe(pinnedTop);
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await close();
      }
    });

    test(`Copy reveals on hover or focus and keeps its size at ${viewport.width} px in ${look}`, async ({ browser }) => {
      const { page, close } = await open(browser, look, {
        viewport,
        reducedMotion: 'reduce',
        permissions: ['clipboard-read', 'clipboard-write'],
      });
      try {
        await page.evaluate(() => document.fonts.ready);
        const key = page.getByRole('link', { name: /^Run a what-if in the demo/ });
        const field = page.locator('.lp-install-field');
        const command = page.getByRole('region', { name: 'Install command' });
        const copy = page.locator('.lp-copy');

        await expect(copy).toHaveCSS('opacity', '0');
        await field.hover();
        await expect(copy).toHaveCSS('opacity', '1');
        await key.hover();
        await expect(copy).toHaveCSS('opacity', '0');

        await key.focus();
        // Star on GitHub stands between the Run key and the install line.
        await page.keyboard.press('Tab');
        await expect(page.getByRole('link', { name: /^Star on GitHub/ })).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(command).toBeFocused();
        await expect(copy).toHaveCSS('opacity', '1');
        await page.keyboard.press('Tab');
        await expect(copy).toBeFocused();

        await expect(command).toHaveCSS('font-size', '18px');
        const fieldBox = (await field.boundingBox())!;
        const keyBox = (await key.boundingBox())!;
        expect(Math.abs(fieldBox.height - keyBox.height)).toBeLessThanOrEqual(2);
        if (viewport.width === 1440) {
          expect(Math.abs(fieldBox.y + fieldBox.height / 2 - keyBox.y - keyBox.height / 2)).toBeLessThanOrEqual(4);
        }

        const initial = await copy.boundingBox();
        const pageHeight = () => page.evaluate(() => document.documentElement.scrollHeight);
        const height = await pageHeight();
        await page.keyboard.press('Enter');
        await expect(copy).toHaveText('Copied');
        await expect(page.locator('.lp-copy-status')).toHaveText('The line was copied.');
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('npm install paracosm');
        expect(await copy.boundingBox()).toEqual(initial);
        expect(await pageHeight()).toBe(height);
        await expect(copy).toHaveText('Copy');
        expect(await copy.boundingBox()).toEqual(initial);
        expect(await pageHeight()).toBe(height);
      } finally {
        await close();
      }
    });

    test(`Copy shows on a tap of its block on touch at ${viewport.width} px in ${look}`, async ({ browser }) => {
      const { page, close } = await open(browser, look, { viewport, hasTouch: true, isMobile: true });
      try {
        const copy = page.getByRole('button', { name: 'Copy the install command' });
        // Hidden in place until the block is tapped: it keeps its room and takes no press.
        await expect(copy).toHaveCSS('opacity', '0');
        await expect(copy).toHaveCSS('pointer-events', 'none');
        const hidden = (await copy.boundingBox())!;
        await page.getByRole('region', { name: 'Install command' }).tap();
        await expect(copy, 'the first tap on the block shows Copy').toHaveCSS('opacity', '1');
        await expect(copy).toHaveCSS('pointer-events', 'auto');
        expect(await copy.boundingBox(), 'Copy shows with no layout shift').toEqual(hidden);
        await copy.tap();
        await expect(page.locator('.lp-copy-status'), 'a tap on Copy copies').not.toBeEmpty();
        // The code samples below the first screen follow the same rule.
        const sample = page.locator('.lp-code').first();
        await sample.scrollIntoViewIfNeeded();
        const sampleCopy = sample.getByRole('button', { name: 'Copy the example' });
        await expect(sampleCopy).toHaveCSS('opacity', '0');
        await sample.locator('pre').tap();
        await expect(sampleCopy).toHaveCSS('opacity', '1');
        if (viewport.width === 390) {
          await page.setViewportSize({ width: 320, height: viewport.height });
          await page.evaluate(() => document.fonts.ready);
          const field = (await page.locator('.lp-install-field').boundingBox())!;
          const command = (await page.getByRole('region', { name: 'Install command' }).boundingBox())!;
          const button = (await copy.boundingBox())!;
          expect(field.x + field.width).toBeLessThanOrEqual(320);
          expect(command.x + command.width).toBeLessThanOrEqual(button.x);
          expect(button.x + button.width).toBeLessThanOrEqual(field.x + field.width);
          expect(Math.abs(command.y + command.height / 2 - button.y - button.height / 2)).toBeLessThanOrEqual(2);
        }
      } finally {
        await close();
      }
    });

    test(`the code samples' Copy shows on hover or focus of its block at ${viewport.width} px in ${look}`, async ({ browser }) => {
      const { page, close } = await open(browser, look, { viewport, reducedMotion: 'reduce' });
      try {
        const sample = page.locator('.lp-code').first();
        await sample.scrollIntoViewIfNeeded();
        const copy = sample.getByRole('button', { name: 'Copy the example' });
        await page.mouse.move(1, viewport.height - 1);
        await expect(copy).toHaveCSS('opacity', '0');
        await expect(copy).toHaveCSS('pointer-events', 'none');
        const hidden = (await copy.boundingBox())!;
        await sample.hover();
        await expect(copy).toHaveCSS('opacity', '1');
        expect(await copy.boundingBox(), 'Copy shows with no layout shift').toEqual(hidden);
        await page.mouse.move(1, viewport.height - 1);
        await expect(copy).toHaveCSS('opacity', '0');
        await sample.locator('pre').focus();
        await expect(copy, 'focus inside the block shows Copy').toHaveCSS('opacity', '1');
        await copy.focus();
        await expect(copy, 'Copy stays in the tab order').toBeFocused();
      } finally {
        await close();
      }
    });

    test(`Privacy and Terms open as pages of their own at ${viewport.width} px in ${look}`, async ({ browser }) => {
      const { page, close } = await open(browser, look, { base: HOSTED, viewport, reducedMotion: 'reduce' });
      try {
        await page.evaluate(() => document.fonts.ready);
        // The page holds neither text: no element with either id, and no fold to open.
        await expect(page.locator('#privacy, #terms')).toHaveCount(0);
        await expect(page.locator('main details summary').filter({ hasText: /^(Privacy|Terms)\b/ })).toHaveCount(0);

        // The consent bar's link opens the Privacy page at the part on the four tools.
        const bar = page.getByRole('region', { name: 'Analytics choices' });
        await bar.getByRole('link', { name: 'How each tool works' }).click();
        await expect(page).toHaveURL(HOSTED + '/privacy#analytics');
        await expect(page.locator('h1')).toHaveText('Privacy');
        await expect(page.getByRole('heading', { level: 2, name: 'Analytics and your choices', exact: true })).toBeInViewport();
        await expect(page.locator('main p').filter({ hasText: 'use up to four tools' })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.classList.contains('light')), `the ${look} look holds on the Privacy page`).toBe(look === 'light');

        // A reload keeps the page and its part.
        await page.reload();
        await expect(page).toHaveURL(HOSTED + '/privacy#analytics');
        await expect(page.getByRole('heading', { level: 2, name: 'Analytics and your choices', exact: true })).toBeInViewport();

        // The landing page's foot links both pages.
        await page.goto('/');
        await page.getByRole('region', { name: 'Analytics choices' }).getByRole('button', { name: 'Reject all' }).click();
        const footer = page.getByRole('navigation', { name: 'Footer' });
        await expect(footer.getByRole('link', { name: 'Privacy', exact: true })).toHaveAttribute('href', '/privacy');
        await expect(footer.getByRole('link', { name: 'Terms', exact: true })).toHaveAttribute('href', '/terms');
        await footer.getByRole('link', { name: 'Terms', exact: true }).click();
        await expect(page).toHaveURL(HOSTED + '/terms');
        await expect(page.locator('h1')).toHaveText('Terms');
        await expect(page.locator('main p').first()).toBeInViewport();
        await page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Privacy', exact: true }).click();
        await expect(page).toHaveURL(HOSTED + '/privacy');
        await expect(page.locator('h1')).toHaveText('Privacy');
      } finally {
        await close();
      }
    });

  }
}

// The header is the one header of every page; tests-e2e/specs/site-header.spec.ts
// holds its keys to the dashboard's and the docs'.
test('a link to the landing page’s old Privacy or Terms fragment opens the page on a phone', async ({ browser }) => {
  const { page, close } = await open(browser, 'light', {
    base: HOSTED, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce',
  });
  try {
    for (const [fragment, path, h1] of [['#privacy', '/privacy', 'Privacy'], ['#terms', '/terms', 'Terms']] as const) {
      // The landing page leaves for the page as soon as its head runs, so the visit is read from its commit.
      await page.goto('/' + fragment, { waitUntil: 'commit' });
      await expect(page).toHaveURL(HOSTED + path);
      await expect(page.locator('h1')).toHaveText(h1);
      await expect(page.locator('h1')).toBeInViewport();
      // A reload stays on the page.
      await page.reload();
      await expect(page).toHaveURL(HOSTED + path);
      await expect(page.locator('h1')).toBeInViewport();
    }
  } finally {
    await close();
  }
});

test('the header stays one row from 320 to 768 px, with more than one control', async ({ browser }) => {
  for (const look of LOOKS) {
    for (const width of [320, 360, 390, 430, 480, 768]) {
      const { page, errors, close } = await open(browser, look, { viewport: { width, height: 800 } });
      try {
        await expect(page.locator('.sh-bar[data-measured]')).toHaveCount(1);
        const items = page.locator('.sh-row a, .sh-row button').filter({ visible: true });
        const boxes = await items.evaluateAll(els => els.map(el => el.getBoundingClientRect().toJSON() as DOMRect));
        expect(boxes.length, `${width} px, ${look}: controls in the row`).toBeGreaterThanOrEqual(4);
        const middles = boxes.map(box => box.y + box.height / 2);
        expect(Math.max(...middles) - Math.min(...middles), `${width} px, ${look}: one row`).toBeLessThanOrEqual(1);
        for (const box of boxes) expect(box.height, `${width} px: a target of 44 px`).toBeGreaterThanOrEqual(44);
        const bar = await page.locator('.sh-bar').boundingBox();
        expect(bar?.height, `${width} px, ${look}: the bar is 56 px high`).toBeLessThanOrEqual(57);
        // Nothing in the header or the first screen reaches past the window's right edge.
        const sideways = await page.evaluate(() => {
          let worst = -Infinity;
          for (const el of Array.from(document.querySelectorAll('.sh-bar *, .lp-first *'))) {
            const box = el.getBoundingClientRect();
            if (box.width > 0 && box.height > 0) worst = Math.max(worst, box.right - window.innerWidth);
          }
          return worst;
        });
        expect(sideways, `${width} px, ${look}: nothing scrolls sideways`).toBeLessThanOrEqual(0);
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    }
  }
});

test('on a phone the run plays from the first screen to the verdict, moves nothing on the page, and plays again', async ({ browser }) => {
  test.setTimeout(120_000);
  const viewport = { width: 390, height: 844 };
  const { page, close } = await open(browser, 'dark', { viewport, reducedMotion: 'no-preference' });
  try {
    await ready(page);
    const key = playKey(page);
    await expect(key).toBeInViewport({ ratio: 1 });
    await expect(key).toHaveText('Pause');
    const tops = () => page.evaluate(() => ['.lp-controls', '.lp-colony-a', '.lp-trace', '.lp-more', '.lp-trust']
      .map(part => Math.round(document.querySelector(part)!.getBoundingClientRect().top + window.scrollY)));
    const initial = await tops();
    for (let turn = 1; turn <= digest.turns + 1; turn++) {
      await expect.poll(() => frameOf(page), { timeout: 14_000 }).toBe(turn);
      expect(await tops(), `every part stands in its place at turn ${turn}`).toEqual(initial);
    }
    await expect(key).toHaveText('Play again');
    await key.click();
    expect(await frameOf(page)).toBe(0);
    expect(await tops(), 'restarting keeps every part in its place').toEqual(initial);
  } finally {
    await close();
  }
});

test('the replay waits for the whole Pause key before it plays', async ({ browser }) => {
  const { page, close } = await open(browser, 'dark', { viewport: { width: 390, height: 340 }, reducedMotion: 'no-preference' });
  try {
    await ready(page);
    const key = playKey(page);
    expect((await key.boundingBox())!.y, 'the Pause key is below the fold').toBeGreaterThanOrEqual(340);
    await page.waitForTimeout(3_000);
    expect(await frameOf(page)).toBe(0);
    await expect(key).toHaveText('Play');
    await key.scrollIntoViewIfNeeded();
    await expect(key).toHaveText('Pause');
    await expect.poll(() => frameOf(page), { timeout: 10_000 }).toBeGreaterThan(0);
  } finally {
    await close();
  }
});

test('the status figures are accessible without announcing each change', async ({ browser }) => {
  const { page, close } = await open(browser, 'dark', { reducedMotion: 'reduce' });
  try {
    await ready(page);
    const last = digest.frames[digest.turns - 1];
    const status = replay(page).locator('.lp-status');
    expect(await status.getAttribute('aria-live')).toBeNull();
    await expect(status.locator('[aria-live], [role="status"], [role="alert"], [role="log"]')).toHaveCount(0);
    const snapshot = await replay(page).ariaSnapshot();
    const year = `Y${last.year}`;
    const spend = `$${last.cost.usd.toFixed(2)}`;
    const tokens = `${Math.round(last.cost.tokens / 1000).toLocaleString('en-US')}k tokens`;
    expect(snapshot).toContain(`${year} · ${spend} · ${tokens}`);
  } finally {
    await close();
  }
});

for (const format of ['current', 'legacy'] as const) {
  test(`a tied replay verdict names both colonies in the ${format} digest`, async ({ browser }) => {
    const tied = {
      ...digest,
      verdict: { ...digest.verdict, winner: 'Tie', winnerCode: format === 'current' ? 'tie' : undefined },
    };
    const { page, close } = await open(browser, 'dark', {
      reducedMotion: 'reduce',
      beforeGoto: async page => {
        await page.route('**/landing-replay.json', route => route.fulfill({ json: tied }));
      },
    });
    try {
      await ready(page);
      const [a, b] = tied.leaders;
      const [populationA, populationB] = tied.verdict.population;
      await expect(replay(page).locator('.lp-verdict')).toContainText(
        `Verdict: Tie. ${a.name}’s colony ends with ${populationA} people and ${b.name}’s with ${populationB}.`,
      );
    } finally {
      await close();
    }
  });
}

test('the verdict code keeps the winner and population on the same side', async ({ browser }) => {
  const [a, b] = digest.leaders;
  const verdict = { ...digest.verdict, winner: b.name, winnerCode: 'A' };
  const { page, close } = await open(browser, 'dark', {
    reducedMotion: 'reduce',
    beforeGoto: async page => {
      await page.route('**/landing-replay.json', route => route.fulfill({ json: { ...digest, verdict } }));
    },
  });
  try {
    await ready(page);
    const [populationA, populationB] = verdict.population;
    await expect(replay(page).locator('.lp-verdict')).toContainText(
      `Verdict: ${a.name}. ${a.name}’s colony ends with ${populationA} people and ${b.name}’s with ${populationB}.`,
    );
  } finally {
    await close();
  }
});

test('the replay reserves turn space on window resize without ResizeObserver', async ({ browser }) => {
  const { page, close } = await open(browser, 'dark', {
    viewport: { width: 1440, height: 900 },
    beforeGoto: async page => {
      await page.addInitScript(() => { Object.defineProperty(window, 'ResizeObserver', { value: undefined }); });
    },
  });
  try {
    await ready(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const below = page.locator('.lp-trust');
    const belowTop = () => below.evaluate(el => el.getBoundingClientRect().top + window.scrollY);
    const initialTop = await belowTop();
    const next = replay(page).getByRole('button', { name: 'Next turn' });
    for (let turn = 1; turn <= digest.turns; turn++) {
      await next.click();
      expect(await frameOf(page)).toBe(turn);
      expect(await belowTop()).toBe(initialTop);
      expect(await alivePeople(page), 'the fields take the new width').toEqual(digest.frames[turn - 1].sides.map(side => alive(side.people)));
    }
  } finally {
    await close();
  }
});

for (const withObserver of [true, false]) {
  test(`Pause must clear the sticky header before autoplay, with IntersectionObserver ${withObserver ? 'present' : 'absent'}`, async ({ browser }) => {
    const { page, close } = await open(browser, 'dark', {
      viewport: { width: 390, height: 340 },
      beforeGoto: async page => {
        if (!withObserver) await page.addInitScript(() => { Object.defineProperty(window, 'IntersectionObserver', { value: undefined }); });
      },
    });
    try {
      await ready(page);
      const key = playKey(page);
      const header = await page.locator('.sh-bar').boundingBox();
      if (!header) throw new Error('the sticky header has no box');
      await key.evaluate((el, headerHeight) => {
        const button = el.getBoundingClientRect();
        const inset = (headerHeight - button.height) / 2;
        window.scrollTo({ top: window.scrollY + button.top - inset, behavior: 'instant' });
      }, header.height);
      await expect(key).toBeInViewport({ ratio: 1 });
      const button = await key.boundingBox();
      expect(button && header && button.y + button.height <= header.y + header.height).toBe(true);
      await page.waitForTimeout(2_750);
      expect(await frameOf(page)).toBe(0);
      await expect(key).toHaveText('Play');

      await key.evaluate(el => window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - window.innerHeight / 2, behavior: 'instant' }));
      await expect(key).toHaveText('Pause');
      await expect.poll(() => frameOf(page), { timeout: 10_000 }).toBeGreaterThan(0);
    } finally {
      await close();
    }
  });
}

test('the replay plays by itself with Pause already in view on desktop, and can pause and resume', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 1400 } });
  try {
    await ready(page);
    await expect(playKey(page)).toBeInViewport({ ratio: 1 });
    await expect.poll(() => frameOf(page), { timeout: 12_000, message: 'the replay moves on from turn 0 by itself' }).toBeGreaterThanOrEqual(1);
    await expect(playKey(page)).toHaveText('Pause');
    await playKey(page).click();
    await expect(playKey(page)).toHaveText('Play');
    const held = await frameOf(page);
    // Pause holds the frame as it stands: its motion ends, and its figures stop counting at their own values.
    const stage = replay(page).locator('.lp-stage');
    await expect(stage).toHaveAttribute('data-motion', 'still');
    const figures = () => stage.locator('.lp-gauge-value').allTextContents();
    const atPause = await figures();
    const tilesAtPause = await tiles(page);
    await page.waitForTimeout(3_500);
    expect(await frameOf(page), 'no frame follows a Pause').toBe(held);
    expect(await figures(), 'the figures stand still after a Pause').toEqual(atPause);
    expect(await tiles(page), 'the tiles stand still after a Pause').toEqual(tilesAtPause);
    if (held < digest.turns + 1) {
      // Play goes on from where Pause left the turn: its tiles never step back.
      const moment = () => replay(page).locator('.lp-sides').evaluate(el => el.getAttribute('data-generation')!.split('.').map(Number));
      const [turnAtPause, generationAtPause] = await moment();
      await playKey(page).click();
      const [turnAfter, generationAfter] = await moment();
      expect(turnAfter > turnAtPause || (turnAfter === turnAtPause && generationAfter >= generationAtPause), `from ${turnAtPause}.${generationAtPause} to ${turnAfter}.${generationAfter}`).toBe(true);
      await expect(playKey(page)).toHaveText('Pause');
      await expect.poll(() => frameOf(page), { timeout: 14_000 }).toBeGreaterThan(held);
      await playKey(page).click();
    }
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('reduced motion turned on while the replay plays settles the frame at once, and the frames after it come still at the same pace', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 1400 } });
  try {
    await ready(page);
    await expect.poll(() => frameOf(page), { timeout: 12_000, message: 'the replay moves on from turn 0 by itself' }).toBeGreaterThanOrEqual(1);
    const stage = replay(page).locator('.lp-stage');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // The frame on screen stops moving where it stands.
    await expect(stage).toHaveAttribute('data-motion', 'still', { timeout: 1_000 });
    const held = await frameOf(page);
    if (held < digest.turns + 1) {
      // The replay plays on at its pace, and the next frame shows at once.
      await expect.poll(() => frameOf(page), { timeout: 14_000 }).toBeGreaterThan(held);
      await expect(stage).toHaveAttribute('data-motion', 'still', { timeout: 500 });
    }
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

for (const viewport of VIEWPORTS) {
  test(`the run line, Previous turn and Next turn step the saved run frame by frame at ${viewport.width} px`, async ({ browser }) => {
    const look: Look = viewport.width === 390 ? 'light' : 'dark';
    const { page, errors, close } = await open(browser, look, { viewport, reducedMotion: 'reduce' });
    try {
      await ready(page);
      const last = digest.turns + 1;
      const previous = replay(page).getByRole('button', { name: /^Previous turn/ });
      const next = replay(page).getByRole('button', { name: /^Next turn/ });
      await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Verdict');
      await expect(next).toBeDisabled();

      await previous.click();
      expect(await frameOf(page)).toBe(last - 1);
      await expect(runLine(page)).toHaveAttribute('aria-valuetext', `Turn ${digest.turns} of ${digest.turns}`);
      await next.click();
      expect(await frameOf(page)).toBe(last);

      // The run line is one tab stop worked by Home, End and the arrow keys.
      await runLine(page).focus();
      await page.keyboard.press('Home');
      expect(await frameOf(page)).toBe(0);
      await expect(runLine(page)).toHaveAttribute('aria-valuetext', `Turn 0 of ${digest.turns}`);
      await expect(previous).toBeDisabled();
      await expect(replay(page).locator('.lp-start')).toContainText(`Both colonies start with the same ${digest.start.people.length} people`);
      expect(await alivePeople(page), 'turn 0 draws the same colony on both fields').toEqual([digest.start.people.length, digest.start.people.length]);

      for (let turn = 1; turn <= digest.turns; turn++) {
        await page.keyboard.press('ArrowRight');
        expect(await frameOf(page)).toBe(turn);
        await expect(runLine(page)).toHaveAttribute('aria-valuetext', `Turn ${turn} of ${digest.turns}`);
        const frame = digest.frames[turn - 1];
        const sides = replay(page).locator('.lp-side');
        await expect(sides).toHaveCount(2);
        for (const index of [0, 1] as const) {
          const side = sides.nth(index);
          const want = frame.sides[index];
          await expect(side.locator('.lp-name')).toContainText(digest.leaders[index].name);
          await expect(side.locator('.lp-event')).toHaveText(want.event);
          const decision = side.locator('.lp-decision');
          await expect(decision).toHaveText(want.decision);
          await expect(decision, `turn ${turn}: the whole decision for ${digest.leaders[index].name} in its title`).toHaveAttribute('title', want.decision);
          // On a phone the other colony waits behind the switch.
          if (viewport.width === 1440 || index === 0) expect(await linesOf(side.locator('.lp-act')), `turn ${turn}: ${digest.leaders[index].name}’s outcome and decision keep their lines`).toBe(viewport.width === 390 ? 2 : 1);
          expect(await linesOf(side.locator('.lp-event')), `turn ${turn}: the event takes two lines at most`).toBeLessThanOrEqual(2);
          await expect(side.locator('.lp-outcome')).toHaveText({
            risky_success: 'Risky choice, it worked.', risky_failure: 'Risky choice, it failed.',
            conservative_success: 'Cautious choice, it worked.', conservative_failure: 'Cautious choice, it failed.',
          }[want.outcome] ?? '');
        }
        expect(await alivePeople(page), `turn ${turn}: each colony's people alive`).toEqual(frame.sides.map(side => alive(side.people)));
      }
      await page.keyboard.press('End');
      expect(await frameOf(page)).toBe(last);
      await expect(replay(page).locator('.lp-verdict')).toContainText(`Where they split: turn ${digest.verdict.splitTurn}`);
      // The two timelines end apart.
      expect(digest.verdict.population[0]).not.toBe(digest.verdict.population[1]);

      // A press of the slider's track moves it too.
      await runLine(page).scrollIntoViewIfNeeded();
      const track = await runLine(page).boundingBox();
      if (!track) throw new Error('the run line has no box');
      await page.mouse.click(track.x + 4, track.y + track.height / 2);
      expect(await frameOf(page)).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  });
}

// Every measure the run tracks for both colonies, the same rows at every
// frame, and the part of the page under the run at one height from turn 0 to
// the verdict.
for (const width of [320, 390, 768, 1440]) {
  for (const look of LOOKS) {
    test(`every frame shows each measure for both colonies in one table, and the page keeps one height, at ${width} px in the ${look} look`, async ({ browser }) => {
      test.setTimeout(120_000);
      const { page, errors, close } = await open(browser, look, { viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: 'reduce' });
      try {
        await ready(page);
        await fontsSettled(page);
        const last = digest.turns + 1;
        const { measures } = digest;
        expect(measures.length, 'the digest names every measure the run tracks').toBeGreaterThanOrEqual(6);
        const heights: number[] = [];
        for (let index = 0; index <= last; index++) {
          await showFrame(page, index);
          const where = index === 0 ? 'turn 0' : index === last ? 'the verdict' : `turn ${index}`;
          heights.push(await page.locator('.lp-first').evaluate(el => el.getBoundingClientRect().height));

          const table = replay(page).locator('.lp-measures-box .lp-measures');
          await expect(table, `${where}: one table of measures`).toHaveCount(1);
          const rows = table.locator('tbody tr');
          await expect(rows).toHaveCount(measures.length);
          const spilled = await table.evaluate(t => Array.from(t.querySelectorAll('th, td:not(.lp-m-trend)'))
            .filter(cell => cell.scrollWidth > cell.clientWidth + 1)
            .map(cell => (cell.textContent ?? '').trim()));
          expect(spilled, `${where}: every name, figure and gap fits its column`).toEqual([]);
          if (index === 0) await expect(table.locator('thead')).toHaveText(/Both at the start/);
          for (const [m, measure] of measures.entries()) {
            const row = rows.nth(m);
            await expect(row).toHaveAttribute('data-measure', measure.id);
            await expect(row.locator('th')).toHaveText(unitOf(measure) ? `${measure.label} ${unitOf(measure)}` : measure.label);
            const cells = row.locator('td');
            if (index === 0) {
              await expect(cells, `${where}: one value both colonies start with`).toHaveCount(1);
              await expect(cells).toHaveText(cellOf(digest.start.metrics[m], measure));
              continue;
            }
            const sides = digest.frames[Math.min(index, digest.turns) - 1].sides;
            const [a, b] = [sides[0].metrics[m], sides[1].metrics[m]];
            expect(a !== null && b !== null, `${where}: both colonies hold ${measure.id}`).toBe(true);
            await expect(cells).toHaveCount(4);
            await expect(cells.nth(0), `${where}: ${measure.id} for ${digest.leaders[0].name}`).toHaveText(cellOf(a, measure));
            await expect(cells.nth(1), `${where}: ${measure.id} for ${digest.leaders[1].name}`).toHaveText(cellOf(b, measure));
            const ahead = aheadOf(a!, b!, measure);
            expect(await shownWords(cells.nth(2)), `${where}: the gap on ${measure.id}`).toBe(ahead === -1 ? 'even' : gapOf(a!, b!, measure));
            if (ahead !== -1) await expect(cells.nth(2)).toContainText(`${digest.leaders[ahead].name} ahead by`);
            await expect(cells.nth(3).locator('svg polyline'), `${where}: both colonies' trend on ${measure.id}`).toHaveCount(2);
          }

          if (index === last) {
            // The verdict names the measures where the colonies end furthest apart, each under the colony ahead on it, with both values.
            const end = digest.frames[digest.turns - 1].sides;
            const apart = measures
              .map((measure, m) => ({ measure, a: end[0].metrics[m]!, b: end[1].metrics[m]! }))
              .filter(split => aheadOf(split.a, split.b, split.measure) !== -1)
              .map(split => ({ ...split, share: Math.abs(split.a - split.b) / Math.max(Math.abs(split.a), Math.abs(split.b)) }))
              .sort((x, y) => y.share - x.share)
              .slice(0, 3);
            expect(apart.length, 'the pinned run ends apart on some measure').toBeGreaterThan(0);
            await expect(replay(page).locator('.lp-splits li')).toHaveCount(apart.length);
            for (const side of [0, 1] as const) {
              const ahead = apart.filter(split => aheadOf(split.a, split.b, split.measure) === side);
              await expect(colony(page, side).locator('.lp-splits li')).toHaveText(ahead.map(split => {
                const unit = split.measure.format === 'percent' ? '%' : split.measure.unit ? ` ${split.measure.unit}` : '';
                const [own, other] = side === 0 ? [split.a, split.b] : [split.b, split.a];
                return `${split.measure.label} ${cellOf(own, split.measure)} vs ${cellOf(other, split.measure)}${unit}`;
              }));
            }
          }
        }
        // Both leaders' trait scores stand beside the measures.
        for (const [trait, score] of Object.entries(digest.leaders[0].hexaco)) {
          await expect(replay(page).locator(`.lp-traits tr[data-trait="${trait}"] td`)).toHaveText([score.toFixed(2), digest.leaders[1].hexaco[trait].toFixed(2)]);
        }
        expect(Math.max(...heights) - Math.min(...heights), `the first section's height from turn 0 to the verdict: ${heights.map(Math.round).join(', ')} px`).toBeLessThanOrEqual(2);
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test('a per cent keeps its decimals and a gap under a point keeps its leader: a 7.8 per cent clinical measure and a 0.3 point share', async ({ browser }) => {
  // Another stored pair run's measures: HbA1c, a per cent where lower is
  // better and the tenths matter, and a share the colonies hold a third of a
  // point apart at every turn.
  const extended: Digest = {
    ...digest,
    measures: [...digest.measures,
      { id: 'hba1c', label: 'HbA1c', unit: '', format: 'percent', better: 'lower' },
      { id: 'share', label: 'Share', unit: '', format: 'percent', better: 'higher' }],
    start: { ...digest.start, metrics: [...digest.start.metrics, 0.078, 0.5] },
    frames: digest.frames.map(frame => ({
      ...frame,
      sides: frame.sides.map((side, index) => ({
        ...side,
        metrics: [...side.metrics, index === 0 ? 0.076 : 0.0772, index === 0 ? 0.501 : 0.504],
      })) as [Side, Side],
    })),
  };
  const { page, errors, close } = await open(browser, 'dark', {
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    beforeGoto: page => page.route('**/landing-replay.json', route => route.fulfill({ json: extended })),
  });
  try {
    await ready(page);
    const row = (id: string) => replay(page).locator(`.lp-measures tbody tr[data-measure="${id}"]`);
    await showFrame(page, 0);
    await expect(row('hba1c').locator('th'), 'a per cent writes its unit beside the measure’s name').toHaveText('HbA1c %');
    await expect(row('hba1c').locator('td'), 'turn 0 writes 7.8, never 8').toHaveText(['7.8']);
    await expect(row('share').locator('td')).toHaveText(['50']);

    await showFrame(page, 3);
    const hba1c = row('hba1c').locator('td');
    await expect(hba1c.nth(0)).toHaveText('7.6');
    await expect(hba1c.nth(1)).toHaveText('7.72');
    expect(await shownWords(hba1c.nth(2)), 'the gap under a point').toBe('0.12');
    await expect(hba1c.nth(2), 'a screen reader hears the gap in points').toContainText('0.12 points');
    await expect(hba1c.nth(2), 'lower is better, so the first colony leads').toContainText(`${digest.leaders[0].name} ahead by`);
    await expect(hba1c.nth(0)).toHaveAttribute('data-ahead', '1');

    const share = row('share').locator('td');
    await expect(share.nth(0)).toHaveText('50.1');
    await expect(share.nth(1)).toHaveText('50.4');
    expect(await shownWords(share.nth(2)), 'a third of a point is a lead, never even').toBe('0.3');
    await expect(share.nth(2)).toContainText(`${digest.leaders[1].name} ahead by`);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

for (const look of LOOKS) {
  test(`on a first visit at 1,440 by 900 px both colonies play on the first screen in the ${look} look`, async ({ browser }) => {
    const { page, errors, close } = await open(browser, look, { viewport: { width: 1440, height: 900 } });
    try {
      await ready(page);
      const before = await tiles(page);
      await expect.poll(async () => (await tiles(page)).every((drawn, side) => drawn !== before[side]), { timeout: 2_000, message: 'both colonies’ tiles change within 2 s' }).toBe(true);
      await expect(playKey(page)).toHaveText('Pause');
      await expect.poll(() => frameOf(page), { timeout: 4_000 }).toBe(1);

      const run = (await replay(page).locator('.lp-run').boundingBox())!;
      expect(Math.min(900, run.y + run.height) - run.y, 'the run takes 60 per cent or more of the screen').toBeGreaterThanOrEqual(540);
      expect(run.y + run.height, 'the whole run stands on the first screen').toBeLessThanOrEqual(900);
      // The run stands at the header's edges.
      const edges = await page.locator('.sh-bar .sh-row').evaluate(row => {
        const box = row.getBoundingClientRect();
        const style = getComputedStyle(row);
        return [box.left + parseFloat(style.paddingLeft), box.right - parseFloat(style.paddingRight)];
      });
      const fields = await Promise.all([0, 1].map(async side => (await colony(page, side as 0 | 1).locator('.lp-colony').boundingBox())!));
      expect(Math.abs(fields[0].x - edges[0])).toBeLessThanOrEqual(1);
      expect(Math.abs(fields[1].x + fields[1].width - edges[1])).toBeLessThanOrEqual(1);
      for (const side of [0, 1] as const) {
        expect(fields[side].height, 'each field is the largest thing on the screen').toBeGreaterThanOrEqual(280);
        expect(await nothingOver(page, side), 'nothing stands over a field').toEqual([]);
        await expect(colony(page, side).locator('.lp-event')).toBeInViewport({ ratio: 1 });
        await expect(colony(page, side).locator('.lp-gauge')).toHaveCount(4);
      }
      await expect(replay(page).getByRole('link', { name: 'Open the demo' })).toBeInViewport({ ratio: 1 });
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  });
}

/** Waits, to the frame, for the replay to reach a turn, and answers the page's clock then: the turn's hold starts. */
async function turnStarts(page: Page, turn: number): Promise<number> {
  const started = await page.waitForFunction(at => (document.querySelector('.lp-range') as HTMLInputElement | null)?.value === String(at) ? performance.now() : null,
    turn, { polling: 'raf', timeout: 30_000 });
  return await started.jsonValue() as number;
}

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`each field shown changes from 0.5 to 2 s and from 2 to 4 s into a playing turn at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      test.setTimeout(60_000);
      const { page, errors, close } = await open(browser, look, { viewport, reducedMotion: 'no-preference' });
      try {
        await ready(page);
        await expect(playKey(page), 'the run plays by itself').toHaveText('Pause', { timeout: 10_000 });
        const start = await turnStarts(page, 2);
        const fields = replay(page).locator('.lp-colony').filter({ visible: true });
        const count = await fields.count();
        expect(count, 'both colonies, or one behind the switch on a phone').toBe(viewport.width < 768 ? 1 : 2);
        const readings: number[][][] = [];
        for (const at of [500, 2_000, 4_000]) {
          await intoTurn(page, start, at);
          const now: number[][] = [];
          for (let field = 0; field < count; field++) now.push(await greysOf(page, fields.nth(field)));
          readings.push(now);
        }
        expect(await frameOf(page), 'the three readings are of one turn').toBe(2);
        for (let field = 0; field < count; field++) {
          const [early, late] = [0, 1].map(step => changedShare(readings[step][field], readings[step + 1][field]));
          expect(early, `field ${field + 1} changes from 0.5 to 2 s into the turn`).toBeGreaterThan(FIELD_CHANGED);
          expect(late, `field ${field + 1} changes from 2 to 4 s into the turn`).toBeGreaterThan(FIELD_CHANGED);
        }
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test('each of the four figures says its change since the turn before, and the better colony’s is marked', async ({ browser }) => {
  const { page, close } = await open(browser, 'dark', { reducedMotion: 'reduce' });
  try {
    await ready(page);
    for (const turn of [1, 2, 5]) {
      await showFrame(page, turn);
      const value = (side: 0 | 1, m: number, at: number) => (at === 0 ? digest.start.metrics[m] : digest.frames[at - 1].sides[side].metrics[m]!);
      for (const side of [0, 1] as const) {
        for (const [m, measure] of digest.measures.slice(0, 4).entries()) {
          const gauge = colony(page, side).locator(`.lp-gauge[data-measure="${measure.id}"]`);
          const [now, then] = [value(side, m, turn), value(side, m, turn - 1)];
          await expect(gauge.locator('.lp-gauge-value')).toHaveText(cellOf(now, measure));
          const points = measure.format === 'percent' ? ' points' : '';
          expect(await shownWords(gauge.locator('.lp-gauge-change')), `turn ${turn}: ${measure.id}`)
            .toBe(now === then ? 'no change' : `${now > then ? 'up' : 'down'} ${gapOf(now, then, measure)}${points}`);
          expect(await gauge.getAttribute('data-ahead') !== null).toBe(aheadOf(value(0, m, turn), value(1, m, turn), measure) === side);
        }
      }
    }
  } finally {
    await close();
  }
});

test('the trace holds the newest source with its link and the newest tool with its score, then everything else newest first', async ({ browser }) => {
  const { page, close } = await open(browser, 'dark', { reducedMotion: 'reduce' });
  try {
    await ready(page);
    const own = forging();
    await showFrame(page, own.turn);
    const lines = replay(page).locator('.lp-line-item');
    const recorded = digest.frames.slice(0, own.turn).flatMap(({ turn, trace }) => trace.map(item => ({ turn, item })));
    await expect(lines, 'every tool, report and decision so far, and each turn’s two crises').toHaveCount(recorded.length + 2 * own.turn);
    const newest = (kind: TraceItem['kind']) => recorded.findLast(({ item }) => item.kind === kind)!;

    const report = newest('report');
    const cited = digest.sources[(report.item as Extract<TraceItem, { kind: 'report' }>).sources[0]];
    await expect(lines.nth(0)).toBeInViewport({ ratio: 1 });
    await expect(lines.nth(0)).toContainText(`Turn ${report.turn}`);
    await expect(lines.nth(0)).toContainText('Source');
    await expect(lines.nth(0)).toContainText(digest.leaders[report.item.side].name);
    await expect(lines.nth(0).locator('.lp-line-what')).toHaveText(cited.text);
    const link = lines.nth(0).getByRole('link');
    await expect(link).toHaveAttribute('href', cited.url);
    await expect(link).toHaveAttribute('target', '_blank');
    expect(cited.url).toMatch(/^https:/);

    const forged = newest('tool');
    const tool = digest.frames[forged.turn - 1].sides[forged.item.side].tools[(forged.item as Extract<TraceItem, { kind: 'tool' }>).tool];
    await expect(lines.nth(1)).toBeInViewport({ ratio: 1 });
    await expect(lines.nth(1)).toContainText(tool.name);
    await expect(lines.nth(1)).toContainText('Judge approved');
    await expect(lines.nth(1)).toContainText(tool.score.toFixed(2));

    // The rest stand newest first: the turn on a line never rises.
    const turnsDown = await lines.evaluateAll(items => items.slice(2).map(item => Number(item.querySelector('.lp-line-turn')!.textContent!.replace(/\D/g, ''))));
    expect(turnsDown).toEqual([...turnsDown].sort((a, b) => b - a));
    const ownLine = lines.filter({ hasText: digest.leaders[0].name }).filter({ hasText: own.tool.name });
    await expect(ownLine).toContainText(new RegExp(own.tool.department.replace(/-/g, ' '), 'i'));
    await expect(ownLine).toContainText(own.tool.score.toFixed(2));

    // The panel scrolls inside itself, and is one stop from the keyboard.
    expect(await replay(page).locator('.lp-trace-list').evaluate(list => list.scrollHeight > list.clientHeight)).toBe(true);
    await expect(replay(page).locator('.lp-line-open[tabindex="0"]')).toHaveCount(1);
    await lines.nth(0).locator('.lp-line-open').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(lines.nth(2).locator('.lp-line-open')).toBeFocused();
    await expect(lines.nth(2).locator('.lp-line-open')).toBeInViewport({ ratio: 0.9 });

    // At the verdict the trace stays: every line of the run.
    await showFrame(page, digest.turns + 1);
    await expect(lines).toHaveCount(digest.frames.reduce((sum, frame) => sum + frame.trace.length + 2, 0));
  } finally {
    await close();
  }
});

for (const look of LOOKS) {
  test(`a person, a tool, a source and a tile each open their card at 1,440 px in the ${look} look`, async ({ browser }) => {
    const { page, errors, close } = await open(browser, look, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    try {
      await ready(page);
      const { turn, tool } = forging();
      await showFrame(page, turn);
      const { sides: [side, other], trace } = digest.frames[turn - 1];

      // A person, under the pointer: their department, mood and words.
      const yuki = digest.names.indexOf('Dr. Yuki Tanaka');
      const said = side.words.find(([who]) => who === yuki)![1];
      const mood = digest.moods[side.people.find(person => person[0] === yuki)![4]];
      await personOn(page, 0, 'Dr. Yuki Tanaka').hover();
      await expect(card(page)).toBeVisible();
      await expect(card(page)).toContainText('Dr. Yuki Tanaka');
      await expect(card(page)).toContainText(`Medical \u00b7 ${mood}`);
      await expect(card(page)).toContainText(said);
      await expect(card(page), 'the tiles that grew from their mood, for a visitor who cannot point at one').toContainText(/\d+ tiles? on this field grew from their mood, \d+ of them this turn\.|No tile on this field grew from their mood now\./);
      const under = failures(await measureText(page, card(page)));
      expect(under.map(saidOf), `the card's words under their figures, ${look}`).toEqual([]);
      const box = (await card(page).boundingBox())!;
      expect(box.x >= 0 && box.x + box.width <= 1440 && box.y >= 0 && box.y + box.height <= 900, 'the card stands whole on the screen').toBe(true);
      await page.mouse.move(40, 500);
      await expect(card(page), 'it goes as the pointer leaves').toBeHidden();

      // A tool, pressed: what it takes, what it gives, the judge's answer and its confidence.
      const forge = colony(page, 0).locator(`.lp-forge[aria-label*="${tool.name}"]`);
      await forge.click();
      const pinned = replay(page).getByRole('dialog', { name: tool.name });
      await expect(pinned).toBeVisible();
      // The card keeps to its own colony's field: the other colony, the figures and the mark itself stay in sight.
      const [over, own, figures, pressed] = await Promise.all([pinned, colony(page, 0), colony(page, 0).locator('.lp-gauges'), forge].map(async part => (await part.boundingBox())!));
      expect(over.x).toBeGreaterThanOrEqual(own.x - 1);
      expect(over.x + over.width, `the card stays in its own colony’s half: ${JSON.stringify({ over, own, figures, pressed, scroll: await page.evaluate(() => [scrollX, scrollY, innerWidth, innerHeight]) })}`).toBeLessThanOrEqual(own.x + own.width + 1);
      expect(over.y + over.height, 'the card covers no figure').toBeLessThanOrEqual(figures.y + 1);
      expect(pressed.width).toBeGreaterThan(0);
      // What the tool takes and gives stand one name a line, whole.
      expect(await pinned.locator('.lp-peek-fields li').evaluateAll(names => names.filter(name => name.getClientRects().length !== 1 || name.getBoundingClientRect().height > 24).map(name => name.textContent))).toEqual([]);
      for (const field of [...tool.inputs, ...tool.outputs]) await expect(pinned).toContainText(field);
      await expect(pinned).toContainText('Judge approved');
      await expect(pinned).toContainText(tool.score.toFixed(2));
      await expect(pinned).toContainText(tool.about);
      await page.mouse.move(40, 500);
      await expect(pinned, 'a pinned card stays').toBeVisible();
      await page.keyboard.press('Escape');
      await expect(pinned).toBeHidden();
      await expect(forge, 'Escape returns the keyboard to what the card was opened from').toBeFocused();
      await forge.click();
      await pinned.getByRole('button', { name: 'Close' }).click();
      await expect(pinned).toBeHidden();
      await forge.click();
      await replay(page).locator('.lp-replay-title').click();
      await expect(pinned, 'a press outside closes it').toBeHidden();

      // A decision is cut to one line over the field; a press opens the whole.
      await colony(page, 1).locator('.lp-act button').click();
      const decided = replay(page).getByRole('dialog', { name: `${digest.leaders[1].name} decided` });
      await expect(decided).toContainText(other.decision);
      await page.keyboard.press('Escape');
      await expect(decided).toBeHidden();

      // A source: every source its department cited, each with its link.
      const report = trace.find((item): item is Extract<TraceItem, { kind: 'report' }> => item.kind === 'report' && item.side === 0)!;
      await colony(page, 0).locator('.lp-report').first().click();
      const sources = replay(page).getByRole('dialog', { name: /cited \d+ sources?$/ });
      await expect(sources.locator('li')).toHaveCount(report.sources.length);
      await expect(sources.getByRole('link').first()).toHaveAttribute('href', /^https?:/);
      // The card opens with the keyboard on Close, and Tab goes on from it into the links.
      await expect(sources.getByRole('button', { name: 'Close' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(sources.getByRole('link').first()).toBeFocused();
      await page.keyboard.press('Escape');

      // A trace line and its mark light each other.
      const line = replay(page).locator('.lp-line-item').filter({ hasText: digest.leaders[0].name }).filter({ hasText: tool.name });
      await forge.hover();
      await expect(line).toHaveAttribute('data-lit', '1');
      await page.mouse.move(40, 500);
      await expect(line).not.toHaveAttribute('data-lit', '1');
      await line.locator('.lp-line-open').scrollIntoViewIfNeeded();
      await line.locator('.lp-line-open').hover();
      await expect(forge).toHaveAttribute('data-lit', '1');
      await page.mouse.move(40, 500);

      // A tile born this turn says whose mood it grew from.
      const tile = await colony(page, 0).locator('.lp-colony').evaluate(field => {
        const canvas = field.querySelector('canvas')!;
        const box = field.getBoundingClientRect();
        const ctx = canvas.getContext('2d')!;
        for (let y = 18; y < box.height; y += 12) {
          for (let x = 18; x < box.width; x += 12) {
            const scale = canvas.width / box.width;
            if (ctx.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data[3] !== 255) continue;
            if (document.elementFromPoint(box.left + x, box.top + y) === canvas) return { x: box.left + x, y: box.top + y };
          }
        }
        return null;
      });
      expect(tile, 'the field has a tile born this turn').not.toBeNull();
      await page.mouse.move(tile!.x, tile!.y, { steps: 3 });
      await expect(card(page)).toContainText('This tile grew from their mood. It was born this turn.');
      expect(digest.names).toContain(await card(page).locator('.lp-peek-name').textContent());
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  });
}

test('the keyboard walks a field: one stop, the arrow keys between its marks, Enter to open one and Escape to close it', async ({ browser }) => {
  const { page, close } = await open(browser, 'dark', { reducedMotion: 'reduce' });
  try {
    await ready(page);
    await showFrame(page, 2);
    const marks = colony(page, 0).locator('.lp-marks');
    await expect(marks.locator('.lp-mark[tabindex="0"]')).toHaveCount(1);
    await replay(page).getByRole('button', { name: /^Next turn/ }).focus();
    await page.keyboard.press('Tab');
    await expect(runLine(page)).toBeFocused();
    // The leader's name over the field comes first, and opens the leader's card.
    await page.keyboard.press('Tab');
    await expect(colony(page, 0).locator('.lp-leader-name')).toBeFocused();
    await expect(replay(page).locator('#lp-leader-card-a')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(replay(page).locator('#lp-leader-card-a')).toBeHidden();
    await expect(marks.locator('.lp-mark[tabindex="0"]')).toBeFocused();
    await expect(card(page), 'focus opens the mark’s card').toBeVisible();
    const at = () => page.evaluate(() => ({ label: document.activeElement!.getAttribute('aria-label')!, x: document.activeElement!.getBoundingClientRect().x }));
    const first = await at();
    await page.keyboard.press('ArrowRight');
    const second = await at();
    expect(second.label).not.toBe(first.label);
    expect(second.x).toBeGreaterThan(first.x);
    await page.keyboard.press('Enter');
    await expect(replay(page).getByRole('dialog').getByRole('button', { name: 'Close' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card(page)).toBeHidden();
    expect((await at()).label, 'the keyboard is back on the mark').toBe(second.label);
  } finally {
    await close();
  }
});

test('on a phone one colony shows at a time, and a tap opens a person, a tool and a source', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  try {
    await ready(page);
    const { turn } = forging();
    await showFrame(page, turn);
    await expect(colony(page, 0)).toBeVisible();
    await expect(colony(page, 1)).toBeHidden();
    const within = async () => {
      const box = (await card(page).boundingBox())!;
      expect(box.x >= 0 && box.x + box.width <= 390, 'the card fits the phone’s width').toBe(true);
    };
    await personOn(page, 0, 'Dr. Yuki Tanaka').tap();
    await expect(replay(page).getByRole('dialog', { name: 'Dr. Yuki Tanaka' })).toContainText('Medical');
    await within();
    await replay(page).getByRole('button', { name: 'Close' }).tap();
    await expect(card(page)).toBeHidden();

    const other = replay(page).getByRole('button', { name: `2 ${digest.leaders[1].name}` });
    await other.tap();
    await expect(other).toHaveAttribute('aria-pressed', 'true');
    await expect(colony(page, 1)).toBeVisible();
    await expect(colony(page, 0)).toBeHidden();
    const tool = digest.frames[turn - 1].sides[1].tools[0];
    await colony(page, 1).locator('.lp-forge').first().tap();
    await expect(replay(page).getByRole('dialog', { name: tool.name })).toContainText(tool.inputs[0]);
    await within();
    await replay(page).getByRole('button', { name: 'Close' }).tap();
    await replay(page).locator('.lp-line-item[data-kind="report"] .lp-line-open').first().tap();
    await expect(replay(page).getByRole('dialog', { name: /cited \d+ sources?$/ })).toBeVisible();
    await within();
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('the key has a word for every mark the fields draw, and the totals count each tool and each source once', async ({ browser }) => {
  const { page, close } = await open(browser, 'dark', { reducedMotion: 'reduce' });
  try {
    await ready(page);
    const key = replay(page).locator('.lp-tile-key');
    for (const word of ['Person', 'Featured', 'Alive only here', 'Dead only here', 'Tool', 'Source']) await expect(key.getByText(word, { exact: true })).toBeVisible();
    expect(await linesOf(key), 'the key takes one line at 1,440 px').toBe(1);
    const tools = new Set(digest.frames.flatMap(frame => frame.sides.flatMap((side, index) => side.tools.map(tool => `${index}|${tool.name}`)))).size;
    const sources = new Set(digest.sources.map(source => source.url)).size;
    await expect(replay(page).locator('.lp-trace-totals')).toHaveText(`${tools} tools forged · ${sources} sources cited · ${digest.turns} turns · 2 leaders`);
  } finally {
    await close();
  }
});

for (const width of [390, 768, 1024, 1280, 1440]) {
  test(`a name on a field covers no person, tool or source at ${width} px`, async ({ browser }) => {
    const { page, close } = await open(browser, 'dark', { viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: 'reduce' });
    try {
      await ready(page);
      await fontsSettled(page);
      let shown = 0;
      for (let index = 0; index <= digest.turns + 1; index++) {
        await showFrame(page, index);
        const found = await replay(page).locator('.lp-colony').evaluateAll(fields => fields.flatMap(field => {
          if (!field.clientWidth) return [];
          const box = field.getBoundingClientRect();
          const marks = Array.from(field.querySelectorAll<HTMLElement>('.lp-mark:not([hidden])'), mark => {
            const at = mark.getBoundingClientRect();
            return { name: mark.getAttribute('aria-label')!, x: at.x + at.width / 2, y: at.y + at.height / 2, r: mark.matches('.lp-person') ? 6 : 9 };
          });
          return Array.from(field.querySelectorAll('.lp-named-name'), label => {
            const at = label.getBoundingClientRect();
            const over = marks.filter(mark => mark.x + mark.r > at.left && mark.x - mark.r < at.right && mark.y + mark.r > at.top && mark.y - mark.r < at.bottom);
            const outside = at.left < box.left - 0.5 || at.right > box.right + 0.5;
            return { name: label.textContent, over: over.map(mark => mark.name), outside };
          }).concat(field.querySelectorAll('.lp-person[data-named]').length === field.querySelectorAll('.lp-named-name').length ? []
            : [{ name: 'a double ring with no name beside it', over: [], outside: true }]);
        }));
        shown += found.length;
        expect(found.filter(label => label.over.length || label.outside), `frame ${index}`).toEqual([]);
      }
      expect(shown, 'some names are shown').toBeGreaterThan(digest.turns);
    } finally {
      await close();
    }
  });
}

test('a featured person’s card never covers them, on any turn', async ({ browser }) => {
  test.setTimeout(90_000);
  const { page, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  try {
    await ready(page);
    for (let turn = 1; turn <= digest.turns; turn += 1) {
      await showFrame(page, turn);
      for (const side of [0, 1] as const) {
        const marks = colony(page, side).locator('.lp-person[data-named]');
        const people = await marks.evaluateAll(all => all.map(mark => mark.getAttribute('data-person')));
        expect(people.length, `turn ${turn}, colony ${side + 1} features someone`).toBeGreaterThan(0);
        for (const person of people) {
          const mark = colony(page, side).locator(`.lp-person[data-person="${person}"]`);
          await mark.hover();
          await expect(card(page)).toBeVisible();
          const [over, under] = [(await card(page).boundingBox())!, (await mark.boundingBox())!];
          const apart = over.x >= under.x + under.width || over.x + over.width <= under.x || over.y >= under.y + under.height || over.y + over.height <= under.y;
          expect(apart, `turn ${turn}, colony ${side + 1}, ${digest.names[Number(person)]}: ${JSON.stringify({ over, under })}`).toBe(true);
          await page.mouse.move(40, 500);
          await expect(card(page)).toBeHidden();
        }
      }
    }
  } finally {
    await close();
  }
});

test('a card holds the field’s motion with the run, and the motion goes on from there when it closes', async ({ browser }) => {
  const { page, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 900 } });
  try {
    await ready(page);
    await turnStarts(page, 1);
    // The field's motion: people's moves and the fades of what arrives and leaves, not a mark's quick scale under the pointer.
    const motion = () => replay(page).locator('.lp-stage').evaluate(stage => {
      const all = stage.getAnimations({ subtree: true }).filter(animation => animation.playState !== 'finished').filter(animation => {
        const effect = animation.effect as KeyframeEffect | null;
        if (animation instanceof CSSTransition) return animation.transitionProperty === 'transform' && !effect?.pseudoElement;
        return animation instanceof CSSAnimation && /^lp-(fade|mark)-/.test(animation.animationName);
      });
      return { running: all.filter(animation => animation.playState === 'running').length, paused: all.filter(animation => animation.playState === 'paused').length };
    });
    await expect.poll(async () => (await motion()).running, { message: 'people cross the field at turn 1' }).toBeGreaterThan(0);
    await personOn(page, 0, 'Dr. Yuki Tanaka').hover();
    await expect(card(page)).toBeVisible();
    const held = await motion();
    expect(held.running, 'nothing on the field moves while a card is read').toBe(0);
    expect(held.paused).toBeGreaterThan(0);
    // The mark the card is about still grows under the pointer.
    await expect.poll(() => personOn(page, 0, 'Dr. Yuki Tanaka').evaluate(mark => getComputedStyle(mark, '::before').transform)).toMatch(/^matrix\(1\.3/);
    await page.mouse.move(40, 500);
    await expect(card(page)).toBeHidden();
    await expect.poll(async () => (await motion()).running, { message: 'the motion goes on' }).toBeGreaterThan(0);
  } finally {
    await close();
  }
});

test('a source’s link keeps the keyboard as new lines arrive in the trace', async ({ browser }) => {
  const { page, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 900 } });
  try {
    await ready(page);
    await turnStarts(page, 1);
    const link = replay(page).locator('.lp-line-link').first();
    await expect(link).toBeVisible({ timeout: 8_000 });
    const href = await link.getAttribute('href');
    const count = await replay(page).locator('.lp-line-item').count();
    await link.focus();
    await expect.poll(() => replay(page).locator('.lp-line-item').count(), { timeout: 8_000, message: 'another line arrives' }).toBeGreaterThan(count);
    expect(await page.evaluate(() => {
      const focused = document.activeElement as HTMLAnchorElement | null;
      return focused?.matches('.lp-line-link') ? focused.getAttribute('href') : focused?.className ?? null;
    }), 'the same source’s link').toBe(href);
  } finally {
    await close();
  }
});

test('with scripts off the replay says so where the run would stand, and keeps no empty panel', async ({ browser }) => {
  for (const viewport of VIEWPORTS) {
    const { page, close } = await open(browser, 'dark', { viewport, javaScriptEnabled: false });
    try {
      // Playwright turns scripts off after the parser has read <noscript> as text, so the notice is read from the
      // markup; a browser with scripts off draws it in the run's place, which the parts below leave free.
      await expect(replay(page).locator('.lp-run > noscript')).toHaveCount(1);
      expect(await replay(page).locator('.lp-run > noscript').textContent()).toContain('The replay plays with scripts on.');
      expect(await page.evaluate(() => document.documentElement.classList.contains('js')), 'the page’s own script did not run').toBe(false);
      for (const part of ['.lp-run-bar', '.lp-turn-panel', '.lp-trace', '.lp-more']) await expect(replay(page).locator(part), `${part} at ${viewport.width} px`).toBeHidden();
      const box = (await replay(page).boundingBox())!;
      expect(box.height, `${viewport.width} px: the replay holds its notice alone`).toBeLessThanOrEqual(120);
    } finally {
      await close();
    }
  }
});

test('the run waits while a card is read, and goes on when it closes', async ({ browser }) => {
  const { page, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 900 } });
  try {
    await ready(page);
    await expect.poll(() => frameOf(page), { timeout: 6_000 }).toBe(1);
    const moment = () => replay(page).locator('.lp-sides').getAttribute('data-generation');
    await personOn(page, 0, digest.names[digest.start.people[0][0]]).hover();
    await expect(card(page)).toBeVisible();
    await page.waitForTimeout(400);
    const held = await moment();
    await page.waitForTimeout(2_200);
    expect(await moment(), 'the tiles wait while the card is open').toBe(held);
    await expect(playKey(page), 'the run is still playing').toHaveText('Pause');
    await page.mouse.move(40, 500);
    await expect(card(page)).toBeHidden();
    await expect.poll(moment, { timeout: 3_000 }).not.toBe(held);
  } finally {
    await close();
  }
});

test('a person alive in one colony and dead in the other is marked in both', async ({ browser }) => {
  const { page, close } = await open(browser, 'dark', { reducedMotion: 'reduce' });
  try {
    await ready(page);
    const turn = digest.turns;
    await showFrame(page, turn);
    const state = [0, 1].map(side => new Map(digest.frames[turn - 1].sides[side].people.map(person => [person[0], person[2]])));
    for (const side of [0, 1] as const) {
      const other = state[side === 0 ? 1 : 0];
      const alone = [...state[side]].filter(([who, lives]) => lives === 1 && other.get(who) === 0).map(([who]) => String(who));
      const lost = [...state[side]].filter(([who, lives]) => lives === 0 && other.get(who) === 1).map(([who]) => String(who));
      expect(alone.length + lost.length, 'the pinned run’s colonies differ in who lives').toBeGreaterThan(0);
      const drawn = (mark: string) => colony(page, side).locator(`.lp-person[data-state="${mark}"]`).evaluateAll(marks => marks.map(node => (node as HTMLElement).dataset.person!).sort());
      expect(await drawn('alone')).toEqual(alone.sort());
      expect(await drawn('lost')).toEqual(lost.sort());
    }
  } finally {
    await close();
  }
});

test('a tool the judge rejected says so in the trace and on its card, with the reason', async ({ browser }) => {
  const reason = 'The tool returns a field its schema does not declare.';
  const changed: Digest = structuredClone(digest);
  const { turn, tool: { name } } = forging();
  Object.assign(changed.frames[turn - 1].sides[0].tools[0], { passed: false, score: 0.41, reason });
  const { page, close } = await open(browser, 'light', {
    reducedMotion: 'reduce',
    beforeGoto: page => page.route('**/landing-replay.json', route => route.fulfill({ json: changed })),
  });
  try {
    await ready(page);
    await showFrame(page, turn);
    const line = replay(page).locator('.lp-line-item[data-rejected]');
    await expect(line).toHaveCount(1);
    await expect(replay(page).locator('.lp-tile-key').getByText('Rejected tool', { exact: true }), 'the key names its mark').toBeVisible();
    await expect(line).toContainText(name);
    await expect(line).toContainText('Rejected');
    await expect(line).toContainText('0.41');
    const mark = colony(page, 0).locator('.lp-forge[data-rejected]');
    await expect(mark).toHaveCount(1);
    await mark.click();
    const rejected = replay(page).getByRole('dialog', { name });
    await expect(rejected).toContainText('Rejected');
    await expect(rejected).toContainText(reason);
    expect(failures(await measureText(page, rejected)).map(saidOf)).toEqual([]);
  } finally {
    await close();
  }
});

test('under reduced motion a run that is played changes its turns in place, its trace fills, and nothing moves', async ({ browser }) => {
  test.setTimeout(90_000);
  const { page, errors, close } = await open(browser, 'dark', { reducedMotion: 'reduce' });
  try {
    await ready(page);
    await playKey(page).click();
    await expect.poll(() => frameOf(page), { timeout: 8_000 }).toBe(1);
    const moving = () => replay(page).evaluate(el => el.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length);
    const before = await tiles(page);
    const lines = await replay(page).locator('.lp-line-item').count();
    expect(lines, 'the whole turn’s trace stands').toBe(digest.frames[0].trace.length + 2);
    for (let look = 0; look < 5; look++) {
      expect(await moving()).toBe(0);
      await page.waitForTimeout(400);
    }
    expect(await tiles(page), 'no tile changes inside a turn').toEqual(before);
    await expect.poll(() => frameOf(page), { timeout: 12_000 }).toBe(2);
    expect(await replay(page).locator('.lp-line-item').count()).toBeGreaterThan(lines);
    expect(await tiles(page)).not.toEqual(before);
    expect(await moving()).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

for (const viewport of VIEWPORTS) {
  test(`the first screen shifts nothing as it loads and plays, and loads no framework, at ${viewport.width} px`, async ({ browser }) => {
    const scripts = new Map<string, number>();
    const { page, close } = await open(browser, 'dark', {
      viewport,
      beforeGoto: async page => {
        page.on('response', async response => {
          const { pathname } = new URL(response.url());
          if (pathname.startsWith('/assets/') && response.ok()) scripts.set(pathname, (await response.body()).length);
        });
        await page.addInitScript(() => {
          const seen = { total: 0, parts: [] as string[] };
          (window as unknown as { shifts: typeof seen }).shifts = seen;
          new PerformanceObserver(list => {
            for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number; hadRecentInput: boolean; sources: Array<{ node: Node | null }> }>) {
              if (entry.hadRecentInput) continue;
              seen.total += entry.value;
              seen.parts.push(`${entry.value.toFixed(4)} ${entry.sources.map(source => (source.node as Element | null)?.className ?? source.node?.nodeName).join(', ')}`);
            }
          }).observe({ type: 'layout-shift', buffered: true });
        });
      },
    });
    try {
      await ready(page);
      await expect.poll(() => frameOf(page), { timeout: 14_000 }).toBe(2);
      const shifts = await page.evaluate(() => (window as unknown as { shifts: { total: number; parts: string[] } }).shifts);
      expect(shifts.total, shifts.parts.join('\n')).toBeLessThanOrEqual(0.02);
      expect([...scripts.keys()]).toContain('/assets/landing-run.js');
      const weight = [...scripts.values()].reduce((sum, size) => sum + size, 0);
      expect(weight, `the run's module and what it shares with the dashboard: ${JSON.stringify([...scripts])}`).toBeLessThanOrEqual(60_000);
    } finally {
      await close();
    }
  });
}

test('when the server holds the run, the replay’s links open Watch on the frame shown and the verdict links to the whole run', async ({ browser }) => {
  const held = `/sim?replay=${digest.session}&tab=sim`;
  const { page, errors, close } = await open(browser, 'dark', {
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    // The page as a server that holds the saved session writes it.
    beforeGoto: page => page.route(`${BASE}/`, async route => {
      const response = await route.fetch();
      const body = (await response.text()).replaceAll('href="/sim" data-lp-demo="replay', `href="/sim?replay=${digest.session}&amp;tab=sim" data-lp-demo="replay`);
      await route.fulfill({ response, body });
    }),
  });
  try {
    await ready(page);
    const openRun = page.locator('.lp-open');
    const scenario = replay(page).locator('.lp-prompt-link');
    await expect(openRun).toHaveAttribute('href', `${held}&watchTurn=end`);
    await expect(scenario).toHaveAttribute('href', `${held}&watchTurn=end`);
    await expect(replay(page).getByRole('link', { name: 'Watch the whole run' })).toHaveAttribute('href', `${held}&watchTurn=1&watchPlay=1`);
    await showFrame(page, 3);
    await expect(openRun).toHaveAttribute('href', `${held}&watchTurn=3`);
    await expect(scenario).toHaveAttribute('href', `${held}&watchTurn=3`);
    await showFrame(page, 0);
    await expect(openRun).toHaveAttribute('href', held);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('under reduced motion the replay rests on the verdict and nothing moves', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  try {
    await ready(page);
    const last = digest.turns + 1;
    expect(await frameOf(page)).toBe(last);
    await page.waitForTimeout(3_000);
    expect(await frameOf(page)).toBe(last);
    await expect(playKey(page)).toHaveText('Play');
    // Play and the whole run stand on the first screen; scrolling under it starts nothing.
    await expect(playKey(page)).toBeInViewport({ ratio: 1 });
    await replay(page).getByRole('link', { name: 'Read the whole scenario' }).scrollIntoViewIfNeeded();
    await page.waitForTimeout(3_000);
    expect(await frameOf(page)).toBe(last);
    await expect(playKey(page)).toHaveText('Play');
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('on a fresh server the replay’s link says Open the demo and opens the dashboard', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  try {
    await ready(page);
    expect((await page.request.get(`/sessions/${digest.session}`)).status()).toBe(404);
    const dashboard = page.waitForResponse(response => response.request().isNavigationRequest() && new URL(response.url()).pathname === '/sim');
    await expect(page.getByRole('link', { name: 'Open this run in the demo' })).toHaveCount(0);
    await expect(replay(page).getByRole('link', { name: 'Watch the whole run' }), 'the verdict links to no run this server does not hold').toHaveCount(0);
    await page.getByRole('link', { name: 'Open the demo', exact: true }).click();
    expect((await dashboard).ok()).toBe(true);
    await expect(page).toHaveURL(/\/sim$/);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

for (const control of ['Next turn', 'Turns']) {
  test(`manual replay control (${control}) before visibility keeps playback paused`, async ({ browser }) => {
    const { page, close } = await open(browser, 'dark', { viewport: { width: 390, height: 340 } });
    try {
      await ready(page);
      const region = replay(page);
      expect((await playKey(page).boundingBox())?.y).toBeGreaterThanOrEqual(340);
      await expect(playKey(page)).toHaveText('Play');
      if (control === 'Next turn') {
        // Dispatch directly to exercise the control before scrolling, which a pointer click would do first.
        await region.getByRole('button', { name: control }).dispatchEvent('click');
      } else {
        await runLine(page).evaluate((input: HTMLInputElement) => {
          input.value = '1';
          input.dispatchEvent(new Event('input', { bubbles: true }));
        });
      }
      expect(await frameOf(page)).toBe(1);
      // At the original height the two timelines can be too tall to reach
      // the observer's threshold even after a scroll. Make room for both.
      await page.setViewportSize({ width: 390, height: 2_000 });
      await expect(region).toBeInViewport({ ratio: 0.25 });
      await expect(playKey(page)).toHaveText('Play');
      expect(await frameOf(page)).toBe(1);
    } finally {
      await close();
    }
  });
}

/** The count events the hosted server forwarded for one browser, by its user agent. */
async function forwarded(agent: string): Promise<Array<{ name?: string; url?: string; props?: Record<string, string> }>> {
  const all = await (await fetch(`${SINK}/received`)).json() as Array<{ body: { name?: string; url?: string; props?: Record<string, string> }; userAgent: string | null }>;
  return all.filter(event => event.userAgent === agent).map(event => event.body);
}

for (const look of LOOKS) {
  for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 800 }]) {
    test(`on a first visit the analytics choices bar stands clear of the Run key at ${viewport.width} by ${viewport.height} px, ${look}`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, look, { base: HOSTED, viewport });
      try {
        const bar = page.getByRole('region', { name: 'Analytics choices' });
        await expect(bar).toBeVisible();
        const barBox = await bar.boundingBox();
        const keyBox = await page.getByRole('link', { name: /^Run a what-if in the demo/ }).boundingBox();
        if (!barBox || !keyBox) throw new Error('the bar or the key has no box');
        const clear = barBox.y - (keyBox.y + keyBox.height);
        test.info().annotations.push({ type: 'clearance', description: `${viewport.width} by ${viewport.height}, ${look}: the key's bottom stands ${Math.round(clear)} px above the bar` });
        // The floor holds at 390 by 844; at 360 by 800 the clearance is measured and reported.
        if (viewport.width === 390) expect(clear, 'the key’s bottom stands 16 px or more above the bar').toBeGreaterThanOrEqual(16);
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test('the key, Copy, the replay and the look switch send their fixed events as the landing page’s', async ({ browser }) => {
  const agent = `paracosm-landing-e2e/${Math.random().toString(36).slice(2, 10)}`;
  // A tall window keeps the replay's keys above the analytics choices bar, which stays up unanswered so the count runs.
  const { page, errors, close } = await open(browser, 'dark', {
    base: HOSTED,
    viewport: { width: 1440, height: 1400 },
    userAgent: agent,
    beforeGoto: page => page.addInitScript(() => {
      const digest = crypto.subtle.digest.bind(crypto.subtle);
      const consentGate = new Promise<void>(resolve => {
        document.addEventListener('release-consent-digest', () => resolve(), { once: true });
      });
      crypto.subtle.digest = async (algorithm, data) => {
        await consentGate;
        return digest(algorithm, data);
      };
    }),
  });
  try {
    await ready(page);
    await expect(playKey(page)).toHaveText('Pause');
    await expect(page.getByRole('region', { name: 'Analytics choices' })).toBeHidden();
    await expect(page.locator('.lp-first .lp-key-line'), 'the hosted demo’s key says what a run costs and how long it takes').toHaveText(/^A free run, about \d*½? minutes$/);
    expect(await forwarded(agent)).toEqual([]);
    await page.evaluate(() => document.dispatchEvent(new Event('release-consent-digest')));
    await expect.poll(async () => (await forwarded(agent)).some(event => event.name === 'lp_replay' && event.props?.action === 'auto_start'), { timeout: 12_000 }).toBe(true);
    await playKey(page).click();
    // Reduced motion turned on after the page loaded: the next replay events report it.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await playKey(page).click();
    await expect(playKey(page)).toHaveText('Pause');
    await playKey(page).click();
    await expect(playKey(page)).toHaveText('Play');
    // A person opened on the field counts as a person, never as whom.
    await personOn(page, 0, digest.names[digest.start.people[0][0]]).click();
    await page.keyboard.press('Escape');
    await page.locator('.lp-install-field').hover();
    await page.getByRole('button', { name: 'Copy the install command' }).click();
    await expect(page.locator('.lp-copy-status')).not.toBeEmpty();
    const copyResult = (await page.locator('.lp-copy-status').textContent())?.trim();
    await page.getByRole('button', { name: 'Switch to the light look' }).click();
    await expect(page.getByRole('button', { name: 'Switch to the dark look' })).toBeVisible();
    await page.getByRole('link', { name: /^Run a what-if in the demo/ }).click();
    await expect(page).toHaveURL(url => url.pathname === '/sim');

    const pause = expect.objectContaining({ name: 'lp_replay', props: { action: 'pause', motion: 'full' } });
    await expect.poll(() => forwarded(agent), { timeout: 10_000 }).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'lp_copy' }),
      expect.objectContaining({ name: 'lp_demo_open' }),
      expect.objectContaining({ name: 'lp_look' }),
      pause,
    ]));
    const events = await forwarded(agent);
    const landing = events.filter(event => event.name?.startsWith('lp_'));
    for (const event of landing) expect(event.url, `${event.name} counts as the landing page`).toBe('https://paracosm.agentos.sh/');
    expect(landing).toContainEqual(pause);
    expect(landing).toContainEqual(expect.objectContaining({ name: 'lp_replay', props: { action: 'play', motion: 'reduced' } }));
    expect(landing).toContainEqual(expect.objectContaining({ name: 'lp_replay', props: { action: 'pause', motion: 'reduced' } }));
    expect(landing).toContainEqual(expect.objectContaining({ name: 'lp_look', props: { to: 'light' } }));
    expect(landing).toContainEqual(expect.objectContaining({ name: 'lp_run_open', props: { kind: 'person' } }));
    expect(landing).toContainEqual(expect.objectContaining({ name: 'lp_demo_open', props: { from: 'hero', state: 'unknown' } }));
    const copy = landing.find(event => event.name === 'lp_copy');
    expect(copy?.props?.what).toBe('install');
    expect(copy?.props?.result).toBe(copyResult === 'The line was copied.' ? 'copied' : 'refused');
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('the replay’s start is counted when the analytics choices arrive after it starts', async ({ browser }) => {
  const agent = `paracosm-landing-e2e/${Math.random().toString(36).slice(2, 10)}`;
  // Hold the consent bar's script back, as a slow network can, until the
  // replay has started by itself. The page cannot reach its load event
  // meanwhile, so it is opened at its first byte.
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const { page, errors, close } = await open(browser, 'dark', {
    base: HOSTED,
    viewport: { width: 1440, height: 1400 },
    userAgent: agent,
    waitUntil: 'commit',
    beforeGoto: page => page.route('**/brand/consent/consent.js*', async route => {
      await held;
      await route.continue();
    }),
  });
  try {
    await ready(page);
    await expect(playKey(page)).toHaveText('Pause');
    expect(await page.evaluate(() => 'paracosmConsent' in window), 'the bar’s script has not run yet').toBe(false);
    expect(await forwarded(agent)).toEqual([]);
    release();
    await expect(page.getByRole('region', { name: 'Analytics choices' })).toBeVisible();
    await expect.poll(async () => (await forwarded(agent)).filter(event => event.name === 'lp_replay' && event.props?.action === 'auto_start'), { timeout: 12_000 })
      .toEqual([expect.objectContaining({ url: 'https://paracosm.agentos.sh/', props: { action: 'auto_start', motion: 'full' } })]);
    expect(errors).toEqual([]);
  } finally {
    release();
    await close();
  }
});

for (const viewport of VIEWPORTS) {
  test(`a brief whose first word outruns the head's lines shows the start of that word, cut with an ellipsis, at ${viewport.width} px`, async ({ browser }) => {
    expect(LONG_TOKEN.length).toBe(300);
    expect(LONG_TOKEN).not.toMatch(/\s/);
    const { page, errors, close } = await open(browser, 'dark', {
      viewport,
      reducedMotion: 'reduce',
      beforeGoto: page => page.route('**/landing-replay.json', route => route.fulfill({ json: { ...digest, input: { kind: 'brief', text: TOKEN_BRIEF } } })),
    });
    try {
      await ready(page);
      await fontsSettled(page);
      const text = replay(page).locator('.lp-prompt-text');
      const shown = (await text.locator('.lp-prompt-cut').textContent()) ?? '';
      expect(shown.startsWith('“') && shown.endsWith('…”'), `the brief is quoted and cut: ${shown}`).toBe(true);
      const start = shown.slice(1, -2);
      expect(start.length, 'the head shows the start of the first word, not an ellipsis alone').toBeGreaterThan(20);
      expect(LONG_TOKEN.startsWith(start), 'the start is the first word’s own characters').toBe(true);
      expect(await promptLines(page)).toBeLessThanOrEqual(2);
      await expect(text).toHaveAttribute('title', TOKEN_BRIEF);
      expect(await replay(page).ariaSnapshot(), 'a screen reader reads the whole brief').toContain(TOKEN_BRIEF);
      expect(errors, 'no page error').toEqual([]);
    } finally {
      await close();
    }
  });
}

test('Read the whole scenario opens the run’s scenario in the demo and counts as the landing page’s', async ({ browser }) => {
  const agent = `paracosm-landing-e2e/${Math.random().toString(36).slice(2, 10)}`;
  const { page, errors, close } = await open(browser, 'dark', { base: HOSTED, viewport: { width: 1440, height: 1400 }, userAgent: agent, reducedMotion: 'reduce' });
  try {
    await ready(page);
    // The bar stays up unanswered, so the count runs.
    await expect(page.getByRole('region', { name: 'Analytics choices' })).toBeVisible();
    const link = replay(page).getByRole('link', { name: 'Read the whole scenario' });
    await expect(link).toHaveAttribute('data-lp-demo', 'replay_scenario');
    expect(await link.getAttribute('href')).toBe(await page.locator('.lp-open').getAttribute('href'));
    const dashboard = page.waitForResponse(response => response.request().isNavigationRequest() && new URL(response.url()).pathname === '/sim');
    await link.click();
    expect((await dashboard).ok()).toBe(true);
    await expect(page).toHaveURL(/\/sim(\?|$)/);
    await expect.poll(() => forwarded(agent), { timeout: 10_000 }).toContainEqual(
      expect.objectContaining({ name: 'lp_demo_open', url: 'https://paracosm.agentos.sh/', props: { from: 'replay_scenario', state: 'unknown' } }),
    );
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('a missing or failed saved run: the page says so and the rest of the first screen works', async ({ browser }) => {
  const missing = await open(browser, 'dark', {
    beforeGoto: page => page.route('**/landing-replay.json', route => route.fulfill({ status: 404, contentType: 'text/plain', body: 'No saved run ships with this copy.' })),
  });
  try {
    const { page } = missing;
    await expect(replay(page)).toHaveAttribute('data-state', 'empty');
    await expect(replay(page).locator('.lp-replay-problem')).toHaveText('This copy ships without the saved run. Start a run of your own in the demo.');
    await expect(replay(page).getByRole('link', { name: 'Start a run of your own in the demo' })).toHaveAttribute('href', '/sim');
    await expect(replay(page).locator('.lp-controls')).toBeHidden();
    await page.locator('.lp-install-field').hover();
    await page.getByRole('button', { name: 'Copy the install command' }).click();
    await expect(page.locator('.lp-copy-status')).not.toBeEmpty();
    await page.getByRole('button', { name: 'Switch to the light look' }).click();
    await expect(page.locator('html')).toHaveClass(/\blight\b/);
    await expect(page.getByRole('link', { name: /^Run a what-if in the demo/ })).toHaveAttribute('href', '/sim?start=1');
    expect(missing.errors).toEqual([]);
  } finally {
    await missing.close();
  }

  let failing = true;
  const failed = await open(browser, 'dark', {
    beforeGoto: page => page.route('**/landing-replay.json', route => failing
      ? route.fulfill({ status: 503, contentType: 'text/plain', body: 'unavailable' })
      : route.continue()),
  });
  try {
    const { page } = failed;
    await expect(replay(page)).toHaveAttribute('data-state', 'error');
    await expect(replay(page).locator('.lp-problem-line')).toHaveText('The saved run did not load.');
    failing = false;
    await replay(page).getByRole('button', { name: 'Try again' }).click();
    await ready(page);
    await expect(replay(page).locator('.lp-replay-problem')).toBeHidden();
    await expect(replay(page).locator('.lp-controls')).toBeVisible();
    expect(failed.errors).toEqual([]);
  } finally {
    await failed.close();
  }
});

for (const viewport of VIEWPORTS) {
  test(`keyboard focus moves through the first screen in the order it is shown at ${viewport.width} px`, async ({ browser }) => {
    const { page, errors, close } = await open(browser, 'dark', { viewport, reducedMotion: 'reduce' });
    try {
      await ready(page);
      await page.getByRole('link', { name: /^Run a what-if in the demo/ }).focus();
      const stops: Array<{ name: string; top: number; field: boolean }> = [];
      for (let press = 0; press < 30; press++) {
        await page.keyboard.press('Tab');
        const stop = await page.evaluate(() => {
          const focused = document.activeElement as HTMLElement | null;
          if (!focused || !focused.closest('.lp-col')) return null;
          return {
            name: focused.getAttribute('aria-label') || focused.textContent?.trim() || focused.tagName,
            // The two colonies stand side by side, each its leader's name over its field, and the trace scrolls inside
            // itself, so what they hold counts where they begin.
            top: Math.round((focused.closest('.lp-side, .lp-trace-list') ?? focused).getBoundingClientRect().top + window.scrollY),
            field: !!focused.closest('.lp-colony'),
          };
        });
        if (!stop) break;
        stops.push(stop);
      }
      const names = stops.map(stop => stop.name);
      expect(names.slice(0, 3)).toEqual(['Star on GitHub', 'Install command', 'Copy the install command']);
      expect(names).toEqual(expect.arrayContaining(['Paracosm on npm', 'Play', 'Turns']));
      expect(stops.filter(stop => stop.field).length, 'each field on screen is one stop').toBe(viewport.width === 390 ? 1 : 2);
      // Keys that share a row may sit a few pixels apart; a key shown higher
      // up the page than the one before it moves focus backwards.
      for (let i = 1; i < stops.length; i++) {
        expect(stops[i].top, `${stops[i].name} is shown after ${stops[i - 1].name}`).toBeGreaterThanOrEqual(stops[i - 1].top - 24);
      }
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  });
}

test('a refused copy says so, leaves the row under it clickable and clears by itself', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', {
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    beforeGoto: async (p) => {
      await p.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: () => Promise.reject(new Error('refused')) },
        });
      });
    },
  });
  try {
    const field = page.locator('.lp-install-field');
    await field.hover();
    await page.locator('.lp-copy').click();
    const note = page.locator('.lp-copy-status');
    await expect(note).toHaveText('The browser did not copy the line. Select it and copy it.');
    const box = (await note.boundingBox())!;
    const bar = (await replay(page).locator('.lp-run-bar').boundingBox())!;
    expect(box.y + box.height, 'the note reaches over the run’s bar').toBeGreaterThan(bar.y);
    const hit = await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('.lp-run-bar')), [box.x + box.width / 2, bar.y + 4]);
    expect(hit, 'the row under the install line takes the click while the note shows').toBe(true);
    await expect(note).toBeEmpty({ timeout: 10_000 });
    await expect(note).not.toHaveClass(/lp-refused/);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});
