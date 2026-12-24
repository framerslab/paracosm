/**
 * The landing page below its first screen, served by the real server at /.
 *
 * What it proves, at 390 by 844 and 1,440 by 900 px in both looks:
 * - the sections stand in their order with the words their feature list
 *   gives them: Start from a scenario, What you can test with it, Use it
 *   today, How it works, in full, Questions people ask, and the closing band
 *   with who builds Paracosm, the page's last section: Privacy and Terms are
 *   pages of their own;
 * - Start from a scenario is one column at 320, 390 and 1,440 px in both
 *   looks: Bring your own what-if first, its field and its Run this what-if
 *   key on one row, then the eight scenarios spanning the column; the key
 *   opens Quickstart with the field's text, and an empty field stays on the
 *   page and says so;
 * - the field holds 4,000 characters at most and says so: a counter near
 *   the limit, and a line when longer text is cut; Ctrl or Cmd and Enter
 *   sends it as the key does;
 * - nothing of master's sections is lost: every link, every code sample, the
 *   caption over each sample and every fact heading of the fixed list read
 *   from master (tests-e2e/support/landing-master-ledger.ts) is still served,
 *   in a fold, a tab or a shorter layout;
 * - every fold opens by pointer and by keyboard, the examples' tabs and the
 *   phone's examples key switch the example in view, Copy puts the example on
 *   the clipboard, a link to a fold's fragment opens that fold, and the page
 *   opened at an example's fragment shows that example with focus on its tab
 *   or, on a phone, on the examples key;
 * - the system diagram's viewer opens the page's own diagram and nothing for
 *   a key that names any other address, and a diagram that does not load
 *   leaves no broken picture;
 * - body text is 18 px at 12:1 or more, every other word 15 px at 7:1 or more
 *   and nothing under 14 px, measured from computed styles with every fold
 *   open;
 * - wherever the page sets a timeline or a scenario's card (the replay on the
 *   first screen, the scenario rows, the uses), each typographic role has one
 *   face, one size and one weight;
 * - every row of keys is one row at 320, 360, 390, 430, 480 and 768 px and
 *   holds more than one control, and the examples' list on a phone scrolls
 *   only up and down;
 * - under reduced motion nothing below the first screen moves;
 * - one h1, the sections as h2 with no skipped heading level, the canonical
 *   link and structured data that parses;
 * - the closing band's key and Run this what-if send their fixed events as
 *   the landing page's, and the what-if's text is never in one;
 * - the demo video stands in the page, in the "In your browser" way at its
 *   column's width: its poster shows without a press, one press on play
 *   advances it in place, and no dialog is in the page;
 * - the foot is the one short foot of every page: one row of links and
 *   Frame.dev's social keys at every width, scrolling sideways with its
 *   arrow keys where it is wider than the foot, then the closing line with
 *   Hide foot; 88 px tall or less at 768 and 1,440 px and 120 px or less at
 *   320 and 390 px; a press of each social key sends one fixed event,
 *   lp_social_open with its network, as the landing page's;
 * - no page error.
 */
import { test, expect, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { failures, measureText, saidOf } from '../support/readability.js';
import { BLOG_IN_HEADER, MASTER_CODE, MASTER_CODE_CAPTIONS, MASTER_HEADINGS, MASTER_LINKS, MOVED_LINKS } from '../support/landing-master-ledger.js';
import { FOOT_LINE, FOOT_LINKS, FOOT_SOCIALS, expectShortFoot } from '../support/site-foot.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The landing page is read from the local servers this suite starts.');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const VERSION = (JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf-8')) as { version: string }).version;

const BASE = 'http://127.0.0.1:3456';
/** The hosted demo's server with its analytics on (tests-e2e/support/consent-server.ts) and its count sink. */
const HOSTED = 'http://127.0.0.1:3464';
const SINK = 'http://127.0.0.1:3465';

const VIEWPORTS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }] as const;
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];

/** The sections below the first screen, in page order, each with its heading and lead as the feature list writes them. */
const SECTIONS = [
  {
    id: 'scenarios',
    heading: 'Start from a scenario',
    lead: 'The engine ships with 8 scenarios, each one JSON file. All 8 scenario files on GitHub',
  },
  {
    id: 'use-cases',
    heading: 'What you can test with it',
    lead: 'Any domain where testing decisions before making them reduces risk. The engine is domain-agnostic; the scenario contract names the world.',
  },
  {
    id: 'get-started',
    heading: 'Use it today',
    lead: 'Paracosm is open source and its dashboard is live. Try it in the browser, free or on your own key from Settings, install it from npm, or read the API docs.',
  },
  { id: 'how-it-works', heading: 'How it works, in full', lead: null },
  { id: 'faq', heading: 'Questions people ask', lead: null },
] as const;

const SCENARIO_ROWS = [
  'Mars Genesis', 'Lunar Outpost', 'Atlas Lab', 'Dual Superintelligence Council', 'Q-Scope Corp', 'Deep Ocean Station', 'T2D + GLP-1 Care', 'First Week With a Tool',
];
/** A what-if a visitor writes into Bring your own what-if. */
/** The keys of the rows that run on the Run tab's Digital twin side, each with its own scenario's example filled: T2D + GLP-1 Care and First Week With a Tool. */
const TWIN_KEYS = [
  '/sim?tab=quickstart&make=twin&twin=t2d-glp1-protocol',
  '/sim?tab=quickstart&make=twin&twin=product-first-week',
];
const OWN_WHAT_IF = 'What if a port city closes its harbour for a week?';
/** A what-if of 200 characters or more: the demo compiles it into a scenario and starts its run. */
const OWN_LONG_WHAT_IF = 'What if a port city closes its harbour for a week while a storm surge threatens the breakwater, '
  + 'the ferries stop running, the hospital works on generators, and two harbour masters disagree on whether to '
  + 'evacuate the low districts first?';
/** What the field says of a what-if under the 200 characters the demo compiles. */
const ownShort = (text: string): string => `Write ${200 - text.trim().length} more characters to run this what-if.`;
/** The most the field sends in the address: Quickstart reads the prompt with no limit of its own. */
const OWN_MOST = 4000;
/** The most bytes the prompt takes in the address as the form encodes it, half of Node's default 16 KiB for a request's headers. */
const OWN_ROOM = 8000;
/** What the field holds with scripts off: a character takes at most 9 bytes in the address, so 880 fit in OWN_ROOM. */
const OWN_SCRIPTLESS = 880;
/** The line the field shows when it cuts text to fit. */
const OWN_CUT = 'Cut to fit. The field holds up to 4,000 characters, fewer for writing such as Chinese or Russian.';
const USES = [
  'Alignment red-teaming', 'Game design playtesting', 'Policy simulation', 'Corporate strategy', 'Wargaming and scenario planning', 'Digital-twin medicine',
];
const WAYS = ['In your browser', 'From npm', 'The references'];
const TABS = ['Quickstart', 'JSON contract', 'Granular API', 'Counterfactuals', 'Trait models', 'HTTP', 'CLI'];
const HOW_FOLDS = [
  'What Paracosm actually is',
  'The whole system, drawn',
  'Structured state, deterministic spine',
  'Grounded compile',
  'Runtime tool forging (AgentOS)',
  'Personality-driven counterfactuals',
  'What’s a world model?',
  'Paracosm against AutoGen, CrewAI and LangGraph',
];
const QUESTION_GROUPS: Array<[string, number]> = [['Cost and access', 4], ['What it is', 5], ['How a run works', 6], ['Build with it', 5]];
const CLOSING = {
  heading: 'Same start, same seed, divergent timelines.',
  paragraph: 'Compile a brief, change one thing between the timelines, such as who leads or an event at any turn, and watch where each one ends up.',
  who: 'Built by Frame.dev',
  builder: 'Paracosm is built by Frame.dev, the team behind AgentOS, the agent runtime it runs on.',
  teachers: 'For teachers: run a simulation yourself and show it to your class, or share its replay link. A replay only plays back a finished run, and sends nothing new to an AI model.',
};

/** Master's headings that the decided words rename, each with the words that now hold it. */
const RENAMED: Record<string, string> = {
  'Trait Models': 'Trait models',
  'What paracosm actually is': 'What Paracosm actually is',
  'Seven scenarios to start from': 'Start from a scenario',
  'Mars Genesis · 100 colonists · Flagship': 'Mars Genesis',
  'Lunar Outpost · 50 crew · Proven': 'Lunar Outpost',
  'Atlas Lab · 480 researchers · Frontier AI': 'Atlas Lab',
  'Dual Superintelligence Council · 30 council members · AI governance': 'Dual Superintelligence Council',
  'Q-Scope Corp · 40 employees · Corporate strategy': 'Q-Scope Corp',
  'Deep Ocean Station · 50 crew · Closed habitat': 'Deep Ocean Station',
  'T2D + GLP-1 Care · 1 patient · Digital-twin medicine': 'T2D + GLP-1 Care',
  'Where decision teams use Paracosm': 'What you can test with it',
  'Use Paracosm today': 'Use it today',
  'Run a simulation in your browser': 'In your browser',
  'Install the package': 'From npm',
  'Read the API references': 'The references',
  'Compare paracosm vs AutoGen / CrewAI / LangGraph Click to expand · feature-by-feature': 'Paracosm against AutoGen, CrewAI and LangGraph',
  'Frequently asked questions': 'Questions people ask',
  'Same world, same kernel, same seed, divergent events and futures.': CLOSING.heading,
};

