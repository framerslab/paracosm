/**
 * The site's foot (src/server/site-pages.ts, siteFooterHtml), as the landing
 * page and the About, FAQ and Contact pages show it: how tall it stands, the
 * rows its groups lay their links on, and Frame.dev's social keys.
 */
import { expect, type Page } from '@playwright/test';

/** Frame.dev's social keys, in the foot's order: the accounts frame.dev's own footers link. */
export const FOOT_SOCIALS = [
  { network: 'x', name: 'Frame.dev on X', href: 'https://x.com/framerslab' },
  { network: 'linkedin', name: 'Frame.dev on LinkedIn', href: 'https://www.linkedin.com/company/framerslab' },
  { network: 'github', name: 'Frame.dev on GitHub', href: 'https://github.com/framerslab' },
  { network: 'discord', name: 'Frame.dev on Discord', href: 'https://wilds.ai/discord' },
] as const;

/** The most the foot stands at each width the suites measure, in CSS px. */
export const FOOT_MOST: Readonly<Record<number, number>> = Object.freeze({ 390: 520, 1440: 260 });

interface Control { name: string; top: number; height: number; width: number }
interface Group { name: string; headingTop: number; headingBottom: number; controls: Control[] }

/** Each group of the foot: its heading's place and every control it shows, with its box. */
async function footGroups(page: Page): Promise<Group[]> {
  return page.locator('footer[role="contentinfo"] .ft-group').evaluateAll(groups => groups.map((group) => {
    const heading = group.querySelector('h2')!.getBoundingClientRect();
    const controls = [...group.querySelectorAll<HTMLElement>('a, button')]
      .filter(el => el.getClientRects().length > 0)
      .map((el) => {
        const box = el.getBoundingClientRect();
        return { name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim(), top: box.top, height: box.height, width: box.width };
      });
    return { name: (group.querySelector('h2')!.textContent ?? '').trim(), headingTop: heading.top, headingBottom: heading.bottom, controls };
  }));
}

/** The controls of a group by row: those whose tops lie within a pixel of each other share one. */
function rowsOf(controls: Control[]): Control[][] {
  const rows: Control[][] = [];
  for (const control of [...controls].sort((a, b) => a.top - b.top)) {
    const row = rows.find(r => Math.abs(r[0].top - control.top) <= 1);
    if (row) row.push(control); else rows.push([control]);
  }
  return rows;
}

/**
 * The foot at one width: no taller than its most there where the suites set one, each group's links
 * on shared rows with no control alone on a row beneath its heading, and
 * Frame.dev's four social keys in the Frame.dev group, each named, opening
 * its account in a new tab, on one row.
 */
export async function expectCompactFoot(page: Page, width: number, said: string): Promise<void> {
  const foot = page.locator('footer[role="contentinfo"]');
  const height = (await foot.boundingBox())!.height;
  // The suites hold the foot's height at 390 and 1,440 px; at other widths they check its rows and keys.
  if (FOOT_MOST[width] !== undefined) expect(height, `the foot stands ${FOOT_MOST[width]} px tall or less at ${width} px, ${said}`).toBeLessThanOrEqual(FOOT_MOST[width]);

  for (const group of await footGroups(page)) {
    const rows = rowsOf(group.controls);
    expect(rows.length, `${group.name}'s links share rows at ${width} px, ${said}`).toBeLessThan(group.controls.length);
    for (const row of rows) {
      // A row the heading stands in holds the heading and its links; any other row holds two controls or more.
      const beside = row[0].top < group.headingBottom - 1;
      if (!beside) expect(row.length, `no control stands alone on a row of ${group.name} at ${width} px, ${said}: ${row.map(c => c.name).join(', ')}`).toBeGreaterThan(1);
    }
  }

  const social = foot.getByRole('list', { name: 'Frame.dev on social media' });
  await expect(social, `the social keys stand in the Frame.dev group, ${said}`).toHaveCount(1);
  expect(await social.evaluate(list => list.closest('.ft-group')?.querySelector('h2')?.textContent?.trim()), said).toBe('Frame.dev');
  const keys = social.getByRole('link');
  await expect(keys).toHaveCount(FOOT_SOCIALS.length);
  const tops: number[] = [];
  for (const [index, { name, href }] of FOOT_SOCIALS.entries()) {
    const key = keys.nth(index);
    await expect(key, `${name}, ${said}`).toHaveAccessibleName(name);
    await expect(key).toHaveAttribute('href', href);
    await expect(key).toHaveAttribute('target', '_blank');
    await expect(key).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(key.locator('svg[aria-hidden="true"]')).toHaveCount(1);
    const box = (await key.boundingBox())!;
    tops.push(box.y);
    if (width <= 390) {
      expect(box.height, `${name} is a 44 px target at ${width} px, ${said}`).toBeGreaterThanOrEqual(44);
      expect(box.width, `${name} is a 44 px target at ${width} px, ${said}`).toBeGreaterThanOrEqual(44);
    }
  }
  expect(Math.max(...tops) - Math.min(...tops), `the social keys stand on one row at ${width} px, ${said}`).toBeLessThanOrEqual(1);
  // The group's Discord is its key alone: no text link to it is left.
  await expect(foot.getByRole('link', { name: 'Discord', exact: true })).toHaveCount(0);
  expect(await foot.evaluate(el => el.scrollWidth - el.clientWidth), `the foot does not scroll sideways at ${width} px, ${said}`).toBeLessThanOrEqual(0);
}

/**
 * On a fine pointer from 768 px up a row of links stands 24 to 32 px, so
 * each link is 24 to 32 px tall; under a coarse pointer each link and key
 * is a 44 px target.
 */
export async function expectFootTargets(page: Page, pointer: 'fine' | 'coarse', said: string): Promise<void> {
  const links = await page.locator('footer[role="contentinfo"] .ft-group').locator('a, button').evaluateAll(els => els
    .filter(el => el.getClientRects().length > 0)
    .map((el) => {
      const box = el.getBoundingClientRect();
      return { name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim(), height: box.height, width: box.width, social: !!el.closest('.ft-social') };
    }));
  expect(links.length, said).toBeGreaterThan(0);
  for (const link of links) {
    if (pointer === 'coarse' || link.social) {
      expect(link.height, `${link.name} is 44 px tall or more, ${said}`).toBeGreaterThanOrEqual(44);
      expect(link.width, `${link.name} is 44 px wide or more, ${said}`).toBeGreaterThanOrEqual(44);
    } else {
      expect(link.height, `${link.name}'s row is 24 px or more, ${said}`).toBeGreaterThanOrEqual(24);
      expect(link.height, `${link.name}'s row is 32 px or less, ${said}`).toBeLessThanOrEqual(32);
    }
  }
}

/**
 * With every word at twice its size, each link and key of the foot stays
 * inside the foot's column: a long label wraps instead of running past it.
 */
export async function expectFootHoldsLargeText(page: Page, said: string): Promise<void> {
  const out = await page.locator('footer[role="contentinfo"] .ft-inner').evaluate((inner) => {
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
