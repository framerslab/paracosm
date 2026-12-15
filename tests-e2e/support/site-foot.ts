/**
 * The site's one foot (src/server/site-footer-links.ts), as every page shows
 * it: the landing page, the About, FAQ, Contact, Privacy and Terms pages, the
 * API docs, the dashboard, a missing page and the email unsubscribe page.
 *
 * Open, it is two rows: the links, Analytics choices where the consent bar
 * runs, and Frame.dev's four social keys on one row at every width, which
 * scrolls sideways inside itself where it is wider than the foot, with
 * Earlier and Later at its ends while it does; then the closing line, with
 * Hide foot at its right. Hide foot folds it to one 44 px line holding Show
 * links, after Analytics choices where the consent bar runs.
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

/** The foot's keys: its fold key open and folded, and its row's arrow keys. */
export const FOOT_KEYS = { hide: 'Hide foot', show: 'Show links', earlier: 'Earlier links', later: 'Later links' } as const;

/** Where the browser keeps the foot's fold for every page. */
export const FOOT_KEY = 'paracosm-foot';

/**
 * The most the open foot stands at each width the suites measure, in CSS px:
 * two 44 px rows where the closing line fits one line, and a 74 px second
 * row where it takes two.
 */
export const FOOT_MOST: Readonly<Record<number, number>> = Object.freeze({ 320: 120, 390: 120, 768: 88, 1440: 88 });

/** The folded foot's one line, in CSS px. */
export const FOLDED_FOOT = 44;

/** The page's foot. */
export function footOf(page: Page): Locator {
  return page.getByRole('contentinfo');
}

/** The foot's navigation, which holds its links and, where the consent bar runs, Analytics choices. */
export function footNav(page: Page): Locator {
  return footOf(page).getByRole('navigation', { name: 'Footer', exact: true });
}

/** The foot's fold key, by the name it has in either state. */
export function foldKey(page: Page): Locator {
  return footOf(page).getByRole('button', { name: new RegExp(`^(${FOOT_KEYS.hide}|${FOOT_KEYS.show})$`) });
}

/** Opens the foot where it stands folded, and waits until it is open. */
export async function openFoot(page: Page): Promise<void> {
  const key = foldKey(page);
  await expect(key).toBeVisible();
  // Pressed from the keyboard: an unanswered consent bar may stand over the foot at the window's end.
  if ((await key.getAttribute('aria-expanded')) === 'false') await key.press('Enter');
  await expect(key).toHaveAccessibleName(FOOT_KEYS.hide);
  await expect(key).toHaveAttribute('aria-expanded', 'true');
}

/** Folds the foot where it stands open, and waits until it is folded. */
export async function foldFoot(page: Page): Promise<void> {
  const key = foldKey(page);
  await expect(key).toBeVisible();
  if ((await key.getAttribute('aria-expanded')) !== 'false') await key.press('Enter');
  await expect(key).toHaveAccessibleName(FOOT_KEYS.show);
  await expect(key).toHaveAttribute('aria-expanded', 'false');
}

interface Shown { name: string; left: number; right: number; top: number; bottom: number; width: number; height: number; px: number }

/** Every link and key the foot's row shows, the arrow keys aside, with its box and the size of its words. */
async function rowControls(page: Page): Promise<Shown[]> {
  return footOf(page).locator('.ft-scroll').locator('a, button').evaluateAll(controls => controls
    .filter(control => control.getClientRects().length > 0)
    .map((control) => {
      const box = control.getBoundingClientRect();
      return {
        name: (control.getAttribute('aria-label') ?? control.textContent ?? '').trim(),
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        width: box.width,
        height: box.height,
        px: parseFloat(getComputedStyle(control).fontSize),
      };
    }));
}

/** The box of a part, read in the page. */
async function boxOf(part: Locator): Promise<{ left: number; right: number; top: number; bottom: number; width: number; height: number }> {
  return part.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
  });
}

/**
 * The open foot at one width, the same on every page:
 * - one navigation named Footer whose links are Demo, Docs, Digital twin
 *   API, GitHub, npm, Blog, About, FAQ, Contact, Privacy and Terms, in that
 *   order, each with its address, GitHub and npm opening in a new tab;
 * - Analytics choices after them where the page runs the consent bar
 *   (`choices`), and no key otherwise;
 * - the links, then Frame.dev's four social keys, on one row at every
 *   width; where the row is wider than the foot it scrolls inside itself,
 *   with Earlier and Later at its ends, and otherwise shows neither;
 * - one line naming Paracosm, Apache-2.0, Frame.dev and AgentOS, the last two
 *   as links, under the row, with Hide foot at its right on the same row;
 * - every link and key 44 px tall and wide or more in 15 px words;
 * - no taller than its most at the widths FOOT_MOST names, and never wider
 *   than the page. The API docs' foot also carries TypeDoc's credit
 *   (`credit`), so its height is not held.
 * `scripts: false` reads the foot of a page whose scripts are off: open, with
 * no fold key and no arrow keys, its row scrolling by itself alone.
 */