/**
 * Master's code samples as the page serves them now: the Quickstart's first comment is the decided one, the command line
 * prints the running version, and the models named are the ones a run defaults to since the move to GPT-6.
 */
const EXPECTED_CODE = MASTER_CODE.map(({ id, text }) => {
  if (id === 'quickstart-code') return { id, text: text.replace(/^\/\/[^\n]*/, '// A brief in. Three leaders and three runs out.') };
  if (id === 'cli-code') return { id, text: text.replace('paracosm 0.7.x', `paracosm ${VERSION}`) };
  return { id, text: text.replaceAll("'gpt-5.4'", "'gpt-6.2-sol'").replace('(gpt-5.4-mini)', '(gpt-6.1-terra)') };
});

/**
 * The typographic roles of a timeline and of a scenario's card, each with
 * the elements that set it and the one face, size and weight it takes:
 * Inter for the words a person reads, JetBrains Mono for the run's data,
 * labels and figures. A section heading takes one value at each width.
 */
const ROLES: Record<string, { selectors: string[]; face: 'inter' | 'jetbrains mono'; size?: string; weight: string }> = {
  title: { selectors: ['.lp-replay-title', '.lp-scn-name', '.lp-use-name'], face: 'inter', size: '18px', weight: '600' },
  leader: { selectors: ['.lp-name'], face: 'inter', size: '18px', weight: '600' },
  event: { selectors: ['.lp-event'], face: 'inter', size: '18px', weight: '600' },
  decision: { selectors: ['.lp-decision'], face: 'inter', size: '18px', weight: '400' },
  line: { selectors: ['.lp-verdict', '.lp-scn-summary', '.lp-use-text'], face: 'inter', size: '18px', weight: '400' },
  outcome: { selectors: ['.lp-outcome'], face: 'inter', size: '15px', weight: '600' },
  label: { selectors: ['.lp-tag', '.lp-label'], face: 'jetbrains mono', size: '15px', weight: '400' },
  figure: { selectors: ['.lp-replay-figures', '.lp-figures', '.lp-scn-size', '.lp-use-line'], face: 'jetbrains mono', size: '15px', weight: '400' },
  heading: { selectors: ['.lp-h2'], face: 'inter', weight: '600' },
};

/** Opens / in one look and size, collecting every page error. */
async function open(browser: Browser, look: Look, options: BrowserContextOptions & { base?: string; path?: string; route?: (url: URL) => boolean; init?: () => void } = {}): Promise<{ page: Page; errors: string[]; close: () => Promise<void> }> {
  const { base = BASE, path: at = '/', route, init, ...contextOptions } = options;
  const context = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 }, ...contextOptions });
  if (route) await context.route(route, answer => answer.fulfill({ contentType: 'text/javascript', body: '' }));
  if (init) await context.addInitScript(init);
  await context.addInitScript((chosen) => {
    try { localStorage.setItem('paracosm-theme', chosen); } catch { /* storage refused: the look stays the default */ }
  }, look);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(at);
  await page.evaluate(() => document.fonts.ready);
  return { page, errors, close: () => context.close() };
}

