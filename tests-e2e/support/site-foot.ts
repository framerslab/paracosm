/**
 * The site's one foot (src/server/site-footer-links.ts), as every page shows
 * it: the landing page, the About, FAQ, Contact, Privacy and Terms pages, the
 * API docs, the dashboard, a missing page and the email unsubscribe page.
 * One list of links, on one line from 900 px and in two columns under it,
 * then one line naming Paracosm, its licence, Frame.dev and AgentOS beside
 * Frame.dev's social keys.
 */
import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The foot's links, in order, with where each leads. GitHub and npm open in a
 * new tab; Blog opens the AgentOS blog, where Paracosm's posts are, in this
 * tab, as the header's Blog key does.
 */
export const FOOT_LINKS = [
  { label: 'Demo', href: '/sim', external: false },
  { label: 'Docs', href: '/docs', external: false },
  { label: 'Digital twin API', href: '/digital-twin', external: false },
  { label: 'GitHub', href: 'https://github.com/framerslab/paracosm', external: true },
  { label: 'npm', href: 'https://www.npmjs.com/package/paracosm', external: true },
  { label: 'Blog', href: 'https://agentos.sh/blog/', external: false },
  { label: 'About', href: '/about', external: false },
  { label: 'FAQ', href: '/faq', external: false },
  { label: 'Contact', href: '/contact', external: false },
  { label: 'Privacy', href: '/privacy', external: false },
  { label: 'Terms', href: '/terms', external: false },
] as const;

/** The foot's closing line. */
export const FOOT_LINE = 'Paracosm · Apache-2.0 · Frame.dev · Built on AgentOS';

/** Frame.dev's social keys, in the foot's order: the accounts frame.dev's own footers link. */
export const FOOT_SOCIALS = [
  { network: 'x', name: 'Frame.dev on X', href: 'https://x.com/framerslab' },
  { network: 'linkedin', name: 'Frame.dev on LinkedIn', href: 'https://www.linkedin.com/company/framerslab' },
  { network: 'github', name: 'Frame.dev on GitHub', href: 'https://github.com/framerslab' },
  { network: 'discord', name: 'Frame.dev on Discord', href: 'https://wilds.ai/discord' },
] as const;

/** The width from which the foot's links stand on one line; under it they stand in two columns. */
export const FOOT_ONE_LINE_FROM = 900;

/** The most the foot stands at each width the suites measure, in CSS px. */
export const FOOT_MOST: Readonly<Record<number, number>> = Object.freeze({ 390: 440, 1440: 160 });

/** The page's foot. */
export function footOf(page: Page): Locator {
  return page.getByRole('contentinfo');
}

/** The foot's navigation, which holds its links and, where the consent bar runs, Analytics choices. */
export function footNav(page: Page): Locator {
  return footOf(page).getByRole('navigation', { name: 'Footer', exact: true });
}

interface Shown { name: string; left: number; top: number; width: number; height: number; px: number }

/** Every link and key the foot's list shows, with its box and the size of its words. */
async function listControls(page: Page): Promise<Shown[]> {
  return footNav(page).locator('a, button').evaluateAll(controls => controls
    .filter(control => control.getClientRects().length > 0)
    .map((control) => {
      const box = control.getBoundingClientRect();
      return {
        name: (control.textContent ?? '').trim(),
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
        px: parseFloat(getComputedStyle(control).fontSize),
      };
    }));
}

/**
 * The foot at one width, the same on every page:
 * - one navigation named Footer whose links are Demo, Docs, Digital twin
 *   API, GitHub, npm, About, FAQ, Contact, Privacy and Terms, in that order, each with its
 *   address, GitHub and npm opening in a new tab;
 * - Analytics choices after them where the page runs the consent bar
 *   (`choices`), and no key otherwise;
 * - the links on one line from 900 px, and in two columns under it;
 * - one line naming Paracosm, Apache-2.0, Frame.dev and AgentOS, the last two
 *   as links, and Frame.dev's four social keys on one row;
 * - every link and key 44 px tall or more in 15 px words;
 * - no taller than its most where the suites set one, and never wider than
 *   the page. The API docs' foot also carries TypeDoc's credit (`credit`), so
 *   its height is not held.
 */
