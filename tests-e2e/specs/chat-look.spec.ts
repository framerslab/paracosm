/**
 * Chat's look on the built page, held to the build rules of the round
 * (issue #449; docs/design/chat-redesign-2026-12-06/DECISIONS.md, "Build
 * rules for the look"): the rules a computed style can prove, at 390 and
 * 1,440 px in both looks.
 *
 * - Rule 1: the accent sets no word. The chosen colony's name is ink; the
 *   accent is its underline.
 * - Rule 2: quiet words hold 7:1. The notice, a row's second line, the
 *   colony that is not chosen and both placeholders, each on the ground it
 *   stands on.
 * - Rule 3: surfaces by tone. In the light look no field is pure white on
 *   the parchment: Find and the message field take the card's tone.
 * - Rule 5: text keys are 44 px tall on a phone.
 * - Rule 7: the people column is 340 px at 1,440, and the map is 96 px tall
 *   on a desktop and 72 px on a phone.
 *
 * The server is the example run's (tests-e2e/support/chat-example-server.ts),
 * whose agent calls no model. Each walk saves its pictures to
 * test-pictures/chat-look/.
 */
import { test, expect, type Browser, type Locator, type Page, type TestInfo } from '@playwright/test';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The example run is asked on a local server whose agent calls no model.');

const BASE = 'http://127.0.0.1:3490';
const PICTURES = 'test-pictures/chat-look';
const NOTICE = "You are talking with simulated people. An AI model writes each answer from this person's record in the run.";

type Look = 'light' | 'dark';
interface Size { width: number; height: number }
const PHONE: Size = { width: 390, height: 844 };
const WIDE: Size = { width: 1440, height: 900 };

let addresses = 0;
/** A browser at one size and look, with a client address of its own, on Chat. */
async function openChat(browser: Browser, info: TestInfo, size: Size, look: Look) {
  addresses += 1;
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: size,
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-real-ip': `198.51.100.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses + 120) % 250)}` },
  });
  await context.addInitScript(chosen => window.localStorage.setItem('paracosm-theme', chosen), look);
  const page = await context.newPage();
  await page.goto('/sim?tab=chat');
  return { context, page };
}

const chatOf = (page: Page) => page.getByRole('region', { name: 'Talk with the people of this run', exact: true });

/**
 * The contrast of an element's words on the ground they stand on, by the
 * WCAG formula: the element's own colour (or its placeholder's) over its
 * nearest grounds, the translucent ones laid over the first opaque one.
 */
