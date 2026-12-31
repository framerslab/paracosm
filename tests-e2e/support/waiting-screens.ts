/**
 * What a spec of a waiting screen needs: reads held back until it says so, and
 * where the screen's parts stand before and after they are answered.
 */
import type { Page } from '@playwright/test';

/** Holds every read of `paths` until the returned function lets them go. */
export async function holdReads(page: Page, ...paths: string[]): Promise<() => void> {
  let release: () => void = () => undefined;
  const held = new Promise<void>(done => { release = done; });
  await page.route(url => paths.includes(url.pathname), async route => {
    await held;
    await route.fallback();
  });
  return release;
}

/** Where each of `selectors` stands and how large it is, rounded to a px; null for one that is not there. */
export function boxesOf(page: Page, selectors: Readonly<Record<string, string>>): Promise<Record<string, [number, number, number, number] | null>> {
  return page.evaluate(wanted => Object.fromEntries(Object.entries(wanted).map(([name, selector]) => {
    const box = document.querySelector(selector)?.getBoundingClientRect();
    return [name, box ? [Math.round(box.left), Math.round(box.top), Math.round(box.width), Math.round(box.height)] : null];
  })), selectors);
}