export async function expectShortFoot(
  page: Page,
  width: number,
  said: string,
  options: { choices?: boolean; credit?: boolean } = {},
): Promise<void> {
  const foot = footOf(page);
  await expect(foot, `one foot, ${said}`).toHaveCount(1);
  const nav = footNav(page);
  await expect(nav, `one navigation named Footer, ${said}`).toHaveCount(1);

  const links = nav.getByRole('link');
  await expect(links, `the foot's links, ${said}`).toHaveText(FOOT_LINKS.map(link => link.label));
  for (const [index, { label, href, external }] of FOOT_LINKS.entries()) {
    const link = links.nth(index);
    await expect(link, `${label} leads to ${href}, ${said}`).toHaveAttribute('href', href);
    if (external) {
      await expect(link, `${label} opens in a new tab, ${said}`).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    } else {
      expect(await link.getAttribute('target'), `${label} opens in this tab, ${said}`).toBeNull();
    }
  }
  // The foot holds none of the links it lost: in-page anchors, the team's address, HTTP API, Cookbook and Wilds.ai.
  expect(await foot.locator('a[href*="#"]').count(), `no in-page anchor in the foot, ${said}`).toBe(0);
  expect(await foot.locator('a[href^="mailto:"]').count(), `no email address in the foot, ${said}`).toBe(0);
  for (const gone of ['HTTP API', 'Cookbook', 'Wilds.ai', 'How it works', 'World models', 'Features']) {
    await expect(foot.getByRole('link', { name: gone, exact: true }), `${gone} is not in the foot, ${said}`).toHaveCount(0);
  }
  await expect(foot.getByRole('heading'), `the foot has no group headings, ${said}`).toHaveCount(0);

  const keys = nav.getByRole('button');
  if (options.choices) {
    await expect(keys, `Analytics choices is the foot's one key, ${said}`).toHaveText(['Analytics choices']);
    await expect(keys.first()).toBeVisible();
  } else {
    await expect(keys, `no Analytics choices where no consent bar runs, ${said}`).toHaveCount(0);
  }

  // One line from 900 px; two columns under it.
  const controls = await listControls(page);
  expect(controls.map(control => control.name), `the list's order on the page, ${said}`)
    .toEqual([...FOOT_LINKS.map(link => link.label), ...(options.choices ? ['Analytics choices'] : [])]);
  const tops = controls.map(control => control.top);
  if (width >= FOOT_ONE_LINE_FROM) {
    expect(Math.max(...tops) - Math.min(...tops), `the links stand on one line at ${width} px, ${said}`).toBeLessThanOrEqual(1);
    for (const [index, control] of controls.entries()) {
      if (index > 0) expect(control.left, `${control.name} follows ${controls[index - 1].name} on the line, ${said}`).toBeGreaterThan(controls[index - 1].left + controls[index - 1].width);
    }
  } else {
    const columns = [...new Set(controls.map(control => Math.round(control.left)))].sort((a, b) => a - b);
    expect(columns.length, `the links stand in two columns at ${width} px, ${said}`).toBe(2);
    const rows = new Map<number, number>();
    for (const control of controls) {
      const row = [...rows.keys()].find(top => Math.abs(top - control.top) <= 1) ?? control.top;
      rows.set(row, (rows.get(row) ?? 0) + 1);
    }
    expect(rows.size, `the two columns fill row by row at ${width} px, ${said}`).toBe(Math.ceil(controls.length / 2));
    expect(Math.max(...rows.values()), `no row holds more than two links at ${width} px, ${said}`).toBeLessThanOrEqual(2);
  }
  for (const control of controls) {
    expect(control.height, `${control.name} is 44 px tall or more, ${said}`).toBeGreaterThanOrEqual(44);
    expect(control.width, `${control.name} is 44 px wide or more, ${said}`).toBeGreaterThanOrEqual(44);
    expect(control.px, `${control.name} reads at 15 px, ${said}`).toBe(15);
  }

  // The closing line, with Frame.dev and AgentOS as links.
  const line = foot.locator('.ft-copy');
  await expect(line, `the closing line, ${said}`).toHaveText(FOOT_LINE);
  for (const [name, href] of [['Frame.dev', 'https://frame.dev'], ['AgentOS', 'https://agentos.sh']] as const) {
    const link = line.getByRole('link', { name, exact: true });
    await expect(link, `${name} is a link in the closing line, ${said}`).toHaveAttribute('href', href);
    expect((await link.boundingBox())!.height, `${name} is 44 px tall or more, ${said}`).toBeGreaterThanOrEqual(44);
  }
  expect(await line.evaluate(el => parseFloat(getComputedStyle(el).fontSize)), `the closing line reads at 15 px, ${said}`).toBe(15);

  // Frame.dev's four social keys, each named, opening its account in a new tab, on one row.
  const social = foot.getByRole('list', { name: 'Frame.dev on social media' });
  await expect(social, `one row of social keys, ${said}`).toHaveCount(1);
  const socialKeys = social.getByRole('link');
  await expect(socialKeys).toHaveCount(FOOT_SOCIALS.length);
  const socialTops: number[] = [];
  for (const [index, { name, href }] of FOOT_SOCIALS.entries()) {
    const key = socialKeys.nth(index);
    await expect(key, `${name}, ${said}`).toHaveAccessibleName(name);
    await expect(key).toHaveAttribute('href', href);
    await expect(key).toHaveAttribute('target', '_blank');
    await expect(key).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(key.locator('svg[aria-hidden="true"]')).toHaveCount(1);
    const box = (await key.boundingBox())!;
    socialTops.push(box.y);
    expect(box.height, `${name} is a 44 px target, ${said}`).toBeGreaterThanOrEqual(44);
    expect(box.width, `${name} is a 44 px target, ${said}`).toBeGreaterThanOrEqual(44);
  }
  expect(Math.max(...socialTops) - Math.min(...socialTops), `the social keys stand on one row at ${width} px, ${said}`).toBeLessThanOrEqual(1);
  if (width >= FOOT_ONE_LINE_FROM) {
    const [lineBox, socialBox] = await Promise.all([line.boundingBox(), social.boundingBox()]);
    expect(Math.min(lineBox!.y + lineBox!.height, socialBox!.y + socialBox!.height), `the closing line and the social keys share a row at ${width} px, ${said}`)
      .toBeGreaterThan(Math.max(lineBox!.y, socialBox!.y));
  }

  if (!options.credit && FOOT_MOST[width] !== undefined) {
    const height = (await foot.boundingBox())!.height;
    expect(height, `the foot stands ${FOOT_MOST[width]} px tall or less at ${width} px, ${said}`).toBeLessThanOrEqual(FOOT_MOST[width]);
  }
  expect(await foot.evaluate(el => el.scrollWidth - el.clientWidth), `the foot does not scroll sideways at ${width} px, ${said}`).toBeLessThanOrEqual(0);
}

/**
 * With every word at twice its size, each link and key of the foot stays
 * inside the foot's column: a long label wraps instead of running past it.
 */
export async function expectFootHoldsLargeText(page: Page, said: string): Promise<void> {
  const out = await footOf(page).locator('.ft-inner').evaluate((inner) => {
    const box = inner.getBoundingClientRect();
    return [...inner.querySelectorAll<HTMLElement>('a, button')]
      .filter(el => el.getClientRects().length > 0)
      .filter((el) => {
        const b = el.getBoundingClientRect();
        return b.left < box.left - 1 || b.right > box.right + 1 || el.scrollWidth > el.clientWidth + 1;
      })
      .map(el => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim());
  });
  expect(out, `no link of the foot runs past its column with text at twice its size, ${said}`).toEqual([]);
}