export async function expectShortFoot(
  page: Page,
  width: number,
  said: string,
  options: { choices?: boolean; credit?: boolean; scripts?: boolean } = {},
): Promise<void> {
  const scripts = options.scripts ?? true;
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
    await expect(keys, `Analytics choices is the navigation's one key, ${said}`).toHaveText(['Analytics choices']);
    await expect(keys.first()).toBeVisible();
  } else {
    await expect(keys, `no Analytics choices where no consent bar runs, ${said}`).toHaveCount(0);
  }

  // The fold key: Hide foot, open, where the page's script runs; none with scripts off.
  const fold = foldKey(page);
  if (scripts) {
    await expect(fold, `Hide foot, ${said}`).toHaveAccessibleName(FOOT_KEYS.hide);
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await expect(fold).toBeVisible();
  } else {
    await expect(fold, `no fold key with scripts off, ${said}`).toHaveCount(0);
  }

  // One row: the links, then the social keys, each after the one before.
  const row = foot.locator('.ft-scroll');
  const controls = await rowControls(page);
  expect(controls.map(control => control.name), `the row's order on the page, ${said}`).toEqual([
    ...FOOT_LINKS.map(link => link.label),
    ...(options.choices ? ['Analytics choices'] : []),
    ...FOOT_SOCIALS.map(social => social.name),
  ]);
  const tops = controls.map(control => control.top);
  expect(Math.max(...tops) - Math.min(...tops), `the links and social keys stand on one row at ${width} px, ${said}`).toBeLessThanOrEqual(1);
  for (const [index, control] of controls.entries()) {
    if (index > 0) expect(control.left, `${control.name} follows ${controls[index - 1].name} on the row, ${said}`).toBeGreaterThanOrEqual(controls[index - 1].right - 0.5);
    expect(control.height, `${control.name} is 44 px tall or more, ${said}`).toBeGreaterThanOrEqual(44);
    expect(control.width, `${control.name} is 44 px wide or more, ${said}`).toBeGreaterThanOrEqual(44);
    if (!control.name.startsWith('Frame.dev on ')) expect(control.px, `${control.name} reads at 15 px, ${said}`).toBe(15);
  }

  // Earlier and Later: at the row's ends while it is wider than the foot, and not otherwise.
  const { overflows, atStart } = await row.evaluate((el) => {
    const holder = el.parentElement!;
    return { overflows: el.scrollWidth > holder.clientWidth + 1, atStart: el.scrollLeft <= 1 };
  });
  if (width >= 1280) expect(overflows, `the row fits the foot at ${width} px, ${said}`).toBe(false);
  if (width <= 768) expect(overflows, `the row is wider than the foot at ${width} px, ${said}`).toBe(true);
  const earlier = foot.getByRole('button', { name: FOOT_KEYS.earlier, exact: true });
  const later = foot.getByRole('button', { name: FOOT_KEYS.later, exact: true });
  if (overflows && scripts) {
    await expect(earlier, `Earlier at the row's start, ${said}`).toBeVisible();
    await expect(later, `Later at the row's end, ${said}`).toBeVisible();
    const [rowBox, before, after] = await Promise.all([boxOf(row), boxOf(earlier), boxOf(later)]);
    for (const [name, box] of [['Earlier', before], ['Later', after]] as const) {
      expect(box.width, `${name} is 44 px wide, ${said}`).toBeGreaterThanOrEqual(44);
      expect(box.height, `${name} is 44 px tall, ${said}`).toBeGreaterThanOrEqual(44);
      expect(Math.abs(box.top - Math.min(...tops)), `${name} stands on the row, ${said}`).toBeLessThanOrEqual(1);
    }
    expect(before.right, `Earlier stands before the row, ${said}`).toBeLessThanOrEqual(rowBox.left + 0.5);
    expect(after.left, `Later stands after the row, ${said}`).toBeGreaterThanOrEqual(rowBox.right - 0.5);
    if (atStart) {
      const geometry = await row.evaluate(el => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, holder: el.parentElement!.clientWidth, left: el.scrollLeft }));
      await expect(earlier, `Earlier waits while the row is at its start, ${said}`).toBeDisabled();
      await expect(later, `Later is pressable while the row is at its start, ${said} ${JSON.stringify(geometry)}`).toBeEnabled();
    }
  } else {
    await expect(earlier, `no Earlier, ${said}`).toHaveCount(0);
    await expect(later, `no Later, ${said}`).toHaveCount(0);
  }

  // The closing line, with Frame.dev and AgentOS as links, under the row.
  const line = foot.locator('.ft-copy');
  await expect(line, `the closing line, ${said}`).toHaveText(FOOT_LINE);
  for (const [name, href] of [['Frame.dev', 'https://frame.dev'], ['AgentOS', 'https://agentos.sh']] as const) {
    const link = line.getByRole('link', { name, exact: true });
    await expect(link, `${name} is a link in the closing line, ${said}`).toHaveAttribute('href', href);
    const box = await boxOf(link);
    expect(box.height, `${name} is 44 px tall or more, ${said}`).toBeGreaterThanOrEqual(44);
    expect(box.top, `${name} stands under the row, ${said}`).toBeGreaterThanOrEqual(Math.max(...controls.map(control => control.bottom)) - 0.5);
  }
  expect(await line.evaluate(el => parseFloat(getComputedStyle(el).fontSize)), `the closing line reads at 15 px, ${said}`).toBe(15);
  const lineBox = await boxOf(line);

  if (scripts) {
    const key = await boxOf(fold);
    expect(key.height, `Hide foot is 44 px tall or more, ${said}`).toBeGreaterThanOrEqual(44);
    expect(key.width, `Hide foot is 44 px wide or more, ${said}`).toBeGreaterThanOrEqual(44);
    expect(await fold.evaluate(el => parseFloat(getComputedStyle(el).fontSize)), `Hide foot reads at 15 px, ${said}`).toBe(15);
    expect(Math.min(lineBox.bottom, key.bottom), `Hide foot shares the closing line's row, ${said}`).toBeGreaterThan(Math.max(lineBox.top, key.top));
    expect(key.left, `Hide foot stands right of the closing line, ${said}`).toBeGreaterThanOrEqual(lineBox.right - 0.5);
    const inner = await boxOf(foot.locator('.ft-inner'));
    expect(Math.abs(key.right - inner.right), `Hide foot ends the foot's column, ${said}`).toBeLessThanOrEqual(1);
  }

  // Frame.dev's four social keys, each named, opening its account in a new tab.
  const social = foot.getByRole('list', { name: 'Frame.dev on social media' });
  await expect(social, `one row of social keys, ${said}`).toHaveCount(1);
  const socialKeys = social.getByRole('link');
  await expect(socialKeys).toHaveCount(FOOT_SOCIALS.length);
  for (const [index, { name, href }] of FOOT_SOCIALS.entries()) {
    const key = socialKeys.nth(index);
    await expect(key, `${name}, ${said}`).toHaveAccessibleName(name);
    await expect(key).toHaveAttribute('href', href);
    await expect(key).toHaveAttribute('target', '_blank');
    await expect(key).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(key.locator('svg[aria-hidden="true"]')).toHaveCount(1);
  }

  if (!options.credit && FOOT_MOST[width] !== undefined) {
    const height = (await boxOf(foot)).height;
    expect(height, `the foot stands ${FOOT_MOST[width]} px tall or less at ${width} px, ${said}`).toBeLessThanOrEqual(FOOT_MOST[width]);
  }
  expect(await foot.evaluate(el => el.scrollWidth - el.clientWidth), `the foot does not scroll sideways at ${width} px, ${said}`).toBeLessThanOrEqual(0);
}