const section = (page: Page, id: string) => page.locator(`section#${id}`);
const words = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Opens every fold below the first screen, the uses one by one aside. */
async function openEveryFold(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const fold of document.querySelectorAll<HTMLDetailsElement>('main details:not([name])')) fold.open = true;
  });
}

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`the page below the first screen reads its decided words at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, look, { viewport, reducedMotion: 'reduce' });
      try {
        // The sections stand in their order, each an h2 with its lead.
        const order = await page.locator('main > section').evaluateAll(sections => sections.map(s => s.id || s.className));
        // The closing band is the page's last section: Privacy and Terms are pages of their own.
        const expectedOrder = ['top', ...SECTIONS.map(s => s.id), 'banner'];
        expect(order, 'the sections in page order').toEqual(expectedOrder);
        for (const { id, heading, lead } of SECTIONS) {
          await expect(section(page, id).locator('h2').first(), `#${id}'s heading`).toHaveText(heading);
          if (lead) expect(words(await section(page, id).locator('.lp-sec-lead').first().textContent()), `#${id}'s lead`).toBe(lead);
        }

        // Start from a scenario: Bring your own what-if first, its field and its key, then eight rows, each with its file's summary and a key that runs it; no written what-ifs.
        const scenarios = section(page, 'scenarios');
        expect(await scenarios.locator('h3').allTextContents()).toEqual(['Bring your own what-if', 'Or start from one of the 8 scenarios']);
        await expect(scenarios.getByLabel('Your what-if', { exact: true })).toHaveAttribute('placeholder', OWN_WHAT_IF);
        await expect(scenarios.getByRole('button', { name: 'Run this what-if', exact: true })).toBeVisible();
        expect(await scenarios.locator('.lp-scn-name').allTextContents()).toEqual(SCENARIO_ROWS);
        await expect(scenarios.locator('.lp-scn .lp-label'), 'no row carries a SCENARIO tag').toHaveCount(0);
        // The field's label is read by screen readers and not shown under the form's one heading.
        const ownLabel = await scenarios.locator('label[for="lp-own-field"]').boundingBox();
        expect(ownLabel && ownLabel.width <= 1 && ownLabel.height <= 1, 'the field\'s label takes no room under the heading').toBe(true);
        const runKeys = scenarios.locator('a.lp-scn-run');
        expect(await runKeys.evaluateAll(keys => keys.map(key => key.textContent))).toEqual(SCENARIO_ROWS.map(name => `Run this scenario: ${name}`));
        const hrefs: string[] = [];
        for (const key of await runKeys.all()) {
          await expect(key, 'each scenario has a visible key that runs it').toBeVisible();
          const href = (await key.getAttribute('href')) ?? '';
          hrefs.push(href);
          expect(TWIN_KEYS.includes(href) || /^\/sim\/scenario\/[a-z0-9-]+\?start=1$/.test(href), `a key starts a scenario's run or opens the Digital twin side on its scenario, not ${href}`).toBe(true);
          const box = await key.boundingBox();
          expect(box && box.height >= 44, 'the key is at least 44 px tall').toBe(true);
        }
        for (const twinKey of TWIN_KEYS) {
          expect(hrefs.filter(href => href === twinKey), `one key opens the Digital twin side at ${twinKey}`).toHaveLength(1);
        }
        if (viewport.width >= 760) {
          // The key reads "Run this scenario": on screen its two parts stand apart, never "Runthis".
          const gaps = await runKeys.evaluateAll(keys => keys.map(key => {
            const range = document.createRange();
            range.selectNodeContents(key.firstChild as Node);
            const run = range.getBoundingClientRect();
            const more = (key.querySelector('.lp-scn-run-more') as HTMLElement).getBoundingClientRect();
            return more.left - run.right;
          }));
          for (const gap of gaps) expect(gap, 'the space between Run and this scenario').toBeGreaterThanOrEqual(3);
        }
        await expect(scenarios.locator('.lp-whatif'), 'no written what-if is left').toHaveCount(0);

        // What you can test with it: six uses in their order, the first open.
        const uses = section(page, 'use-cases');
        expect(await uses.locator('.lp-use-name').allTextContents()).toEqual(USES);
        expect(await uses.locator('details[open] .lp-use-name').allTextContents()).toEqual([USES[0]]);
        await expect(uses.locator('details[open]')).toContainText('The kernel is seeded, and replay checks a saved run step by step without a model call.');
        await expect(uses.locator('details[open]')).toContainText('Two lab directors decide whether a new model is ready to release.');

        // Use it today: three ways, the examples' seven names, Quickstart open, and the folds.
        const today = section(page, 'get-started');
        expect(await today.locator('.lp-way h3').allTextContents()).toEqual(WAYS);
        await expect(today.getByRole('heading', { name: 'Seven entry points, one engine' })).toBeVisible();
        await expect(today.getByText('Every path returns the same Zod-validated RunArtifact.')).toBeVisible();
        expect(await today.locator('[role="tab"]').allTextContents()).toEqual(TABS);
        await expect(today.locator('[role="tab"][aria-selected="true"]')).toHaveText('Quickstart');
        expect(await today.locator('.lp-fold-title').allTextContents()).toEqual(['Run it end to end', 'Run the dashboard on your machine', 'Install with pnpm, bun or globally', 'The three ways, in full']);

        // How it works, in full: eight fold rows, all closed; the questions in four groups with Is Paracosm free? open.
        const how = section(page, 'how-it-works');
        expect(await how.locator('.lp-fold-title').allTextContents()).toEqual(HOW_FOLDS);
        expect(await how.locator('details[open]').count(), 'every How it works row starts closed').toBe(0);
        const faq = section(page, 'faq');
        for (const [label, count] of QUESTION_GROUPS) {
          const group = faq.locator('.lp-qgroup', { has: page.getByRole('heading', { name: label, exact: true }) });
          await expect(group.locator('details'), `${label} holds ${count} questions`).toHaveCount(count);
        }
        expect(await faq.locator('details').count()).toBe(20);
        expect(await faq.locator('details[open] .lp-fold-title').allTextContents()).toEqual(['Is Paracosm free?']);

        // The closing band: its words, its one filled key and the install field, then who builds it.
        const band = page.locator('section.banner');
        await expect(band.locator('h2').first()).toHaveText(CLOSING.heading);
        await expect(band.getByText(CLOSING.paragraph, { exact: true })).toBeVisible();
        const key = band.getByRole('link', { name: /^Run a what-if: / });
        await expect(key).toHaveAttribute('href', '/sim?start=1');
        await expect(key).toHaveAttribute('data-lp-demo', 'closing');
        await expect(band.getByRole('region', { name: 'The npm install line' })).toHaveText('npm install paracosm');
        await band.locator('.lp-field-box').hover();
        await expect(band.getByRole('button', { name: 'Copy the install line' })).toBeVisible();
        await expect(band.getByRole('heading', { name: CLOSING.who })).toBeVisible();
        await expect(band.getByText(CLOSING.builder, { exact: true })).toBeVisible();
        await expect(band.getByText(CLOSING.teachers, { exact: true })).toBeVisible();

        // The foot: one list of links and one closing line, with no group headings.
        await expect(page.locator('footer').getByRole('navigation', { name: 'Footer', exact: true }).getByRole('link')).toHaveText(FOOT_LINKS.map(link => link.label));
        await expect(page.locator('footer h2, footer h3')).toHaveCount(0);
        await expect(page.locator('footer .ft-copy')).toHaveText(FOOT_LINE);

        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });

    test(`body text, headings and every other word hold their floors below the first screen at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, look, { viewport, reducedMotion: 'reduce' });
      try {
        await openEveryFold(page);
        const parts = [...SECTIONS.map(s => section(page, s.id)), page.locator('section.banner'), page.locator('footer')];
        for (const part of parts) {
          const measured = await measureText(page, part);
          expect(measured.length, 'the part has words to measure').toBeGreaterThan(0);
          // The foot's words are links and labels, held at 15 px: it marks no body text and no heading.
          if (await part.evaluate(el => el.tagName !== 'FOOTER')) {
            expect(measured.some(m => m.role === 'body'), 'the part marks its body text').toBe(true);
            expect(measured.some(m => m.role === 'heading'), 'the part marks its headings').toBe(true);
          }
          // The filled key's label is the page's named exception, as on the first screen.
          const under = failures(measured).filter(word => !/lp-key/.test(word.selector));
          expect(under.map(saidOf), `words under their floors at ${viewport.width} px, ${look}`).toEqual([]);
        }
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

for (const viewport of VIEWPORTS) {
  test(`each role of a timeline and of a scenario's card takes one face, size and weight at ${viewport.width} px`, async ({ browser }) => {
    const { page, errors, close } = await open(browser, 'dark', { viewport, reducedMotion: 'reduce' });
    try {
      const replay = page.getByRole('region', { name: 'A saved run of Mars Genesis, replayed' });
      await expect(replay).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
      const measure = (selector: string) => page.locator(selector).evaluateAll(elements => elements.map(element => {
        const style = getComputedStyle(element);
        const face = style.fontFamily.split(',')[0].replace(/["']/g, '').trim().toLowerCase();
        return `${face}|${style.fontSize}|${style.fontWeight}`;
      }));
      // Under reduced motion the replay rests on the verdict, which draws the verdict's line.
      const atVerdict = new Map<string, string[]>();
      for (const rule of Object.values(ROLES)) {
        for (const selector of rule.selectors) atVerdict.set(selector, await measure(selector));
      }
      // Step back from the verdict to the first turn, so the turn's own lines are drawn.
      const runLine = replay.getByRole('slider', { name: 'Turns' });
      for (let i = 0; i < 12 && Number(await runLine.inputValue()) > 1; i++) await replay.getByRole('button', { name: 'Previous turn' }).click();
      expect(Number(await runLine.inputValue())).toBe(1);
      await openEveryFold(page);

      for (const [role, rule] of Object.entries(ROLES)) {
        const seen = new Set<string>();
        for (const selector of rule.selectors) {
          const styles = [...(atVerdict.get(selector) ?? []), ...await measure(selector)];
          expect(styles.length, `${role}: ${selector} is set on the page`).toBeGreaterThan(0);
          for (const style of styles) seen.add(style);
        }
        expect([...seen], `${role} takes one face, size and weight`).toHaveLength(1);
        const [face, size, weight] = [...seen][0].split('|');
        expect(face, `${role}'s face`).toBe(rule.face);
        expect(weight, `${role}'s weight`).toBe(rule.weight);
        if (rule.size) expect(size, `${role}'s size`).toBe(rule.size);
      }
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  });
}

/** Bring your own what-if's parts, in the scenarios section. */
function ownWhatIf(page: Page): { field: Locator; key: Locator; note: Locator; count: Locator } {
  const scenarios = section(page, 'scenarios');
  return {
    field: scenarios.getByLabel('Your what-if', { exact: true }),
    key: scenarios.getByRole('button', { name: 'Run this what-if', exact: true }),
    note: scenarios.locator('.lp-own-note'),
    count: scenarios.locator('.lp-own-count'),
  };
}

for (const width of [320, 390, 1440]) {
  for (const look of LOOKS) {
    test(`Start from a scenario is one column at ${width} px in the ${look} look, and Run this what-if runs a what-if of 200 characters or more`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, look, { viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      try {
        const scenarios = section(page, 'scenarios');
        const { field, key, note } = ownWhatIf(page);
        await expect(scenarios.locator('.lp-whatif'), 'no written what-if is left').toHaveCount(0);
        await field.scrollIntoViewIfNeeded();

        // One column: the field and the scenario list share their left edge, the list spans the column,
        // the key stands beside the field on its row, and the list comes after it.
        const shape = await scenarios.evaluate((el) => {
          const rect = (selector: string) => {
            const part = el.querySelector<HTMLElement>(selector);
            if (!part) throw new Error(`${selector} is not in the section`);
            const box = part.getBoundingClientRect();
            return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width };
          };
          return { column: rect('.lp-sec-col'), field: rect('textarea[name="prompt"]'), key: rect('button[type="submit"]'), list: rect('.lp-scn-list') };
        });
        expect(Math.abs(shape.field.left - shape.list.left), `the field and the list share their left edge at ${width} px`).toBeLessThanOrEqual(1);
        expect(Math.abs(shape.list.left - shape.column.left), `the list starts at the column's edge at ${width} px`).toBeLessThanOrEqual(1);
        expect(Math.abs(shape.list.width - shape.column.width), `the list spans the column at ${width} px`).toBeLessThanOrEqual(1);
        expect(Math.abs(shape.key.right - shape.column.right), `the field's row spans the column at ${width} px`).toBeLessThanOrEqual(1);
        expect(shape.key.left, `the key stands beside the field at ${width} px`).toBeGreaterThanOrEqual(shape.field.right);
        expect(shape.key.top < shape.field.bottom && shape.field.top < shape.key.bottom, `the field and the key share one row at ${width} px`).toBe(true);
        expect(shape.list.top, `the scenarios come after the field at ${width} px`).toBeGreaterThan(shape.field.bottom);

        // An empty field stays on the page, says so beside the field and keeps focus in it.
        await key.click();
        await expect(note).toHaveText('Write a what-if first');
        await expect(note).toHaveAttribute('aria-live', 'polite');
        await expect(field).toBeFocused();
        await expect(page).toHaveURL(url => url.pathname === '/');

        // A what-if under the 200 characters the demo compiles stays too, and says how many more it needs.
        await field.fill(OWN_WHAT_IF);
        await expect(note).toHaveText('');
        await key.click();
        await expect(note).toHaveText(ownShort(OWN_WHAT_IF));
        await expect(field).toBeFocused();
        await expect(page).toHaveURL(url => url.pathname === '/');

        // A what-if of 200 characters or more goes to the demo with its text, which compiles it and starts its run on Watch.
        await field.fill(OWN_LONG_WHAT_IF);
        await expect(note).toHaveText('');
        expect(errors, 'no page error on the landing page').toEqual([]);
        await key.click();
        await expect(page).toHaveURL(url => url.pathname === '/sim' && url.searchParams.get('prompt') === OWN_LONG_WHAT_IF);
        await expect(page.locator('#tabpanel-sim')).toBeVisible();
        await expect(page.locator('#quickstart-seed-field')).toHaveValue(OWN_LONG_WHAT_IF);
      } finally {
        await close();
      }
    });
  }
}

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`sections open with their heading alone, with no uppercase tag or glyph, at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, look, { viewport, reducedMotion: 'reduce' });
      try {
        await openEveryFold(page);
        // Every section heading opens with its words: no glyph drawn before or after it.
        const marks = await page.locator('main .lp-h2').evaluateAll(headings => headings.map(heading => ({
          heading: heading.textContent!.trim(),
          before: getComputedStyle(heading, '::before').content,
          after: getComputedStyle(heading, '::after').content,
        })));
        expect(marks.length, 'the section headings').toBeGreaterThan(0);
        for (const mark of marks) {
          expect(mark.before, `${mark.heading}: nothing before the heading`).toBe('none');
          expect(mark.after, `${mark.heading}: nothing after the heading`).toBe('none');
        }
        // Start from a scenario, What you can test with it and the questions: no element set in capitals by its style or as written.
        for (const id of ['scenarios', 'use-cases', 'faq']) {
          const shouted = await section(page, id).evaluate(root => Array.from(root.querySelectorAll<HTMLElement>('*'))
            .filter(el => el.getClientRects().length > 0 && el.closest('details:not([open])') === null)
            .flatMap((el) => {
              const own = Array.from(el.childNodes).filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent!.trim()).join(' ').trim();
              if (!own) return [];
              const styled = getComputedStyle(el).textTransform === 'uppercase';
              // A short line of capitals with no small letter, typed that way: a tag. A link or code that names
              // something in capitals (OASIS, FAQ, JSON) is a name, not a tag.
              const typed = !el.matches('a, code, abbr, kbd') && own.length <= 24 && /^[\p{Lu}\s]+$/u.test(own) && /\p{Lu}.*\p{Lu}/u.test(own);
              return styled || typed ? [`${el.tagName.toLowerCase()}.${el.className}: ${own}`] : [];
            }));
          expect(shouted, `#${id}: no uppercase tag`).toEqual([]);
        }
        // Each use shows its scenario or prompt in a plain sentence-case line, with no tag of its own.
        const uses = section(page, 'use-cases');
        await expect(uses.locator('.lp-label'), 'no SCENARIO or PROMPT tag').toHaveCount(0);
        const leads = await uses.locator('.lp-use-example').evaluateAll(lines => lines.map(line => line.textContent!.trim()));
        expect(leads.length, 'each use names its example').toBe(6);
        for (const lead of leads) {
          // "Prompt: A mid-size city ..." opens with a one-letter word, so the
          // capital alone opens the line; the rest carries small letters, so it
          // is not typed in capitals.
          expect(lead, 'the example opens with its kind and a capital').toMatch(/^(Scenario|Prompt): \p{Lu}/u);
          expect(lead.replace(/^(Scenario|Prompt): /u, ''), 'the example reads in sentence case, not capitals').toMatch(/\p{Ll}/u);
        }
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test('Bring your own what-if holds 4,000 characters, says so near the limit and when it cuts, and sends on Ctrl or Cmd and Enter', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 390, height: 844 } });
  try {
    const { field, note, count } = ownWhatIf(page);
    await field.scrollIntoViewIfNeeded();

    // Short text shows no counter; near the limit the counter shows the count.
    await field.fill(OWN_WHAT_IF);
    await expect(count).toBeHidden();
    await field.fill('a'.repeat(3700));
    await expect(count).toBeVisible();
    await expect(count).toHaveText('3,700 characters, 92% of what this field holds');

    // Longer text is cut to the limit, and the field says it was cut.
    await field.fill('b'.repeat(OWN_MOST + 500));
    expect((await field.inputValue()).length).toBe(OWN_MOST);
    await expect(count).toHaveText('4,000 characters, 100% of what this field holds');
    await expect(note).toHaveText(OWN_CUT);

    // Ctrl or Cmd and Enter in the field sends it as the key does.
    await field.fill(OWN_LONG_WHAT_IF);
    await expect(note).toHaveText('');
    expect(errors, 'no page error on the landing page').toEqual([]);
    await field.press('ControlOrMeta+Enter');
    await expect(page).toHaveURL(url => url.pathname === '/sim' && url.searchParams.get('prompt') === OWN_LONG_WHAT_IF);
  } finally {
    await close();
  }
});

