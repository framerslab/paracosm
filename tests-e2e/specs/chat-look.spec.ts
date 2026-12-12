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
 * WCAG formula. The pixel under the words and the one beside them are each
 * composited as CSS draws them, from the element up to the canvas: every
 * ancestor's ground beneath what it holds, and every opacity fading its
 * whole group, the element's own and its ancestors' (CSS Color 4). The
 * words' layer carries the ink's alpha and a placeholder's own opacity, so
 * faded words measure as faded, whatever faded them.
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
    const inkStyle = getComputedStyle(element, ofPlaceholder ? '::placeholder' : null);
    const ink = parse(inkStyle.color);
    if (!ink) throw new Error(`no colour read for ${element.outerHTML.slice(0, 120)}`);
    // The words as a layer of their own: the ink's alpha and, for a placeholder, its own opacity.
    const words = ink.a * (ofPlaceholder ? Number(inkStyle.opacity || 1) : 1);
    type Premultiplied = { r: number; g: number; b: number; a: number };
    // One pixel as drawn: `top` under each ground in turn, each group faded by its opacity, then on the white canvas.
    const drawn = (top: Premultiplied) => {
      let layer = top;
      for (let node: Element | null = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        const ground = parse(style.backgroundColor) ?? { r: 0, g: 0, b: 0, a: 0 };
        const under = 1 - layer.a;
        layer = {
          r: layer.r + ground.r * ground.a * under,
          g: layer.g + ground.g * ground.a * under,
          b: layer.b + ground.b * ground.a * under,
          a: layer.a + ground.a * under,
        };
        const opacity = Number(style.opacity || 1);
        layer = { r: layer.r * opacity, g: layer.g * opacity, b: layer.b * opacity, a: layer.a * opacity };
      }
      return { r: layer.r + 255 * (1 - layer.a), g: layer.g + 255 * (1 - layer.a), b: layer.b + 255 * (1 - layer.a) };
    };
    const ground = drawn({ r: 0, g: 0, b: 0, a: 0 });
    const seen = drawn({ r: ink.r * words, g: ink.g * words, b: ink.b * words, a: words });
    const [high, low] = [luminance(seen), luminance(ground)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  }, placeholder);
}

/** An element's background colour as the browser computed it. */
const groundOf = (locator: Locator) => locator.evaluate(element => getComputedStyle(element).backgroundColor);

/**
 * A theme token resolved where `scope` stands, in the same form as a
 * computed colour: read off a probe, so no alias of Chat's own (such as
 * `--chat-field`) can make a check pass.
 */
const tokenOf = (scope: Locator, token: string, property: 'color' | 'backgroundColor' = 'color') =>
  scope.evaluate((element, [name, which]) => {
    const probe = document.createElement('span');
    probe.style[which as 'color' | 'backgroundColor'] = `var(${name})`;
    element.append(probe);
    const colour = getComputedStyle(probe)[which as 'color' | 'backgroundColor'];
    probe.remove();
    return colour;
  }, [token, property] as const);

/** The accent as Chat resolves it. */
const accentOf = (scope: Locator) => tokenOf(scope, '--amber');

/** A field's fill by the build rules: the card's tone in the light look, the input tone in the dark. */
const fieldToneOf = (scope: Locator, look: Look) => tokenOf(scope, look === 'light' ? '--bg-card' : '--bg-input', 'backgroundColor');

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
        // The look asked for is the look on screen, so every token below is read in it.
        expect(await page.evaluate(() => document.documentElement.classList.contains('light'))).toBe(look === 'light');
        const fieldTone = await fieldToneOf(chat, look);
        if (look === 'light') expect(fieldTone, "the card's tone is not pure white").not.toBe(WHITE);

        await test.step('rule 1: the chosen colony is named in ink, and the accent is its underline', async () => {
          const chosen = chat.getByRole('tab', { selected: true }).first();
          const accent = await accentOf(chat);
          const ink = await tokenOf(chat, '--text-1');
          expect(ink).not.toBe(accent);
          await expect(chosen.locator('span[translate="no"]')).toHaveCSS('color', ink);
          // The underline is drawn: a solid line of some width, in the accent.
          await expect(chosen).toHaveCSS('border-bottom-style', 'solid');
          expect(parseFloat(await chosen.evaluate(element => getComputedStyle(element).borderBottomWidth))).toBeGreaterThan(0);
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
          // The check sees a faded group: Chat faded as a whole to 0.2 takes the notice under 7:1, though the
          // notice's own opacity stays 1. Reduced motion still moves opacity over 0.01 ms, so both reads wait for it.
          const notice = quiet[0][1];
          await chat.evaluate(node => { (node as HTMLElement).style.opacity = '0.2'; });
          await expect.poll(() => contrastOf(notice)).toBeLessThan(7);
          await chat.evaluate(node => { (node as HTMLElement).style.opacity = ''; });
          await expect.poll(() => chat.evaluate(node => getComputedStyle(node).opacity)).toBe('1');
        });

        await test.step("rule 3: Find takes the field's tone, the card's in the light look, never pure white", async () => {
          expect(await groundOf(find)).toBe(fieldTone);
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
          expect(await groundOf(field)).toBe(fieldTone);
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