function contrastOf(locator: Locator, placeholder = false): Promise<number> {
  return locator.evaluate((element, ofPlaceholder) => {
    const parse = (value: string) => {
      const match = /rgba?\(([^)]+)\)/.exec(value);
      if (!match) return null;
      const [r, g, b, a = 1] = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return { r, g, b, a };
    };
    const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
      const [lr, lg, lb] = [r, g, b].map(channel => {
        const value = channel / 255;
        return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
    };
    const ink = parse(getComputedStyle(element, ofPlaceholder ? '::placeholder' : null).color);
    if (!ink) throw new Error(`no colour read for ${element.outerHTML.slice(0, 120)}`);
    const layers: Array<{ r: number; g: number; b: number; a: number }> = [];
    for (let node: Element | null = element; node; node = node.parentElement) {
      const ground = parse(getComputedStyle(node).backgroundColor);
      if (ground && ground.a > 0) {
        layers.push(ground);
        if (ground.a >= 1) break;
      }
    }
    let ground = { r: 255, g: 255, b: 255 };
    for (const layer of layers.reverse()) {
      ground = {
        r: layer.r * layer.a + ground.r * (1 - layer.a),
        g: layer.g * layer.a + ground.g * (1 - layer.a),
        b: layer.b * layer.a + ground.b * (1 - layer.a),
      };
    }
    const [high, low] = [luminance(ink), luminance(ground)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  }, placeholder);
}

/** An element's background colour as the browser computed it. */
const groundOf = (locator: Locator) => locator.evaluate(element => getComputedStyle(element).backgroundColor);

/** The accent as Chat resolves it, in the same form as a computed colour. */
const accentOf = (scope: Locator) => scope.evaluate(element => {
  const probe = document.createElement('span');
  probe.style.color = 'var(--amber)';
  element.append(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
});

const WHITE = 'rgb(255, 255, 255)';

for (const look of ['dark', 'light'] as const) {
  for (const size of [WIDE, PHONE]) {
    test(`Chat holds the build rules for the look, ${size.width} px, ${look}`, async ({ browser }, info) => {
      const { context, page } = await openChat(browser, info, size, look);
      const phone = size.width < 600;
      try {
        const chat = chatOf(page);
        const find = chat.getByRole('searchbox', { name: /^Find/ }).or(chat.getByRole('textbox', { name: /^Find/ })).first();
        await expect(chat.getByRole('heading', { name: 'Talk with the people of this run', exact: true })).toBeVisible({ timeout: 30_000 });
        await expect(find).toBeVisible();
        await expect(chat.getByText(NOTICE, { exact: true })).toBeVisible();

        await test.step('rule 1: the chosen colony is named in ink, and the accent is its underline', async () => {
          const chosen = chat.getByRole('tab', { selected: true }).first();
          const accent = await accentOf(chat);
          await expect(chosen.locator('span[translate="no"]')).not.toHaveCSS('color', accent);
          await expect(chosen).toHaveCSS('border-bottom-color', accent);
        });

        await test.step('rule 2: quiet words hold 7:1 on their ground', async () => {
          const quiet: Array<[string, Locator, boolean]> = [
            ['the notice', chat.getByText(NOTICE, { exact: true }), false],
            ["a row's second line", chat.getByText('Junior Logistics Specialist · Joined turn 1', { exact: true }).first(), false],
            ['the colony not chosen', chat.getByRole('tab', { selected: false }).first().locator('span[translate="no"]'), false],
            ["Find's placeholder", find, true],
          ];
          for (const [what, locator, placeholder] of quiet) {
            const ratio = await contrastOf(locator, placeholder);
            expect(ratio, `${what}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(7);
          }
        });

        await test.step('rule 3: no field is pure white on the parchment', async () => {
          if (look === 'light') expect(await groundOf(find)).not.toBe(WHITE);
        });

        await test.step('rule 7: the people column and the map hold their sizes', async () => {
          const map = page.getByTestId('chat-colony-map');
          await expect(map).toBeVisible();
          const mapBox = await map.boundingBox();
          expect(Math.round(mapBox!.height)).toBe(phone ? 72 : 96);
          if (!phone) {
            const column = chat.getByRole('region', { name: 'People', exact: true });
            const columnBox = await column.boundingBox();
            expect(Math.round(columnBox!.width)).toBe(340);
          }
        });
        await page.screenshot({ path: `${PICTURES}/first-visit-${size.width}-${look}.png`, animations: 'disabled' });

        await test.step('a person chosen: the message field, its placeholder and the text keys', async () => {
          await chat.getByRole('button', { name: /^Ask / }).first().click();
          const field = chat.getByRole('textbox', { name: /^Message to / });
          await expect(field).toBeVisible();
          await expect(chat.getByRole('log').locator('[data-ai-generated="true"]').first()).toBeVisible({ timeout: 30_000 });
          if (look === 'light') expect(await groundOf(field)).not.toBe(WHITE);
          const ratio = await contrastOf(field, true);
          expect(ratio, `the message field's placeholder: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(7);
          if (phone) {
            // Rule 5: the keys under the head are words, 44 px tall on a phone.
            for (const name of [/^What .+ lived through$/, /^About /]) {
              const key = chat.getByRole('button', { name }).first();
              await expect(key).toBeVisible();
              const box = await key.boundingBox();
              expect(Math.round(box!.height), String(name)).toBeGreaterThanOrEqual(44);
            }
          }
        });
        await page.screenshot({ path: `${PICTURES}/conversation-${size.width}-${look}.png`, animations: 'disabled' });
      } finally {
        await context.close();
      }
    });
  }
}