test('a paste into the middle keeps the text after it, and a character at the limit is kept whole or left out', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 390, height: 844 } });
  try {
    const { field, note } = ownWhatIf(page);
    await field.scrollIntoViewIfNeeded();

    // 50 characters pasted at 1,995 of 3,990: the first 10 fit, and the draft's own ending stays.
    await field.fill('a'.repeat(1995) + 'b'.repeat(1995));
    await field.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(1995, 1995));
    await page.keyboard.insertText('x'.repeat(50));
    const pasted = await field.inputValue();
    expect(pasted.length).toBe(OWN_MOST);
    expect(pasted.startsWith('a'.repeat(1995) + 'x'.repeat(10)), 'the paste is cut where it went in').toBe(true);
    expect(pasted.endsWith('b'.repeat(1995)), 'the draft keeps its ending').toBe(true);
    expect(await field.evaluate((el: HTMLTextAreaElement) => el.selectionStart), 'the caret stays after the pasted words').toBe(2005);
    await expect(note).toHaveText(OWN_CUT);

    // An emoji that would pass the limit is left out whole, never half of it.
    await field.fill('a'.repeat(OWN_MOST - 1));
    await field.press('End');
    await page.keyboard.insertText('\u{1F600}');
    const ended = await field.inputValue();
    expect(ended).toBe('a'.repeat(OWN_MOST - 1));
    expect(/[\uD800-\uDBFF]$/.test(ended), 'no half of an emoji').toBe(false);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('writing that takes more room in the address is cut to fit, and still opens Quickstart', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 900 } });
  try {
    const { field, key, note, count } = ownWhatIf(page);
    await field.scrollIntoViewIfNeeded();
    // 2,000 characters of Chinese take 18,000 bytes in the address, past what the server reads.
    await field.fill('港'.repeat(2000));
    const kept = await field.inputValue();
    const bytes = await page.evaluate((text) => new URLSearchParams([['prompt', text]]).toString().length - 'prompt='.length, kept);
    expect(bytes, 'the address holds the prompt in its room').toBeLessThanOrEqual(OWN_ROOM);
    expect(kept.length, 'as many whole characters as the room holds').toBe(Math.floor(OWN_ROOM / 9));
    await expect(note).toHaveText(OWN_CUT);
    await expect(count).toHaveText(`${kept.length} characters, 99% of what this field holds`);
    expect(errors).toEqual([]);
    await key.click();
    await expect(page).toHaveURL(url => url.pathname === '/sim' && url.searchParams.get('prompt') === kept);
    await expect(page.locator('#quickstart-seed-field')).toHaveValue(kept);
  } finally {
    await close();
  }
});

test('with scripts off the field holds what fits the address, and the longest Chinese what-if it holds opens /sim', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto('/');
    const field = page.locator('#lp-own-field');
    const most = Number(await field.getAttribute('maxlength'));
    expect(most, 'the field carries a limit of its own').toBeGreaterThan(0);
    // A character takes at most 9 bytes in the address, so the limit keeps any text within the room the server reads.
    expect(most * 9, 'the longest text the field holds fits the address').toBeLessThanOrEqual(OWN_ROOM);
    expect(most).toBe(OWN_SCRIPTLESS);
    const kept = '港'.repeat(most);
    await field.fill(kept);
    const [response] = await Promise.all([
      page.waitForResponse(answer => new URL(answer.url()).pathname === '/sim' && answer.request().resourceType() === 'document'),
      page.locator('form.lp-own button[type="submit"]').click(),
    ]);
    expect(response.status(), 'the server reads the request').toBeLessThan(400);
    await expect(page).toHaveURL(url => url.pathname === '/sim' && url.searchParams.get('prompt') === kept);
  } finally {
    await context.close();
  }
});