/**
 * The folded foot at one width: one 44 px line holding Show links at the
 * foot's right end, after Analytics choices where the page runs the consent
 * bar (`choices`), and none of the links, the closing line or the social
 * keys.
 */
export async function expectFoldedFoot(
  page: Page,
  width: number,
  said: string,
  options: { choices?: boolean } = {},
): Promise<void> {
  const foot = footOf(page);
  await expect(foot, `one foot, ${said}`).toHaveCount(1);
  const fold = foldKey(page);
  await expect(fold, `Show links, ${said}`).toHaveAccessibleName(FOOT_KEYS.show);
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(fold).toBeVisible();
  await expect(footNav(page).getByRole('link'), `no link shows in the folded foot, ${said}`).toHaveCount(0);
  await expect(foot.locator('.ft-copy'), `no closing line in the folded foot, ${said}`).toBeHidden();
  await expect(foot.getByRole('list', { name: 'Frame.dev on social media' }), `no social key in the folded foot, ${said}`).toHaveCount(0);
  await expect(foot.getByRole('button', { name: /^(Earlier|Later) links$/ }), `no arrow key in the folded foot, ${said}`).toHaveCount(0);

  const shown = await foot.locator('a, button').evaluateAll(controls => controls
    .filter(control => control.getClientRects().length > 0)
    .map((control) => {
      const box = control.getBoundingClientRect();
      return { name: (control.getAttribute('aria-label') ?? (control as HTMLElement).innerText ?? '').trim(), left: box.left, right: box.right, top: box.top, width: box.width, height: box.height, px: parseFloat(getComputedStyle(control).fontSize) };
    }));
  expect(shown.map(control => control.name), `the folded foot's keys, ${said}`)
    .toEqual([...(options.choices ? ['Analytics choices'] : []), FOOT_KEYS.show]);
  for (const control of shown) {
    expect(control.height, `${control.name} is 44 px tall or more, ${said}`).toBeGreaterThanOrEqual(44);
    expect(control.width, `${control.name} is 44 px wide or more, ${said}`).toBeGreaterThanOrEqual(44);
    expect(control.px, `${control.name} reads at 15 px, ${said}`).toBe(15);
    expect(Math.abs(control.top - shown[0].top), `${control.name} stands on the folded line, ${said}`).toBeLessThanOrEqual(1);
  }
  const inner = await boxOf(foot.locator('.ft-inner'));
  const key = shown[shown.length - 1];
  expect(Math.abs(key.right - inner.right), `Show links ends the foot's column, ${said}`).toBeLessThanOrEqual(1);
  const height = (await boxOf(foot)).height;
  expect(height, `the folded foot is one ${FOLDED_FOOT} px line at ${width} px, ${said}`).toBeGreaterThanOrEqual(FOLDED_FOOT - 0.5);
  expect(height, `the folded foot is one ${FOLDED_FOOT} px line at ${width} px, ${said}`).toBeLessThanOrEqual(FOLDED_FOOT + 0.5);
  expect(await foot.evaluate(el => el.scrollWidth - el.clientWidth), `the folded foot does not scroll sideways at ${width} px, ${said}`).toBeLessThanOrEqual(0);
}