test('every link, code sample, caption and fact heading of master’s sections is still on the page', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark');
  try {
    const hrefs = new Set(await page.locator('a[href]').evaluateAll(links => links.map(link => link.getAttribute('href') ?? '')));
    expect(MASTER_LINKS.filter(href => !hrefs.has(href)), 'master’s links missing from the page').toEqual([]);

    const served = await page.locator('.lp-code-body').evaluateAll(bodies => bodies.map(body => (body.textContent ?? '').trim()));
    for (const { id, text } of EXPECTED_CODE) {
      expect(served.includes(text.trim()), `master's code sample ${id} is served word for word`).toBe(true);
    }
    expect(await page.locator('.lp-field-line').allTextContents(), 'the install line is served in its fields').toContain('npm install paracosm');

    const text = words(await page.locator('body').textContent());
    for (const caption of MASTER_CODE_CAPTIONS) expect(text.includes(words(caption)), `the caption "${caption}"`).toBe(true);
    for (const heading of MASTER_HEADINGS) {
      const now = RENAMED[heading] ?? heading;
      expect(text.includes(words(now)), `master's heading "${heading}" stands on the page as "${now}"`).toBe(true);
    }
    // The blog is the header's Blog key, which stays in the row's markup where the row folds it into More.
    await expect(page.locator(`.sh-bar .sh-keys a.sh-key[href="${BLOG_IN_HEADER}"]`), 'the blog is in the header').toHaveCount(1);
    // The links that left with the Privacy text and the old foot are served by the pages that hold them now.
    for (const { href, on } of MOVED_LINKS) {
      const moved = await page.request.get(BASE + on);
      expect(moved.status(), `${on} answers`).toBe(200);
      expect(await moved.text(), `${on} serves ${href}`).toContain(`href="${href}"`);
    }
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('every fold opens by pointer and by keyboard, the tabs switch the example in view, and Copy copies it', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'light', { permissions: ['clipboard-read', 'clipboard-write'] });
  try {
    // A scenario row opens by pointer and closes by keyboard.
    const mars = section(page, 'scenarios').locator('details', { has: page.locator('.lp-scn-name', { hasText: 'Mars Genesis' }) });
    await mars.locator('summary').click();
    await expect(mars).toHaveAttribute('open', '');
    await expect(mars).toContainText('100 colonists · 5 depts · 6 turns · 50 simulated years · landing 2035');
    await mars.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(mars).not.toHaveAttribute('open', '');

    // A How it works row opens by keyboard.
    const compare = section(page, 'how-it-works').locator('details#compare');
    await compare.locator('summary').focus();
    await page.keyboard.press('Space');
    await expect(compare).toHaveAttribute('open', '');
    await expect(compare.locator('table')).toBeVisible();

    // A use opens by pointer and the open one closes: one use is open at a time.
    const uses = section(page, 'use-cases');
    await uses.locator('summary', { hasText: 'Policy simulation' }).click();
    expect(await uses.locator('details[open] .lp-use-name').allTextContents()).toEqual(['Policy simulation']);
    await expect(uses.locator('details[open]')).toContainText('Prompt: A mid-size city of 650,000');

    // The tabs: a press shows its example; the arrow keys move between tabs.
    const today = section(page, 'get-started');
    await today.getByRole('tab', { name: 'HTTP' }).click();
    await expect(today.getByRole('tab', { name: 'HTTP' })).toHaveAttribute('aria-selected', 'true');
    await expect(today.getByRole('tabpanel')).toHaveCount(1);
    await expect(today.getByRole('tabpanel')).toContainText('PARACOSM_ENABLE_SIMULATE_ENDPOINT=true paracosm dashboard');
    await page.keyboard.press('ArrowRight');
    await expect(today.getByRole('tab', { name: 'CLI' })).toHaveAttribute('aria-selected', 'true');
    await expect(today.getByRole('tab', { name: 'CLI' })).toBeFocused();
    await expect(today.getByRole('tabpanel')).toContainText(`paracosm ${VERSION}`);
    await page.keyboard.press('Home');
    await expect(today.getByRole('tab', { name: 'Quickstart' })).toHaveAttribute('aria-selected', 'true');

    // Copy on the open example puts it on the clipboard.
    const panel = today.getByRole('tabpanel');
    // Copy shows once its block is pointed at.
    await panel.locator('.lp-code').first().hover();
    await panel.getByRole('button', { name: 'Copy the example' }).first().click();
    await expect(panel.locator('.lp-code-status').first()).toHaveText('The code was copied.');
    const quickstart = EXPECTED_CODE.find(code => code.id === 'quickstart-code')?.text ?? '';
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(quickstart.trim());

    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('on a phone one key names the open example and opens a one-column list of all seven', async ({ browser }) => {
  for (const width of [320, 390]) {
    const { page, errors, close } = await open(browser, 'dark', { viewport: { width, height: 844 } });
    try {
      const today = section(page, 'get-started');
      await expect(today.locator('[role="tablist"]')).toBeHidden();
      const key = today.getByRole('button', { name: /^Quickstart, 1 of 7/ });
      await key.scrollIntoViewIfNeeded();
      await key.click();
      await expect(key).toHaveAttribute('aria-expanded', 'true');
      const list = today.getByRole('listbox', { name: 'Examples' });
      await expect(list.getByRole('option')).toHaveText(TABS);
      const sideways = await list.evaluate(el => ({ scroll: el.scrollWidth - el.clientWidth, overflowX: getComputedStyle(el).overflowX }));
      expect(sideways.scroll, `the list does not scroll sideways at ${width} px`).toBeLessThanOrEqual(0);
      expect(sideways.overflowX === 'scroll' || sideways.overflowX === 'auto', `the list holds no sideways scroll at ${width} px`).toBe(false);
      await list.getByRole('option', { name: 'HTTP' }).click();
      await expect(list).toBeHidden();
      await expect(today.getByRole('button', { name: /^HTTP, 6 of 7/ })).toBeFocused();
      await expect(today.locator('[role="tabpanel"]:visible')).toContainText('curl -X POST http://localhost:3456/simulate');
      // The keyboard: Escape closes the list and gives focus back to the key.
      await today.getByRole('button', { name: /^HTTP, 6 of 7/ }).click();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Escape');
      await expect(list).toBeHidden();
      await expect(today.getByRole('button', { name: /^HTTP, 6 of 7/ })).toBeFocused();
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  }
});

/** The demo's files, as the page names them. */
const DEMO = {
  video: '/demo/press-2026-12-16.mp4',
  poster: '/demo/press-2026-12-16-poster.jpg',
  captions: '/demo/press-2026-12-16.vtt',
  chapters: '/demo/press-2026-12-16-chapters.vtt',
} as const;
/**
 * A three-second VP8 clip the test browser can decode. Playwright's Chromium
 * build has no H.264 decoder, so where the browser cannot play the demo's own
 * file the play check serves this clip at the video's address; the demo's own
 * file is read from the server by request in the test after it. Made with:
 * ffmpeg -f lavfi -i testsrc2=duration=3:size=320x180:rate=10 -c:v libvpx -b:v 40k -g 10 -an demo-stand-in.webm
 */
const STAND_IN = readFileSync(path.join(ROOT, 'tests-e2e/fixtures/demo-stand-in.webm'));

for (const viewport of VIEWPORTS) {
  test(`the demo video stands in the page with its poster and plays in place on one press at ${viewport.width} px`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: BASE, viewport, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      const posterAnswers: number[] = [];
      page.on('response', (response) => {
        if (new URL(response.url()).pathname === DEMO.poster) posterAnswers.push(response.status());
      });
      // The browser's own H.264 support decides which bytes the play check reads.
      await page.goto('/about');
      const playsMp4 = await page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"') !== '');
      if (!playsMp4) await context.route(`**${DEMO.video}`, route => route.fulfill({ status: 200, contentType: 'video/webm', body: STAND_IN }));

      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      const way = section(page, 'get-started').locator('.lp-way').first();
      await expect(way.locator('h3')).toHaveText('In your browser');
      const video = way.locator('video');

      // Without any press: the video is in the page, in the first way, with its poster, its controls and its tracks.
      await expect(page.locator('video')).toHaveCount(1);
      await expect(video).toBeVisible();
      await expect(video).toHaveAttribute('src', DEMO.video);
      await expect(video).toHaveAttribute('poster', DEMO.poster);
      await expect(video).toHaveAttribute('preload', 'metadata');
      await expect(video).toHaveAttribute('width', '1280');
      await expect(video).toHaveAttribute('height', '720');
      await expect(video).toHaveJSProperty('controls', true);
      await expect(video).toHaveJSProperty('playsInline', true);
      await expect(video).toHaveJSProperty('autoplay', false);
      await expect(video).toHaveJSProperty('paused', true);
      expect(await video.evaluate((el: HTMLVideoElement) => el.currentTime), 'the video rests at its start').toBe(0);
      const captions = video.locator('track[kind="captions"]');
      await expect(captions).toHaveAttribute('src', DEMO.captions);
      await expect(captions).toHaveAttribute('srclang', 'en');
      await expect(captions).toHaveJSProperty('default', false);
      await expect(video.locator('track[kind="chapters"]')).toHaveAttribute('src', DEMO.chapters);

      // No key opens it and no dialog holds it.
      await expect(page.getByRole('button', { name: /^Watch the .+ demo$/ })).toHaveCount(0);
      await expect(page.locator('dialog, template, #lp-demo-dialog, #lp-demo-open')).toHaveCount(0);

      // It stands at its column's full width, 16 by 9, inside the window, with nothing moved by its loading.
      await video.scrollIntoViewIfNeeded();
      const [box, column] = await Promise.all([video.boundingBox(), way.boundingBox()]);
      expect(Math.abs(box!.width - column!.width), `the video is as wide as its column at ${viewport.width} px`).toBeLessThanOrEqual(1);
      expect(Math.abs(box!.width / box!.height - 16 / 9), 'the video keeps 16 by 9').toBeLessThan(0.02);
      // At a desktop width the recorded screens can be read where the video stands, with the other two ways beside it.
      if (viewport.width >= 1440) {
        expect(box!.width, 'the video is at least 720 px wide').toBeGreaterThanOrEqual(720);
        const [npm, references] = await Promise.all([1, 2].map(index => section(page, 'get-started').locator('.lp-way').nth(index).boundingBox()));
        for (const beside of [npm!, references!]) expect(beside.x, 'the other ways stand beside the video').toBeGreaterThan(box!.x + box!.width);
        expect(references!.y).toBeGreaterThanOrEqual(npm!.y + npm!.height);
        expect(references!.y + references!.height, 'and end no lower than it').toBeLessThanOrEqual(column!.y + column!.height);
      }
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);

      // Its poster shows before play: the picture the attribute names is served and decodes, and nothing has played.
      await expect.poll(() => posterAnswers.some(status => status === 200), { message: 'the page asked for the poster and got it' }).toBe(true);
      const poster = await video.evaluate(async (el: HTMLVideoElement) => {
        const picture = new Image();
        picture.src = el.poster;
        await picture.decode();
        return { width: picture.naturalWidth, height: picture.naturalHeight, shown: el.poster !== '' && el.paused && el.currentTime === 0 && el.played.length === 0 };
      });
      expect(poster.width, 'the poster is a picture').toBeGreaterThan(0);
      expect(Math.abs(poster.width / poster.height - 16 / 9), 'the poster fills the video\'s box').toBeLessThan(0.02);
      expect(poster.shown, 'the poster stands in the box before play').toBe(true);
      // preload="metadata" gives it its length before any press.
      await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.readyState >= 1 && Number.isFinite(el.duration) && el.duration > 0), {
        message: 'the video knows its length before any press', timeout: 15_000,
      }).toBe(true);
      const boxBefore = (await video.boundingBox())!;

      // One press on play: it plays where it stands.
      await video.click();
      await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime), { message: 'one press advances the video', timeout: 15_000 }).toBeGreaterThan(0.2);
      expect(await video.evaluate((el: HTMLVideoElement) => el.error?.code ?? 0), 'the video plays without an error').toBe(0);
      expect(await video.evaluate((el: HTMLVideoElement) => el.played.length), 'the press played it').toBeGreaterThan(0);
      await expect(page.locator('dialog')).toHaveCount(0);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(await page.evaluate(() => document.fullscreenElement === null && document.pictureInPictureElement === null), 'it plays in the page, not in fullscreen or a floating window').toBe(true);
      await expect(page).toHaveURL(BASE + '/');
      const boxAfter = (await video.boundingBox())!;
      expect({ width: boxAfter.width, height: boxAfter.height }, 'playing moves nothing').toEqual({ width: boxBefore.width, height: boxBefore.height });
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

test('the server sends the demo video in ranges, its poster and its two text tracks', async ({ request }) => {
  const part = await request.get(BASE + DEMO.video, { headers: { Range: 'bytes=0-1023' } });
  expect(part.status(), 'a range of the demo video answers 206').toBe(206);
  expect(part.headers()['content-type']).toBe('video/mp4');
  expect(part.headers()['accept-ranges']).toBe('bytes');
  const range = part.headers()['content-range'] ?? '';
  expect(range, 'the answer names the range and the whole length').toMatch(/^bytes 0-1023\/\d+$/);
  expect(Number(range.split('/')[1]), 'the video has a length').toBeGreaterThan(100_000);
  const first = await part.body();
  expect(first.length).toBe(1024);
  // An MP4 names its type in its first box, and the metadata comes before the pictures (faststart), so preload="metadata" reads only the start.
  expect(first.toString('latin1', 4, 8), 'the file is an MP4').toBe('ftyp');
  const poster = await request.get(BASE + DEMO.poster);
  expect(poster.status()).toBe(200);
  expect(poster.headers()['content-type']).toBe('image/jpeg');
  for (const track of [DEMO.captions, DEMO.chapters]) {
    const res = await request.get(BASE + track);
    expect(res.status(), `${track} is served`).toBe(200);
    expect(res.headers()['content-type']).toMatch(/^text\/vtt/);
    expect(await res.text()).toMatch(/^WEBVTT/);
  }
});

test('every row of keys below the first screen is one row holding more than one control, at 320 to 768 px', async ({ browser }) => {
  for (const width of [320, 360, 390, 430, 480, 768]) {
    const { page, errors, close } = await open(browser, 'light', { viewport: { width, height: 900 } });
    try {
      await page.locator('details#compare').evaluate((fold: HTMLDetailsElement) => { fold.open = true; });
      // From 768 px the three references stand as a short list in their column, and the examples' tabs take one row.
      // The "In your browser" row (its key and its npm link) is one row at every width; the demo video stands above it, in the page.
      await expect(page.locator('.lp-way-row').getByRole('link', { name: 'Open the live demo', exact: true })).toBeVisible();
      await expect(page.locator('.lp-way-row').getByRole('link', { name: 'View on npm', exact: true })).toBeVisible();
      await expect(page.locator('.lp-way-row button')).toHaveCount(0);
      const rows = [...(width < 768 ? ['.lp-refs', '.lp-tabkey-row', '.lp-compare-keys'] : ['.lp-tabs']), '.lp-way-row'];
      for (const selector of rows) {
        const row = page.locator(selector).first();
        await expect(row, `${selector} shows at ${width} px`).toBeVisible();
        const shape = await row.evaluate(el => {
          const parts = [...el.querySelectorAll<HTMLElement>('a, button')].filter(part => part.getClientRects().length > 0);
          const boxes = parts.map(part => part.getBoundingClientRect());
          // One row when every control overlaps every other from top to bottom, as tests-e2e/support/readability.ts reads a row.
          const lowestTop = Math.max(...boxes.map(box => box.top));
          const highestBottom = Math.min(...boxes.map(box => box.bottom));
          return { controls: parts.length, rows: lowestTop < highestBottom ? 1 : 2, scroll: el.scrollWidth - el.clientWidth };
        });
        expect(shape.controls, `${selector} holds more than one control at ${width} px`).toBeGreaterThan(1);
        expect(shape.rows, `${selector} is one row at ${width} px`).toBe(1);
        expect(shape.scroll, `${selector} does not overflow at ${width} px`).toBeLessThanOrEqual(0);
      }
      // The closing band's install line reads on one line; under 600 px its key and its field stand one above the other, each as wide as the band.
      const closing = await page.locator('.lp-closing-keys').evaluate(row => {
        const key = row.querySelector<HTMLElement>('.lp-key');
        const field = row.querySelector<HTMLElement>('.lp-field');
        const line = row.querySelector<HTMLElement>('.lp-field-line');
        if (!key || !field || !line) return null;
        const box = (el: HTMLElement) => el.getBoundingClientRect();
        return {
          row: box(row).width,
          key: box(key).width,
          field: box(field).width,
          keyBottom: box(key).bottom,
          fieldTop: box(field).top,
          lineHeight: box(line).height,
          oneLine: parseFloat(getComputedStyle(line).lineHeight),
          keyDecoration: getComputedStyle(key).textDecorationLine,
        };
      });
      expect(closing, 'the closing band holds its key and its install field').not.toBeNull();
      if (closing) {
        expect(closing.lineHeight, `the closing install line is one line at ${width} px`).toBeLessThan(closing.oneLine * 1.5);
        expect(closing.keyDecoration, `the closing key's words carry no link underline at ${width} px`).toBe('none');
        if (width < 600) {
          expect(closing.fieldTop, `the install field stands under the key at ${width} px`).toBeGreaterThanOrEqual(closing.keyBottom);
          expect(closing.key, `the key is as wide as the band at ${width} px`).toBeGreaterThanOrEqual(closing.row - 1);
          expect(closing.field, `the install field is as wide as the band at ${width} px`).toBeGreaterThanOrEqual(closing.row - 1);
        }
      }
      const page_scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      // The widest parts past the window's right edge, named, so a failure says what overflows.
      const past = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main *, footer *')]
        .filter(el => el.getClientRects().length > 0 && el.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
        .map(el => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(el.getBoundingClientRect().right)}`)
        .slice(0, 8));
      expect(page_scroll, `nothing scrolls the page sideways at ${width} px: ${past.join(', ')}`).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  }
});

/** DeepMind's announcement of Genie 3, the page the How it works link opens. */
const GENIE_3 = 'https://deepmind.google/blog/genie-3-a-new-frontier-for-world-models/';
/** The vendors' own scripts answer empty on the hosted server, as in first-screen-events.spec.ts: the page's load waits on no outside host. */
const VENDOR_HOSTS = (url: URL) => /(^|\.)(googletagmanager\.com|google-analytics\.com|clarity\.ms|plausible\.io|analytics\.manic\.agency|posthog\.com)$/.test(url.hostname);

test('the opened comparison fits its box with every column in view, from 768 to 1,440 px in both looks', async ({ browser }) => {
  for (const look of LOOKS) {
    for (const width of [768, 1100, 1440]) {
      const { page, errors, close } = await open(browser, look, { viewport: { width, height: 900 } });
      try {
        const compare = page.locator('details#compare');
        await compare.locator('summary').click();
        await expect(compare.locator('table')).toBeVisible();
        const fit = await compare.locator('.lp-compare').evaluate(box => {
          const table = box.querySelector('table');
          const edge = box.getBoundingClientRect();
          const heads = [...box.querySelectorAll<HTMLElement>('thead th')].map(th => {
            const r = th.getBoundingClientRect();
            return { name: (th.textContent ?? '').trim(), left: r.left, right: r.right, shown: getComputedStyle(th).display !== 'none' && r.width > 0 };
          });
          return {
            box: box.clientWidth,
            scroll: box.scrollWidth,
            table: table ? table.getBoundingClientRect().width : 0,
            left: edge.left,
            right: edge.left + box.clientWidth,
            heads,
          };
        });
        expect(fit.scroll, `the comparison scrolls nothing sideways at ${width} px, ${look}: ${fit.scroll} in ${fit.box}`).toBeLessThanOrEqual(fit.box);
        expect(fit.table, `the table is no wider than its box at ${width} px, ${look}`).toBeLessThanOrEqual(fit.box + 0.5);
        expect(fit.heads.map(head => head.name)).toEqual(['Capability', 'paracosm', 'AutoGen', 'CrewAI', 'LangGraph']);
        for (const head of fit.heads) {
          expect(head.shown, `${head.name} shows at ${width} px, ${look}`).toBe(true);
          expect(head.left, `${head.name} starts inside the box at ${width} px, ${look}`).toBeGreaterThanOrEqual(fit.left - 0.5);
          expect(head.right, `${head.name} ends inside the box at ${width} px, ${look}`).toBeLessThanOrEqual(fit.right + 0.5);
        }
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    }
  }
});

test('the foot\u2019s Analytics choices reads at 15 px or more and 7:1 or more in both looks', async ({ browser }) => {
  for (const look of LOOKS) {
    for (const viewport of VIEWPORTS) {
      const { page, errors, close } = await open(browser, look, { base: HOSTED, viewport, route: VENDOR_HOSTS });
      try {
        const foot = page.locator('footer');
        await expect(foot.getByRole('button', { name: 'Analytics choices', exact: true })).toBeVisible();
        const measured = (await measureText(page, foot)).filter(word => words(word.text) === 'Analytics choices');
        expect(measured.length, `the foot measures Analytics choices at ${viewport.width} px, ${look}`).toBe(1);
        expect(measured[0].px, `Analytics choices is 15 px or more at ${viewport.width} px, ${look}: ${saidOf(measured[0])}`).toBeGreaterThanOrEqual(15);
        expect(measured[0].ratio, `Analytics choices is 7:1 or more at ${viewport.width} px, ${look}: ${saidOf(measured[0])}`).toBeGreaterThanOrEqual(7);
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    }
  }
});

for (const viewport of [{ width: 320, height: 844 }, ...VIEWPORTS, { width: 768, height: 900 }]) {
  for (const look of LOOKS) {
    test(`the foot is the one short foot, with Analytics choices and Frame.dev's social keys, at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      // The hosted demo's page, whose foot also shows Analytics choices.
      const { page, errors, close } = await open(browser, look, { base: HOSTED, viewport, reducedMotion: 'reduce', route: VENDOR_HOSTS });
      try {
        await expect(page.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true })).toBeVisible();
        await expectShortFoot(page, viewport.width, `the landing page in the ${look} look`, { choices: true });
        // Privacy, Terms and Analytics choices end the list, in that order, and the legal links are pages.
        const last = await page.getByRole('contentinfo').getByRole('navigation', { name: 'Footer', exact: true }).locator('a:visible, button:visible')
          .evaluateAll(controls => controls.slice(-3).map(control => `${control.textContent?.trim()} ${control.getAttribute('href') ?? ''}`.trim()));
        expect(last).toEqual(['Privacy /privacy', 'Terms /terms', 'Analytics choices']);
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test('each of Frame.dev\u2019s social keys sends one fixed event as the landing page\u2019s', async ({ browser }) => {
  const agent = `paracosm-landing-below-e2e/${Math.random().toString(36).slice(2, 10)}`;
  const { page, errors, close } = await open(browser, 'dark', {
    base: HOSTED,
    viewport: { width: 1440, height: 900 },
    userAgent: agent,
    route: VENDOR_HOSTS,
  });
  try {
    // The keys open their accounts in a new tab; the test keeps the tab here and lets the page count the press.
    await page.evaluate(() => document.addEventListener('click', (event) => event.preventDefault(), true));
    const social = page.getByRole('contentinfo').getByRole('list', { name: 'Frame.dev on social media' });
    await social.scrollIntoViewIfNeeded();
    // A press made in the page: the unanswered consent bar may stand over the foot at the window's end.
    for (const { name } of FOOT_SOCIALS) await social.getByRole('link', { name, exact: true }).evaluate((key) => (key as HTMLElement).click());
    const sent = () => forwarded(agent).then(events => events.filter(event => event.name === 'lp_social_open'));
    await expect.poll(async () => (await sent()).length, { timeout: 10_000 }).toBe(FOOT_SOCIALS.length);
    const events = await sent();
    expect(events.map(event => event.props).sort((a, b) => (a?.network ?? '').localeCompare(b?.network ?? '')))
      .toEqual(FOOT_SOCIALS.map(({ network }) => ({ network })).sort((a, b) => a.network.localeCompare(b.network)));
    for (const event of events) expect(event.url, 'the press counts as the landing page').toBe('https://paracosm.agentos.sh/');
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('every link to Genie 3 opens DeepMind\u2019s announcement of it', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark');
  try {
    const genie = (part: Locator) => part.locator('a[href]').evaluateAll(links => links
      .filter(link => /Genie\s3/.test(link.textContent ?? ''))
      .map(link => link.getAttribute('href')));
    expect(await genie(section(page, 'how-it-works')), 'How it works links Genie 3 at its announcement').toEqual([GENIE_3]);
    const all = await genie(page.locator('body'));
    expect(all.length, 'the page links Genie 3').toBeGreaterThan(0);
    expect(all.every(href => href === GENIE_3), `every Genie 3 link opens its announcement: ${all.join(', ')}`).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('under reduced motion nothing below the first screen moves', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { reducedMotion: 'reduce' });
  try {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await section(page, 'how-it-works').locator('summary').first().click();
    await section(page, 'use-cases').locator('summary').nth(3).click();
    const moving = await page.evaluate(() => document.getAnimations()
      .map(animation => (animation.effect as KeyframeEffect | null)?.target as Element | null)
      // The rebuilt sections, the closing band and the foot.
      .filter((target): target is Element => !!target && !!target.closest('.lp-sec, .banner, footer'))
      .map(target => target.className || target.tagName));
    expect(moving, 'animations running below the first screen').toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('one h1, the sections as h2 with no skipped level, the canonical link and structured data that parses', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark');
  try {
    const levels = await page.locator('h1, h2, h3, h4, h5, h6').evaluateAll(headings => headings.map(h => Number(h.tagName.slice(1))));
    expect(levels.filter(level => level === 1), 'one h1').toHaveLength(1);
    expect(levels[0], 'the h1 comes first').toBe(1);
    for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], `heading ${i + 1} skips no level`).toBeLessThanOrEqual(1);
    for (const { id } of SECTIONS) expect(await section(page, id).locator('h2').count(), `#${id} carries an h2`).toBeGreaterThan(0);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://paracosm.agentos.sh');
    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) expect(() => JSON.parse(block)).not.toThrow();
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('a link to a fold’s fragment opens that fold and puts focus on it', async ({ browser }) => {
  for (const fragment of ['compare', 'world-models', 'q-free']) {
    const { page, errors, close } = await open(browser, 'dark', { path: `/#${fragment}` });
    try {
      const fold = page.locator(`details#${fragment}`);
      await expect(fold).toHaveAttribute('open', '');
      await expect(fold.locator('summary')).toBeFocused();
      const top = await fold.evaluate(el => el.getBoundingClientRect().top);
      expect(top, `#${fragment} lands inside the window`).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(900);
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  }
});

test('a move to an example’s fragment after the page has loaded shows that example', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark');
  try {
    const today = section(page, 'get-started');
    await expect(today.getByRole('tab', { name: 'Quickstart' })).toHaveAttribute('aria-selected', 'true');
    // A same-page link, or a step back or forward, changes only the fragment.
    await page.evaluate(() => { window.location.hash = '#example-http'; });
    await expect(today.getByRole('tab', { name: 'HTTP' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#example-http')).toBeVisible();
    await expect(page.locator('#example-quickstart')).toBeHidden();
    await page.evaluate(() => { window.location.hash = '#example-cli'; });
    await expect(today.getByRole('tab', { name: 'CLI' })).toHaveAttribute('aria-selected', 'true');
    await page.goBack();
    await expect(page).toHaveURL(/#example-http$/);
    await expect(today.getByRole('tab', { name: 'HTTP' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#example-http')).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('the page opened at an example’s fragment shows that example with focus on its tab, or on a phone on the examples key', async ({ browser }) => {
  for (const viewport of VIEWPORTS) {
    const { page, errors, close } = await open(browser, 'dark', { viewport, path: '/#example-http' });
    try {
      const today = section(page, 'get-started');
      // Read by its id: on a phone the tab row is not drawn, so a role query finds no tab.
      const tab = today.locator('#tab-http');
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#example-http')).toBeVisible();
      await expect(page.locator('#example-quickstart')).toBeHidden();
      if (viewport.width >= 768) {
        await expect(tab, `the HTTP tab holds focus at ${viewport.width} px`).toBeFocused();
      } else {
        const key = today.locator('.lp-tabkey');
        await expect(key).toHaveText('HTTP, 6 of 7');
        await expect(key, `the examples key holds focus at ${viewport.width} px`).toBeFocused();
      }
      // Read after the page has settled: what loads above the examples after the page's load event must not move them out of the window.
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1000);
      const top = await page.locator('#cookbook').evaluate(el => el.getBoundingClientRect().top);
      expect(top, `the examples land inside the window at ${viewport.width} px`).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(viewport.height);
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  }
});

test('the diagram viewer opens the page’s own diagram and nothing for a key that names any other address', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 } });
  const elsewhere: string[] = [];
  await context.route(url => url.hostname === 'diagrams.example.invalid', route => {
    elsewhere.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      headers: { 'access-control-allow-origin': '*' },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
    });
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto('/');
    const fold = section(page, 'how-it-works').locator('details#diagram');
    await fold.locator('summary').click();
    const viewer = page.locator('#paracosm-zoom-modal');
    // A key whose data-diagram-src names any other address opens no viewer and fetches nothing.
    await fold.evaluate(el => {
      const other = document.createElement('button');
      other.type = 'button';
      other.className = 'lp-quiet-key';
      other.textContent = 'Another diagram';
      other.setAttribute('data-diagram-src', 'https://diagrams.example.invalid/flow.svg');
      other.setAttribute('data-diagram-title', 'Another diagram');
      el.querySelector('.lp-diagram-row')?.append(other);
    });
    await fold.getByRole('button', { name: 'Another diagram' }).click();
    await expect(viewer, 'no viewer opens for another address').toBeHidden();
    // The page's own key opens its diagram, drawn inline in the viewer.
    await fold.getByRole('button', { name: 'Open the diagram' }).click();
    await expect(viewer).toBeVisible();
    await expect(viewer.locator('#paracosm-zoom-svg-wrap > svg')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(viewer).toBeHidden();
    expect(elsewhere, 'nothing was fetched from another address').toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('a system diagram that does not load says so and shows no broken picture', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 } });
  await context.route(url => url.pathname === '/diagrams/paracosm-flow.svg', route => route.fulfill({ status: 404, body: '' }));
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto('/');
    const fold = section(page, 'how-it-works').locator('details#diagram');
    await fold.locator('summary').click();
    await expect(fold.getByText('The diagram did not load.')).toBeVisible();
    await expect(fold.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(fold.locator('.lp-diagram-img')).toBeHidden();
    // A broken picture with no box also reads as hidden, so read the style too.
    await expect(fold.locator('.lp-diagram-img')).toHaveCSS('display', 'none');
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

/** The count events the hosted server forwarded for one browser, by its user agent. */
async function forwarded(agent: string): Promise<Array<{ name?: string; url?: string; props?: Record<string, string> }>> {
  const all = await (await fetch(`${SINK}/received`)).json() as Array<{ body: { name?: string; url?: string; props?: Record<string, string> }; userAgent: string | null }>;
  return all.filter(event => event.userAgent === agent).map(event => event.body);
}

test('the closing key and the install field below the first screen send their fixed events as the landing page’s', async ({ browser }) => {
  const agent = `paracosm-landing-below-e2e/${Math.random().toString(36).slice(2, 10)}`;
  const { page, errors, close } = await open(browser, 'dark', {
    base: HOSTED,
    viewport: { width: 1440, height: 1400 },
    reducedMotion: 'reduce',
    userAgent: agent,
    // The vendors' own scripts answer empty here, as in first-screen-events.spec.ts: the page's load waits on no outside host.
    route: url => /(^|\.)(googletagmanager\.com|google-analytics\.com|clarity\.ms|plausible\.io|analytics\.manic\.agency|posthog\.com)$/.test(url.hostname),
  });
  try {
    const consent = page.getByRole('region', { name: 'Analytics choices' });
    await consent.getByRole('button', { name: 'Accept all', exact: true }).click();
    await expect(consent).toBeHidden();
    // Opening a fold, a tab or a use sends nothing the event contract does not list.
    await section(page, 'how-it-works').locator('summary').first().click();
    await section(page, 'get-started').getByRole('tab', { name: 'CLI' }).click();
    const field = section(page, 'get-started').locator('.lp-field-box');
    await field.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await field.hover();
    await field.getByRole('button', { name: 'Copy the install line' }).click();
    const band = page.locator('section.banner');
    await band.evaluate(el => el.scrollIntoView({ block: 'start' }));
    await band.getByRole('link', { name: /^Run a what-if: / }).click();
    await expect(page).toHaveURL(url => url.pathname === '/sim');
    await expect.poll(() => forwarded(agent), { timeout: 10_000 }).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'lp_demo_open', props: { from: 'closing', state: 'unknown' } }),
      expect.objectContaining({ name: 'lp_copy', props: expect.objectContaining({ what: 'install' }) }),
    ]));
    const landing = (await forwarded(agent)).filter(event => event.name?.startsWith('lp_'));
    for (const event of landing) {
      expect(['lp_demo_open', 'lp_copy', 'lp_replay', 'lp_look', 'lp_github_open', 'lp_social_open'], `${event.name} is an event of the contract`).toContain(event.name);
      expect(event.url, `${event.name} counts as the landing page`).toBe('https://paracosm.agentos.sh/');
    }
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('Run this what-if sends one fixed event as the landing page’s, never its text, and an empty or short field sends none', async ({ browser }) => {
  const agent = `paracosm-landing-below-e2e/${Math.random().toString(36).slice(2, 10)}`;
  const { page, errors, close } = await open(browser, 'light', {
    base: HOSTED,
    viewport: { width: 1440, height: 1400 },
    userAgent: agent,
    route: VENDOR_HOSTS,
  });
  try {
    const { field, key, note } = ownWhatIf(page);
    // The middle of the window, clear of the consent bar at its foot.
    await field.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await key.click();
    await expect(note).toHaveText('Write a what-if first');
    await field.fill(OWN_WHAT_IF);
    await key.click();
    await expect(note).toHaveText(ownShort(OWN_WHAT_IF));
    await field.fill(OWN_LONG_WHAT_IF);
    expect(errors).toEqual([]);
    await key.click();
    await expect(page).toHaveURL(url => url.pathname === '/sim' && url.searchParams.get('prompt') === OWN_LONG_WHAT_IF);
    await expect.poll(async () => (await forwarded(agent)).filter(event => event.name === 'lp_demo_open'), { timeout: 10_000 })
      .toEqual([expect.objectContaining({ props: { from: 'whatif', state: 'unknown' }, url: 'https://paracosm.agentos.sh/' })]);
    for (const event of await forwarded(agent)) {
      expect(JSON.stringify(event), `${event.name} carries no word of the what-if`).not.toContain('harbour');
    }
  } finally {
    await close();
  }
});

test('Ctrl or Cmd and Enter counts one send where the browser has no requestSubmit, and none for an empty field', async ({ browser }) => {
  const agent = `paracosm-landing-below-e2e/${Math.random().toString(36).slice(2, 10)}`;
  const { page, errors, close } = await open(browser, 'dark', {
    base: HOSTED,
    viewport: { width: 1440, height: 1400 },
    userAgent: agent,
    route: VENDOR_HOSTS,
    // A browser that predates form.requestSubmit(), such as Safari before 16.
    init: () => { delete (HTMLFormElement.prototype as { requestSubmit?: unknown }).requestSubmit; },
  });
  try {
    const { field, note } = ownWhatIf(page);
    await field.evaluate(el => el.scrollIntoView({ block: 'center' }));
    expect(await page.evaluate(() => typeof HTMLFormElement.prototype.requestSubmit)).toBe('undefined');
    await field.focus();
    await field.press('ControlOrMeta+Enter');
    await expect(note).toHaveText('Write a what-if first');
    await field.fill(OWN_WHAT_IF);
    await field.press('ControlOrMeta+Enter');
    await expect(note).toHaveText(ownShort(OWN_WHAT_IF));
    await field.fill(OWN_LONG_WHAT_IF);
    expect(errors).toEqual([]);
    await field.press('ControlOrMeta+Enter');
    await expect(page).toHaveURL(url => url.pathname === '/sim' && url.searchParams.get('prompt') === OWN_LONG_WHAT_IF);
    await expect.poll(async () => (await forwarded(agent)).filter(event => event.name === 'lp_demo_open'), { timeout: 10_000 })
      .toEqual([expect.objectContaining({ props: { from: 'whatif', state: 'unknown' } })]);
  } finally {
    await close();
  }
});