/**
 * With every word at twice its size, the open foot stays whole: its row of
 * links stays one row that scrolls inside itself, each of its links and keys
 * is whole and no wider than the row shows at once, and every link and key
 * outside the row stays inside the foot's column, a long line wrapping
 * instead of running past it.
 */
export async function expectFootHoldsLargeText(page: Page, said: string): Promise<void> {
  const read = await footOf(page).locator('.ft-inner').evaluate((inner) => {
    const box = inner.getBoundingClientRect();
    const row = inner.querySelector('.ft-scroll')!;
    const shown = [...inner.querySelectorAll<HTMLElement>('a, button')].filter(el => el.getClientRects().length > 0);
    const inRow = shown.filter(el => row.contains(el));
    const middles = inRow.map((el) => { const b = el.getBoundingClientRect(); return (b.top + b.bottom) / 2; });
    const named = (el: HTMLElement) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
    return {
      oneRow: Math.max(...middles) - Math.min(...middles) <= 1,
      cut: inRow.filter(el => el.scrollWidth > el.clientWidth + 1).map(named),
      wide: inRow.filter(el => el.getBoundingClientRect().width > row.clientWidth + 1).map(el => `${named(el)}, ${Math.round(el.getBoundingClientRect().width)} px in ${row.clientWidth} px`),
      out: shown.filter(el => !row.contains(el)).filter((el) => {
        const b = el.getBoundingClientRect();
        return b.left < box.left - 1 || b.right > box.right + 1 || el.scrollWidth > el.clientWidth + 1;
      }).map(el => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim()),
    };
  });
  expect(read.oneRow, `the row of links stays one row with text at twice its size, ${said}`).toBe(true);
  expect(read.cut, `no link or key of the row is cut with text at twice its size, ${said}`).toEqual([]);
  expect(read.wide, `the row can show each of its links and keys whole with text at twice its size, ${said}`).toEqual([]);
  expect(read.out, `no link or key outside the row runs past the foot's column with text at twice its size, ${said}`).toEqual([]);
}
